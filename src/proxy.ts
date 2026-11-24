import { NextResponse, type NextRequest } from "next/server";
import { canAccess, ruleFor, type RouteRule } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";

/** Eigenständige 403-Seite mit echtem HTTP-Status (bei Client-Navigation zeigt die Seite selbst ihren 403-Hinweis) */
function forbiddenPage(rule: RouteRule): Response {
  const items = (rule.anyOf ?? []).map((p) => `<li>${PERMISSIONS[p]} <code>${p}</code></li>`).join("");
  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>403 · Kein Zugriff</title>
<style>body{margin:0;font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:#f6f7f9;color:#0f172a;padding:16px}.c{max-width:560px;margin:10vh auto 0;background:#fff;border:1px solid #fecaca;border-radius:12px;padding:24px;box-shadow:0 1px 2px rgba(0,0,0,.05)}
.k{font-size:12px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:#dc2626}h1{font-size:18px;margin:4px 0 12px}p{font-size:14px;color:#475569}ul{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:6px}li{background:#f1f5f9;border-radius:6px;padding:4px 8px;font-size:12px;color:#334155}code{color:#94a3b8}
a{display:inline-block;margin-top:16px;background:#1f6470;color:#fff;text-decoration:none;padding:8px 12px;border-radius:6px;font-size:14px}small{display:block;margin-top:12px;color:#64748b;font-size:12px}</style></head>
<body><main class="c" role="alert" data-testid="forbidden"><div class="k">403 · Kein Zugriff</div><h1>${rule.area}</h1><p>Für diesen Bereich fehlt Ihnen das Recht. Benötigt wird eines von:</p><ul>${items}</ul>
<small>Rechte vergeben Personen mit „Rechte &amp; Personal verwalten“ unter Stammdaten → Rechte &amp; Rollen.</small><a href="/mein-bereich">Zu Mein Bereich</a></main></body></html>`;
  return new Response(html, { status: 403, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

/**
 * 1) Ohne Session-Cookie → /login.
 * 2) Direkter Seitenaufruf eines geschützten Bereichs ohne Recht → HTTP-Status 403
 *    als eigenständige Hinweisseite. Verbindlich prüfen zusätzlich Seite (Guarded) und API – auch bei Client-Navigation.
 */
export async function proxy(request: NextRequest) {
  if (!request.cookies.has("napram-session")) {
    const url = new URL("/login", request.url);
    const next = request.nextUrl.pathname + request.nextUrl.search;
    if (next !== "/") url.searchParams.set("next", next);
    return NextResponse.redirect(url);
  }
  const path = request.nextUrl.pathname;
  const rule = ruleFor(path);
  const isDocument = !request.headers.has("rsc") && !request.headers.has("next-router-prefetch") && request.method === "GET";
  if (!rule?.anyOf || path === "/" || !isDocument) return NextResponse.next();
  try {
    // INTERNAL_ORIGIN (z. B. im Container hinter einem Vorbau): Rechte-Abfrage direkt am eigenen Server statt über die öffentliche Adresse
    const res = await fetch(new URL("/api/access", process.env.INTERNAL_ORIGIN || request.nextUrl.origin), { headers: { cookie: request.headers.get("cookie") ?? "" }, cache: "no-store" });
    const { permissions } = (await res.json()) as { permissions: string[] | null };
    if (permissions && !canAccess(permissions, path)) return forbiddenPage(rule);
  } catch {
    // Kein Statuscode-Upgrade möglich – der Seiten-Guard schützt trotzdem
  }
  return NextResponse.next();
}

export const config = {
  // Alles außer Login, API (antwortet selbst mit 401/403), Next-Interna und statischen Dateien
  matcher: ["/((?!login|api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|ico|webmanifest)$).*)"],
};
