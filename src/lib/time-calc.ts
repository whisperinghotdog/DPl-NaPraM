/**
 * Reine Arbeitszeit-Berechnung aus Stempeln (Server und Browser).
 * Grundsätze:
 * - Es zählt nur, was gestempelt ist. Keine automatischen Pausenabzüge, keine Rundung, keine Grenzwerte
 *   (Pausen-/Rundungsregel und Höchstarbeitszeit sind laut Systemgrenzen ungeklärt).
 * - Fehlt ein Gehen-Stempel an einem vergangenen Tag, wird KEIN Ende erfunden – der Tag gilt als unvollständig.
 * - Unplausible Reihenfolgen werden gemeldet und bei der Berechnung übersprungen.
 */

export type ClockType = "CLOCK_IN" | "BREAK_START" | "BREAK_END" | "CLOCK_OUT";
export type ClockState = "OFF" | "IN" | "BREAK" | "DONE";
export type CalcEvent = { type: ClockType; at: string };

export const CLOCK_LABELS: Record<ClockType, string> = {
  CLOCK_IN: "Kommen",
  BREAK_START: "Pause Beginn",
  BREAK_END: "Pause Ende",
  CLOCK_OUT: "Gehen",
};

export type DaySummary = {
  state: ClockState;
  /** Beginn des aktuellen Zustands (Kommen der laufenden Schicht, Pausenbeginn bzw. letztes Gehen) */
  since: string | null;
  firstIn: string | null;
  lastOut: string | null;
  workMin: number;
  breakMin: number;
  presenceMin: number;
  /** läuft noch (heute, nicht ausgestempelt) – Werte bis „jetzt“ */
  running: boolean;
  /** vergangener Tag ohne abschließenden Gehen-Stempel */
  incomplete: boolean;
  anomalies: string[];
};

/** Welche Stempel sind im jeweiligen Zustand erlaubt? */
export function allowedNext(state: ClockState): ClockType[] {
  if (state === "IN") return ["BREAK_START", "CLOCK_OUT"];
  if (state === "BREAK") return ["BREAK_END"];
  return ["CLOCK_IN"];
}

const min = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60000));

export function summarize(events: CalcEvent[], nowIso: string | null): DaySummary {
  const sorted = [...events].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  let state: ClockState = "OFF";
  let since: string | null = null;
  let segStart: string | null = null;
  let shiftStart: string | null = null;
  let breakStart: string | null = null;
  let firstIn: string | null = null;
  let lastOut: string | null = null;
  let work = 0;
  let brk = 0;
  const anomalies: string[] = [];
  const t = (iso: string) => new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

  for (const e of sorted) {
    switch (e.type) {
      case "CLOCK_IN":
        if (state === "OFF" || state === "DONE") {
          state = "IN";
          since = segStart = shiftStart = e.at;
          firstIn ??= e.at;
        } else anomalies.push(`${t(e.at)} Kommen, obwohl bereits eingestempelt – ignoriert`);
        break;
      case "BREAK_START":
        if (state === "IN") {
          work += min(segStart!, e.at);
          state = "BREAK";
          since = breakStart = e.at;
        } else anomalies.push(`${t(e.at)} Pause Beginn ohne laufenden Dienst – ignoriert`);
        break;
      case "BREAK_END":
        if (state === "BREAK") {
          brk += min(breakStart!, e.at);
          state = "IN";
          segStart = e.at;
          since = shiftStart;
        } else anomalies.push(`${t(e.at)} Pause Ende ohne Pausenbeginn – ignoriert`);
        break;
      case "CLOCK_OUT":
        if (state === "IN") {
          work += min(segStart!, e.at);
          state = "DONE";
          since = lastOut = e.at;
        } else if (state === "BREAK") {
          brk += min(breakStart!, e.at);
          anomalies.push(`${t(e.at)} Gehen während der Pause – Pause bis Gehen gezählt`);
          state = "DONE";
          since = lastOut = e.at;
        } else anomalies.push(`${t(e.at)} Gehen ohne Kommen – ignoriert`);
        break;
    }
  }

  let running = false;
  let incomplete = false;
  if (state === "IN" || state === "BREAK") {
    if (nowIso) {
      running = true;
      if (state === "IN") work += min(segStart!, nowIso);
      else brk += min(breakStart!, nowIso);
    } else {
      incomplete = true;
    }
  }
  return { state, since, firstIn, lastOut, workMin: work, breakMin: brk, presenceMin: work + brk, running, incomplete, anomalies };
}

export function fmtMinutes(m: number): string {
  const h = Math.floor(m / 60);
  return `${h}:${String(m % 60).padStart(2, "0")} h`;
}

export const STATE_LABELS: Record<ClockState, string> = {
  OFF: "Nicht eingestempelt",
  IN: "Im Dienst",
  BREAK: "In Pause",
  DONE: "Feierabend",
};

export const FOUR_EYES_MESSAGE = "Vier-Augen-Prinzip: Eigene Korrekturen dürfen nicht selbst freigegeben werden.";
