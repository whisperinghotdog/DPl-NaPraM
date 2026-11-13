import { createFileRoute } from "@tanstack/react-router";
import { bindings } from "../lib/bindings.server";
import { rpcAusfuehren } from "../lib/np/aktionen.server";

function json(status: number, body: unknown, cookie?: string): Response {
  const headers: Record<string, string> = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  };
  if (cookie) headers["set-cookie"] = cookie;
  return new Response(JSON.stringify(body), { status, headers });
}

export const Route = createFileRoute("/api/rpc")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Schutz gegen fremde Seiten: eigener Kopf und gleiche Herkunft.
        if (request.headers.get("x-np-anfrage") !== "1") {
          return json(403, { ok: false, fehler: "Anfrage abgelehnt.", details: [] });
        }
        const origin = request.headers.get("origin");
        if (origin) {
          try {
            if (new URL(origin).host !== new URL(request.url).host) {
              return json(403, { ok: false, fehler: "Anfrage abgelehnt.", details: [] });
            }
          } catch {
            return json(403, { ok: false, fehler: "Anfrage abgelehnt.", details: [] });
          }
        }
        const db = bindings().DB;
        if (!db) {
          return json(503, { ok: false, fehler: "Die Datenbank ist nicht verfügbar. Es wurde nichts gespeichert.", details: [] });
        }
        let body: { aktion?: unknown; daten?: unknown };
        try {
          const textBody = await request.text();
          if (textBody.length > 4_000_000) {
            return json(413, { ok: false, fehler: "Die Anfrage ist zu groß.", details: [] });
          }
          body = JSON.parse(textBody);
        } catch {
          return json(400, { ok: false, fehler: "Ungültige Anfrage.", details: [] });
        }
        const a = await rpcAusfuehren(db as never, request, body.aktion, body.daten);
        return json(a.status, a.body, a.cookie);
      },
    },
  },
});
