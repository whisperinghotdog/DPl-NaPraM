// Server-Grundlagen: Datenbankzugriff, Fehler, Sitzungen, Passwörter, Protokoll.
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";

export type Row = Record<string, any>;

export class Fehler extends Error {
  status: number;
  details: string[];
  constructor(status: number, message: string, details: string[] = []) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const jetzt = () => new Date().toISOString();

export function neueId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

function wert(v: unknown): unknown {
  if (v === undefined) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v !== null && typeof v === "object") return JSON.stringify(v);
  return v;
}

export function sql(db: D1Database, text: string, ...args: unknown[]): D1PreparedStatement {
  const st = db.prepare(text);
  return args.length ? st.bind(...args.map(wert)) : st;
}

export async function alle<T = Row>(db: D1Database, text: string, ...args: unknown[]): Promise<T[]> {
  const r = await sql(db, text, ...args).all<T>();
  return (r.results ?? []) as T[];
}

export async function eins<T = Row>(db: D1Database, text: string, ...args: unknown[]): Promise<T | null> {
  return ((await sql(db, text, ...args).first<T>()) ?? null) as T | null;
}

export function einfuegen(db: D1Database, tabelle: string, obj: Row, oderIgnorieren = false): D1PreparedStatement {
  const keys = Object.keys(obj);
  const text = `INSERT ${oderIgnorieren ? "OR IGNORE " : ""}INTO ${tabelle} (${keys.join(", ")}) VALUES (${keys
    .map(() => "?")
    .join(", ")})`;
  return sql(db, text, ...keys.map((k) => obj[k]));
}

/** Mehrzeiliges INSERT unter Beachtung des Cloudflare-D1-Limits von max. 100 Parametern je Statement. */
export function vielEinfuegen(db: D1Database, tabelle: string, rows: Row[]): D1PreparedStatement[] {
  if (!rows.length) return [];
  const keys = Object.keys(rows[0]);
  const proStmt = Math.max(1, Math.floor(88 / keys.length));
  const out: D1PreparedStatement[] = [];
  const platzhalter = `(${keys.map(() => "?").join(", ")})`;
  for (let i = 0; i < rows.length; i += proStmt) {
    const teil = rows.slice(i, i + proStmt);
    const args: unknown[] = [];
    for (const r of teil) for (const k of keys) args.push(r[k]);
    out.push(sql(db, `INSERT INTO ${tabelle} (${keys.join(", ")}) VALUES ${teil.map(() => platzhalter).join(", ")}`, ...args));
  }
  return out;
}

/** Führt beliebig viele Statements sicher in Teil-Batches aus. */
export async function batchAusfuehren(db: D1Database, stmts: D1PreparedStatement[], chunkGroesse = 140): Promise<void> {
  for (let i = 0; i < stmts.length; i += chunkGroesse) {
    await db.batch(stmts.slice(i, i + chunkGroesse));
  }
}

/** Bricht einen ganzen Batch ab, wenn die Bedingung NICHT erfüllt ist (NOT NULL-Verletzung). */
export function waechter(db: D1Database, bedingung: string, ...args: unknown[]): D1PreparedStatement {
  return sql(db, `INSERT INTO np_waechter (x) SELECT NULL WHERE NOT (${bedingung})`, ...args);
}

export function protokoll(
  db: D1Database,
  kontoName: string | null,
  aktion: string,
  objekt: string,
  objektId: string | null,
  details = "",
): D1PreparedStatement {
  return einfuegen(db, "np_protokoll", {
    zeit: jetzt(),
    konto_name: kontoName,
    aktion,
    objekt,
    objekt_id: objektId,
    details: details.slice(0, 500),
  });
}

export async function metaLesen(db: D1Database, schluessel: string): Promise<string | null> {
  const r = await eins<{ wert: string }>(db, "SELECT wert FROM np_meta WHERE schluessel = ?", schluessel);
  return r?.wert ?? null;
}

export function metaSetzen(db: D1Database, schluessel: string, w: string): D1PreparedStatement {
  return sql(
    db,
    "INSERT INTO np_meta (schluessel, wert) VALUES (?, ?) ON CONFLICT(schluessel) DO UPDATE SET wert = excluded.wert",
    schluessel,
    w,
  );
}

// ---------- Sitzungen ----------

export const COOKIE = "np_sitzung";
const SITZUNG_SEKUNDEN = 60 * 60 * 12;

export function cookieLesen(request: Request, name: string): string | null {
  const kopf = request.headers.get("cookie") ?? "";
  for (const teil of kopf.split(";")) {
    const [k, ...v] = teil.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

export function sitzungsCookie(id: string | null, https = true): string {
  // Auf HTTPS SameSite=None + Partitioned für eingebettete Vorschau; auf lokalem HTTP SameSite=Lax.
  // Schutz gegen fremde Seiten übernimmt der Pflicht-Kopf x-np-anfrage plus Herkunftsprüfung.
  const Attribute = https ? "HttpOnly; Secure; SameSite=None; Partitioned" : "HttpOnly; SameSite=Lax";
  if (!id) return `${COOKIE}=; Path=/; ${Attribute}; Max-Age=0`;
  return `${COOKIE}=${id}; Path=/; ${Attribute}; Max-Age=${SITZUNG_SEKUNDEN}`;
}

export async function sitzungAnlegen(db: D1Database, kontoId: string): Promise<string> {
  const id = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, "");
  const ablauf = new Date(Date.now() + SITZUNG_SEKUNDEN * 1000).toISOString();
  await db.batch([
    sql(db, "DELETE FROM np_sitzungen WHERE ablauf < ?", jetzt()),
    einfuegen(db, "np_sitzungen", { id, konto_id: kontoId, ablauf }),
  ]);
  return id;
}

/** Aktives Konto zur Anfrage. Deaktivierte Konten verlieren auch bestehende Sitzungen. */
export async function kontoAusAnfrage(db: D1Database, request: Request): Promise<Row | null> {
  const sid = cookieLesen(request, COOKIE);
  if (!sid) return null;
  return eins(
    db,
    "SELECT k.* FROM np_sitzungen s JOIN np_konten k ON k.id = s.konto_id WHERE s.id = ? AND s.ablauf > ? AND k.aktiv = 1",
    sid,
    jetzt(),
  );
}

// ---------- Passwörter (PBKDF2, nur für ausdrücklich gesetzte Passwörter) ----------

function hex(buf: ArrayBuffer | Uint8Array): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function ausHex(h: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(h.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export async function passwortHash(passwort: string, salt?: string): Promise<{ hash: string; salt: string }> {
  const s = salt ?? hex(crypto.getRandomValues(new Uint8Array(16)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(passwort), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: ausHex(s), iterations: 100000 },
    key,
    256,
  );
  return { hash: hex(bits), salt: s };
}

export function gleich(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

// ---------- Eingabeprüfung ----------

export function text(v: unknown, feld: string, max = 500, pflicht = true): string {
  if (v === undefined || v === null || v === "") {
    if (pflicht) throw new Fehler(400, `Bitte ${feld} angeben.`);
    return "";
  }
  if (typeof v !== "string") throw new Fehler(400, `${feld} ist ungültig.`);
  const t = v.trim();
  if (pflicht && !t) throw new Fehler(400, `Bitte ${feld} angeben.`);
  if (t.length > max) throw new Fehler(400, `${feld} ist zu lang (höchstens ${max} Zeichen).`);
  return t;
}
export function optText(v: unknown, feld: string, max = 500): string | null {
  const t = text(v, feld, max, false);
  return t ? t : null;
}
export function auswahl<T extends string>(v: unknown, feld: string, erlaubt: readonly T[]): T {
  if (typeof v !== "string" || !erlaubt.includes(v as T)) throw new Fehler(400, `${feld} ist ungültig.`);
  return v as T;
}
export function datum(v: unknown, feld = "das Datum"): string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Fehler(400, `Bitte ${feld} angeben.`);
  const [y, m, d] = v.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    throw new Fehler(400, `${feld} gibt es nicht.`);
  }
  return v;
}
export function uhr(v: unknown, feld: string): string {
  if (typeof v !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw new Fehler(400, `Bitte ${feld} als HH:MM angeben.`);
  return v;
}
export function optUhr(v: unknown, feld: string): string | null {
  if (v === null || v === undefined || v === "") return null;
  return uhr(v, feld);
}
export function ganzzahl(v: unknown, feld: string, min: number, max: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new Fehler(400, `${feld} muss zwischen ${min} und ${max} liegen.`);
  return n;
}
