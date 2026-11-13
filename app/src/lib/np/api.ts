// Browser-Seite: Aufruf der Server-Aktionen. Fehler werden nie als Erfolg gemeldet.

export class ApiFehler extends Error {
  status: number;
  details: string[];
  constructor(status: number, message: string, details: string[]) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export async function rpc<T = unknown>(aktion: string, daten: object = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch("/api/rpc", {
      method: "POST",
      headers: { "content-type": "application/json", "x-np-anfrage": "1" },
      credentials: "include",
      body: JSON.stringify({ aktion, daten }),
    });
  } catch {
    throw new ApiFehler(0, "Keine Verbindung zum Server. Es wurde nichts gespeichert.", []);
  }
  let body: { ok?: boolean; daten?: unknown; fehler?: string; details?: string[] };
  try {
    body = await r.json();
  } catch {
    throw new ApiFehler(r.status, "Der Server hat nicht verständlich geantwortet. Es wurde nichts gespeichert.", []);
  }
  if (!body.ok) throw new ApiFehler(r.status, body.fehler ?? "Unbekannter Fehler.", body.details ?? []);
  return body.daten as T;
}

export function fehlerText(e: unknown): { text: string; details: string[] } {
  if (e instanceof ApiFehler) return { text: e.message, details: e.details };
  if (e instanceof Error) return { text: e.message, details: [] };
  return { text: "Unbekannter Fehler.", details: [] };
}

export function neueAnfrageId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function herunterladen(dateiname: string, inhalt: string, typ: string) {
  const blob = new Blob([inhalt], { type: typ });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = dateiname;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
