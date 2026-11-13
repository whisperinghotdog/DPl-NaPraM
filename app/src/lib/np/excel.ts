// Excel-Vorschau ohne Fremdbibliothek: liest .xlsx (ZIP + XML) direkt im Browser.
// Die Originaldatei wird nicht verändert und nicht hochgeladen. Nur bestätigte Kandidaten gehen an den Server.

export interface Zelle {
  adresse: string;
  zeile: number;
  spalte: number;
  wert: string | number | null;
}
export interface Blatt {
  name: string;
  sichtbar: boolean;
  zellen: Zelle[];
  merges: string[];
  datum1904: boolean;
}
export interface Mappe {
  blaetter: { name: string; sichtbar: boolean }[];
  lesen: (name: string) => Promise<Blatt>;
}

// ---------- ZIP ----------

async function inflate(daten: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const stream = new Blob([daten as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function zipLesen(buf: ArrayBuffer): Promise<Map<string, () => Promise<string>>> {
  const v = new DataView(buf);
  const u8 = new Uint8Array(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Das ist keine gültige .xlsx-Datei (ZIP-Verzeichnis fehlt).");
  const anzahl = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const dateien = new Map<string, () => Promise<string>>();
  const dec = new TextDecoder();
  for (let k = 0; k < anzahl; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error("Die .xlsx-Datei ist beschädigt.");
    const methode = v.getUint16(p + 10, true);
    const groesse = v.getUint32(p + 20, true);
    const nl = v.getUint16(p + 28, true);
    const el = v.getUint16(p + 30, true);
    const cl = v.getUint16(p + 32, true);
    const lokal = v.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + el + cl;
    const lnl = v.getUint16(lokal + 26, true);
    const lel = v.getUint16(lokal + 28, true);
    const start = lokal + 30 + lnl + lel;
    const roh = u8.subarray(start, start + groesse);
    dateien.set(name, async () => {
      if (methode === 0) return dec.decode(roh);
      if (methode === 8) return dec.decode(await inflate(roh));
      throw new Error(`Nicht unterstützte Kompression in ${name}.`);
    });
  }
  return dateien;
}

// ---------- XML ----------

function xml(text: string): Document {
  const d = new DOMParser().parseFromString(text, "application/xml");
  if (d.getElementsByTagName("parsererror").length) throw new Error("Die .xlsx-Datei enthält fehlerhaftes XML.");
  return d;
}
function kinder(el: Element | Document, name: string): Element[] {
  return Array.from(el.getElementsByTagName(name));
}
function textVon(el: Element): string {
  return kinder(el, "t").map((t) => t.textContent ?? "").join("");
}

export function spalteZuZahl(buchstaben: string): number {
  let n = 0;
  for (const c of buchstaben) n = n * 26 + (c.charCodeAt(0) - 64);
  return n;
}
export function zahlZuSpalte(n: number): string {
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}
function adresseTeilen(a: string): { spalte: number; zeile: number } {
  const m = /^([A-Z]+)(\d+)$/.exec(a);
  if (!m) return { spalte: 0, zeile: 0 };
  return { spalte: spalteZuZahl(m[1]), zeile: Number(m[2]) };
}

export async function mappeLesen(buf: ArrayBuffer): Promise<Mappe> {
  const zip = await zipLesen(buf);
  const lade = async (pfad: string) => {
    const f = zip.get(pfad);
    if (!f) throw new Error(`In der Datei fehlt ${pfad}.`);
    return f();
  };
  const wb = xml(await lade("xl/workbook.xml"));
  const rels = xml(await lade("xl/_rels/workbook.xml.rels"));
  const ziel = new Map(kinder(rels, "Relationship").map((r) => [r.getAttribute("Id") ?? "", r.getAttribute("Target") ?? ""]));
  const pr = kinder(wb, "workbookPr")[0];
  const datum1904 = pr?.getAttribute("date1904") === "1" || pr?.getAttribute("date1904") === "true";
  const sheets = kinder(wb, "sheet").map((s) => {
    const rid = s.getAttribute("r:id") ?? s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") ?? "";
    const t = ziel.get(rid) ?? "";
    const pfad = t.startsWith("/") ? t.slice(1) : `xl/${t.replace(/^\.\//, "")}`;
    return { name: s.getAttribute("name") ?? "", sichtbar: !s.getAttribute("state") || s.getAttribute("state") === "visible", pfad };
  });
  let strings: string[] = [];
  if (zip.has("xl/sharedStrings.xml")) {
    strings = kinder(xml(await lade("xl/sharedStrings.xml")), "si").map(textVon);
  }
  return {
    blaetter: sheets.map((s) => ({ name: s.name, sichtbar: s.sichtbar })),
    async lesen(name: string): Promise<Blatt> {
      const s = sheets.find((x) => x.name === name);
      if (!s) throw new Error("Blatt nicht gefunden.");
      const d = xml(await lade(s.pfad));
      const zellen: Zelle[] = [];
      for (const c of kinder(d, "c")) {
        const adresse = c.getAttribute("r") ?? "";
        const t = c.getAttribute("t") ?? "";
        const vEl = kinder(c, "v")[0];
        let wert: string | number | null = null;
        if (t === "s" && vEl) wert = strings[Number(vEl.textContent)] ?? "";
        else if (t === "inlineStr") wert = textVon(c);
        else if (t === "str" || t === "e") wert = vEl?.textContent ?? null;
        else if (t === "b") wert = vEl?.textContent === "1" ? "WAHR" : "FALSCH";
        else if (vEl && vEl.textContent !== null && vEl.textContent !== "") wert = Number(vEl.textContent);
        if (wert === null || wert === "") continue;
        const { spalte, zeile } = adresseTeilen(adresse);
        zellen.push({ adresse, zeile, spalte, wert: typeof wert === "string" ? wert.trim() : wert });
      }
      const merges = kinder(d, "mergeCell").map((m) => m.getAttribute("ref") ?? "").filter(Boolean);
      return { name, sichtbar: s.sichtbar, zellen, merges, datum1904 };
    },
  };
}

export async function sha256(buf: ArrayBuffer): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function excelDatum(serial: number, datum1904: boolean): string {
  const basis = datum1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  return new Date(basis + Math.round(serial) * 86400000).toISOString().slice(0, 10);
}

// ---------- Einstufung ----------

export type SpaltenArt = "einsatz" | "programm" | "verfuegbarkeit" | "hinweis" | "ignorieren" | "ungeklaert";

export interface Kandidat {
  zelle: string;
  bereich: string;
  text: string;
  klasse: "kopf" | "datum" | "einsatz" | "programm" | "verfuegbarkeit" | "hinweis" | "ungeklaert";
  status: "zugeordnet" | "ungeklaert" | "ausgeschlossen";
  gruende: string[];
  datum: string | null;
  saal_id: string | null;
  person_id: string | null;
  kuerzel: string | null;
  start: string | null;
  ende: string | null;
  ende_art: "fest" | "offen_bis_op_ende" | "unbekannt";
  op_start: string | null;
  op_ende: string | null;
  abgesagt: boolean;
  einarbeitung: boolean;
}

export interface Vorschau {
  blatt: string;
  quellzellen: number;
  kandidaten: Kandidat[];
  spaltenKoepfe: { spalte: string; kopf: string }[];
}

const uhrNorm = (t: string) => {
  const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(t.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = m[2] ? Number(m[2]) : 0;
  if (h > 23 || mi > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
};

export function spaltenVorschlag(kopf: string): string {
  const k = kopf.toLowerCase();
  if (/verfüg|verfueg/.test(k)) return "verfuegbarkeit:";
  if (/student/.test(k)) return "verfuegbarkeit:";
  if (/info|ferien/.test(k)) return "hinweis:";
  if (/zusatz/.test(k)) return "ungeklaert:";
  return "ungeklaert:";
}

/** Zerlegt einen Personaltext in Kandidaten pro Kürzel. Unklares bleibt ungeklärt. */
function personenTeile(text: string, aliase: Record<string, string>) {
  const aliasLower = new Map<string, string>();
  for (const [k, v] of Object.entries(aliase)) if (v) aliasLower.set(k.toLowerCase(), v);
  const teile = text.replace(/\bKe-Har\b/gi, "KeHar").split(/\s*(?:\/|;|\n|,| und )\s*/).filter(Boolean);
  const out: { kuerzel: string | null; person_id: string | null; rest: string; teil: string }[] = [];
  for (const teil of teile) {
    const tokens = teil.match(/\b(?:[A-Za-zÄÖÜäöüß]{5,6}|[A-ZÄÖÜ]{2,3})\b/g) ?? [];
    const bekannte = tokens.filter((t) => aliasLower.has(t.toLowerCase()));
    if (bekannte.length === 0) {
      out.push({ kuerzel: tokens[0] ?? null, person_id: null, rest: teil, teil });
    } else {
      for (const k of bekannte) out.push({ kuerzel: k, person_id: aliasLower.get(k.toLowerCase()) ?? null, rest: teil, teil });
    }
  }
  return out;
}

export function vorschauErstellen(
  blatt: Blatt,
  aliase: Record<string, string>,
  spalten: Record<string, string>,
): Vorschau {
  const kopf = new Map<number, string>();
  for (const z of blatt.zellen) if (z.zeile === 1) kopf.set(z.spalte, String(z.wert).replace(/\s+/g, " ").trim());
  // Verbundene Bereiche: Zeilen- und Spaltenausdehnung der linken oberen Zelle merken
  const ausdehnung = new Map<string, string>();
  const verdeckt = new Set<string>();
  for (const m of blatt.merges) {
    const [a, b2] = m.split(":");
    if (!b2) continue;
    const s = adresseTeilen(a);
    const e = adresseTeilen(b2);
    ausdehnung.set(a, m);
    for (let r = s.zeile; r <= e.zeile; r++) for (let c = s.spalte; c <= e.spalte; c++) if (r !== s.zeile || c !== s.spalte) verdeckt.add(`${zahlZuSpalte(c)}${r}`);
  }
  // Datum je Zeile: aus Spalte A, über verbundene Bereiche hinweg
  const datumJeZeile = new Map<number, string>();
  const datumsZellen = blatt.zellen.filter((z) => z.spalte === 1 && z.zeile > 1 && typeof z.wert === "number").sort((a, c) => a.zeile - c.zeile);
  const maxZeile = Math.max(1, ...blatt.zellen.map((z) => z.zeile));
  for (let i = 0; i < datumsZellen.length; i++) {
    const z = datumsZellen[i];
    const bis = (datumsZellen[i + 1]?.zeile ?? maxZeile + 1) - 1;
    const iso = excelDatum(z.wert as number, blatt.datum1904);
    for (let r = z.zeile; r <= bis; r++) datumJeZeile.set(r, iso);
  }

  const kandidaten: Kandidat[] = [];
  const leer = (z: Zelle, bereich: string): Omit<Kandidat, "klasse" | "status" | "gruende"> => ({
    zelle: z.adresse, bereich, text: String(z.wert), datum: datumJeZeile.get(z.zeile) ?? null, saal_id: null, person_id: null, kuerzel: null,
    start: null, ende: null, ende_art: "unbekannt", op_start: null, op_ende: null, abgesagt: false, einarbeitung: false,
  });

  for (const z of blatt.zellen) {
    if (verdeckt.has(z.adresse)) continue;
    const bereich = ausdehnung.get(z.adresse) ?? z.adresse;
    if (z.zeile === 1) {
      kandidaten.push({ ...leer(z, bereich), klasse: "kopf", status: "ausgeschlossen", gruende: ["Spaltenkopf"] });
      continue;
    }
    if (z.spalte <= 2) {
      kandidaten.push({ ...leer(z, bereich), klasse: "datum", status: "ausgeschlossen", gruende: ["Datum oder Wochentag"] });
      continue;
    }
    const kopfText = kopf.get(z.spalte) ?? "";
    const spalteBuchstabe = zahlZuSpalte(z.spalte);
    const spaltenKey = `${spalteBuchstabe}: ${kopfText}`;
    const [art, saal] = (spalten[spaltenKey] ?? spalten[kopfText] ?? spaltenVorschlag(kopfText)).split(":");
    const text = String(z.wert);
    const basis = leer(z, bereich);
    if (!basis.datum) {
      kandidaten.push({ ...basis, klasse: "ungeklaert", status: "ungeklaert", gruende: ["Kein Datum in Spalte A zuordenbar"] });
      continue;
    }
    if (art === "hinweis" || art === "ignorieren") {
      kandidaten.push({ ...basis, klasse: "hinweis", status: "ausgeschlossen", gruende: [art === "hinweis" ? "Hinweisspalte, kein Dienst" : "Spalte wird ignoriert"] });
      continue;
    }
    if (art === "verfuegbarkeit") {
      kandidaten.push({
        ...basis,
        klasse: "verfuegbarkeit",
        status: "ausgeschlossen",
        gruende: ["Verfügbarkeit erzeugt keinen Dienst. Bedeutung der Spalte ist fachlich offen, deshalb keine Übernahme."],
      });
      continue;
    }
    if (art === "ungeklaert" || !saal) {
      kandidaten.push({ ...basis, klasse: "ungeklaert", status: "ungeklaert", gruende: [`Spalte „${kopfText}“ ist keinem Saal zugeordnet`] });
      continue;
    }
    if (art === "programm") {
      const iv = /(\d{1,2}(?::\d{2})?)\s*[-\u2013]\s*(\d{1,2}(?::\d{2})?)/.exec(text);
      const abgesagt = /abgesagt|abgemeldet|doch keine/i.test(text);
      const k: Kandidat = { ...basis, saal_id: saal, klasse: "programm", status: "zugeordnet", gruende: [], abgesagt };
      if (iv) {
        k.op_start = uhrNorm(iv[1]);
        k.op_ende = uhrNorm(iv[2]);
      }
      if (abgesagt) k.gruende.push("Text nennt eine Absage. Wird als ungeklärter Status übernommen, nicht als bestätigte Absage.");
      if (/\?|klärt|klaert/i.test(text)) k.gruende.push("Programmstatus laut Text ungeklärt.");
      if (!k.op_start && !abgesagt) {
        k.status = "ungeklaert";
        k.gruende.push("Keine OP-Zeit erkennbar.");
      }
      kandidaten.push(k);
      continue;
    }
    // Personaleinsatz
    if (/teamtag|besprechung|inventar/i.test(text)) {
      kandidaten.push({ ...basis, saal_id: saal, klasse: "ungeklaert", status: "ungeklaert", gruende: ["Nicht-OP-Aufgabe erkannt. Ort und Tätigkeit bitte im Plan manuell erfassen."] });
      continue;
    }
    for (const t of personenTeile(text, aliase)) {
      const k: Kandidat = {
        ...basis, saal_id: saal, klasse: "einsatz", status: "zugeordnet", gruende: [], kuerzel: t.kuerzel, person_id: t.person_id,
      };
      const s = t.rest;
      const iv = /\b(\d{1,2}(?::\d{2})?)\s*[-\u2013]\s*(\d{1,2}(?::\d{2})?)\s*(?:uhr)?\b/i.exec(s);
      const ab = /ab\s*(\d{1,2}(?::\d{2})?)/i.exec(s);
      const bis = /(?:bis|-)\s*(\d{1,2}(?::\d{2})?)\s*(?:uhr)?\b/i.exec(s.replace(/ab\s*\d{1,2}(?::\d{2})?/i, ""));
      if (iv) {
        k.start = uhrNorm(iv[1]);
        k.ende = uhrNorm(iv[2]);
      } else {
        if (ab) k.start = uhrNorm(ab[1]);
        if (bis) k.ende = uhrNorm(bis[1]);
      }
      if (/op[- ]?ende|letzte op|einleitung/i.test(s)) {
        k.ende = null;
        k.ende_art = "offen_bis_op_ende";
        k.gruende.push("Ereignisabhängiges Ende bleibt offen.");
      } else if (k.ende) k.ende_art = "fest";
      if (/einarb/i.test(s)) {
        k.einarbeitung = true;
        k.gruende.push("Einarbeitung: Anrechnung auf die Besetzung ist ungeklärt.");
      }
      if (!t.person_id) {
        k.status = "ungeklaert";
        k.gruende.push(t.kuerzel ? `Kürzel „${t.kuerzel}“ ist keiner Person zugeordnet.` : "Keine Person erkennbar.");
      }
      if (!k.start) {
        k.status = "ungeklaert";
        k.gruende.push("Beginn fehlt. Es wird keine Standardzeit angenommen.");
      }
      if (k.start && k.ende && k.ende <= k.start) {
        k.status = "ungeklaert";
        k.gruende.push("Ende liegt nicht nach dem Beginn.");
      }
      if (/\?/.test(s)) {
        k.status = "ungeklaert";
        k.gruende.push("Fragezeichen im Text: Teilnahme ungeklärt.");
      }
      kandidaten.push(k);
    }
  }
  const koepfe = [...kopf.entries()].filter(([s]) => s > 2).map(([s, k]) => ({ spalte: zahlZuSpalte(s), kopf: k }));
  return { blatt: blatt.name, quellzellen: blatt.zellen.length, kandidaten, spaltenKoepfe: koepfe };
}

export function kurzHash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}
