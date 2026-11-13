// Zeiterfassung: aus Rohereignissen Schichten bilden. Keine erfundenen Pausen, Enden oder Rundungen.
import { berlin } from "./typen";

export interface StempelEreignis {
  id: string;
  person_id: string;
  art: "ein" | "pause_start" | "pause_ende" | "aus";
  zeit: string;
}

export interface Schicht {
  person_id: string;
  tag: string;
  ein: string;
  aus: string | null;
  pausen: { start: string; ende: string | null }[];
  arbeitMin: number | null;
  pauseMin: number;
  vollstaendig: boolean;
  hinweise: string[];
}

export const STEMPEL_TEXT: Record<StempelEreignis["art"], string> = {
  ein: "Eingestempelt",
  pause_start: "Pause begonnen",
  pause_ende: "Pause beendet",
  aus: "Ausgestempelt",
};

export type StempelZustand = "aus" | "arbeitet" | "pause";

export function zustandNach(letzte: StempelEreignis["art"] | null): StempelZustand {
  if (letzte === "ein" || letzte === "pause_ende") return "arbeitet";
  if (letzte === "pause_start") return "pause";
  return "aus";
}

const min = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000);

/** Ereignisse einer Person (chronologisch) zu Schichten zusammenfassen. */
export function schichten(ereignisse: StempelEreignis[]): Schicht[] {
  const sortiert = [...ereignisse].sort((a, b) => (a.zeit < b.zeit ? -1 : 1));
  const out: Schicht[] = [];
  let akt: Schicht | null = null;
  for (const e of sortiert) {
    if (e.art === "ein") {
      if (akt) {
        akt.hinweise.push("Ausstempeln fehlt, danach erneut eingestempelt.");
        out.push(akt);
      }
      akt = {
        person_id: e.person_id,
        tag: berlin(e.zeit).datum,
        ein: e.zeit,
        aus: null,
        pausen: [],
        arbeitMin: null,
        pauseMin: 0,
        vollstaendig: false,
        hinweise: [],
      };
      continue;
    }
    if (!akt) continue;
    if (e.art === "pause_start") akt.pausen.push({ start: e.zeit, ende: null });
    else if (e.art === "pause_ende") {
      const p = akt.pausen[akt.pausen.length - 1];
      if (p && !p.ende) p.ende = e.zeit;
    } else if (e.art === "aus") {
      akt.aus = e.zeit;
      out.push(akt);
      akt = null;
    }
  }
  if (akt) out.push(akt);
  for (const s of out) {
    const offenePause = s.pausen.some((p) => !p.ende);
    s.pauseMin = s.pausen.reduce((sum, p) => sum + (p.ende ? min(p.start, p.ende) : 0), 0);
    if (!s.aus) s.hinweise.push("Ausstempeln fehlt. Der Tag bleibt unvollständig.");
    if (offenePause) s.hinweise.push("Eine Pause wurde nicht beendet.");
    s.vollstaendig = !!s.aus && !offenePause;
    s.arbeitMin = s.vollstaendig && s.aus ? min(s.ein, s.aus) - s.pauseMin : null;
  }
  return out;
}

export function dauerText(minuten: number | null): string {
  if (minuten === null) return "nicht berechenbar";
  const h = Math.floor(minuten / 60);
  const m = Math.abs(minuten % 60);
  return `${h} Std. ${String(m).padStart(2, "0")} Min.`;
}
