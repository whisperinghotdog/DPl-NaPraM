import { describe, expect, it } from "vitest";
import {
  absenceCreditMinutes,
  computeAccount,
  dailyTargetMinutes,
  mergeIntervals,
  netDayMinutes,
  netShiftMinutes,
  requiredBreakMinutes,
  type AccountInput,
} from "./hours";

const t = (h: number, m = 0) => h * 60 + m;

describe("Netto-Stundenberechnung", () => {
  it("zieht gesetzliche Pausen ab: 30 Min. ab 6 Std., 45 Min. ab 9 Std.", () => {
    expect(requiredBreakMinutes(t(5, 59))).toBe(0);
    expect(requiredBreakMinutes(t(6))).toBe(30);
    expect(requiredBreakMinutes(t(8, 59))).toBe(30);
    expect(requiredBreakMinutes(t(9))).toBe(45);
    expect(requiredBreakMinutes(t(12))).toBe(45);
  });

  it("berechnet die Netto-Zeit einer Schicht", () => {
    expect(netShiftMinutes(t(7), t(12))).toBe(t(5));
    expect(netShiftMinutes(t(7), t(13))).toBe(t(5, 30));
    expect(netShiftMinutes(t(7, 30), t(15, 30))).toBe(t(7, 30));
    expect(netShiftMinutes(t(7), t(16))).toBe(t(8, 15));
    expect(netShiftMinutes(t(7), t(7))).toBe(0);
  });

  it("vereinigt überlappende Schichten und rechnet Lücken als Pause an", () => {
    expect(mergeIntervals([{ start: t(10), end: t(12) }, { start: t(7), end: t(11) }, { start: t(13), end: t(13) }])).toEqual([{ start: t(7), end: t(12) }]);
    // 7–11 + 12–16 = 8 Std. Anwesenheit, 60 Min. Lücke deckt die 30 Min. Pause
    expect(netDayMinutes([{ start: t(7), end: t(11) }, { start: t(12), end: t(16) }])).toBe(t(8));
    // 15 Min. Lücke: es fehlen noch 15 Min. Pause
    expect(netDayMinutes([{ start: t(7), end: t(11) }, { start: t(11, 15), end: t(15, 15) }])).toBe(t(7, 45));
    expect(netDayMinutes([])).toBe(0);
  });
});

describe("Tages-Soll und Abwesenheits-Verrechnung", () => {
  it("berechnet das Tages-Soll aus den Vertrags-Sollstunden", () => {
    expect(dailyTargetMinutes(40)).toBe(480);
    expect(dailyTargetMinutes(38.5)).toBe(462);
    expect(dailyTargetMinutes(0)).toBe(0);
  });

  it("schreibt bei Urlaub und Krank das Tages-Soll gut, bei FZA nichts", () => {
    expect(absenceCreditMinutes("U", "2026-11-09", 40)).toBe(480);
    expect(absenceCreditMinutes("K", "2026-11-09", 38.5)).toBe(462);
    expect(absenceCreditMinutes("FZA", "2026-11-09", 40)).toBe(0);
    // Wochenende: kein Soll, keine Gutschrift
    expect(absenceCreditMinutes("U", "2026-11-14", 40)).toBe(0);
  });
});

describe("Stundenkonto", () => {
  const base: AccountInput = {
    weeklyTargetHours: 40,
    vacationDaysPerYear: 30,
    openingBalanceMinutes: 120,
    from: "2026-11-09",
    to: "2026-11-15",
    shifts: [],
    absences: [],
  };

  it("Soll = Arbeitstage x Tages-Soll, Saldo = Übertrag + Ist + Gutschrift − Soll", () => {
    const account = computeAccount({
      ...base,
      shifts: [
        { date: "2026-11-09", start: t(7), end: t(16) }, // 8:15 netto
        { date: "2026-11-10", start: t(7), end: t(11) },
        { date: "2026-11-10", start: t(12), end: t(16) }, // 8:00 netto
        { date: "2026-11-20", start: t(7), end: t(16) }, // außerhalb
      ],
      absences: [
        { date: "2026-11-11", type: "U", creditedMinutes: 480 },
        { date: "2026-11-12", type: "FZA", creditedMinutes: 0 },
        { date: "2026-11-13", type: "K", creditedMinutes: 480 },
      ],
    });
    expect(account.targetMinutes).toBe(5 * 480);
    expect(account.workedMinutes).toBe(t(16, 15));
    expect(account.creditedMinutes).toBe(960);
    expect(account.balanceMinutes).toBe(120 + t(16, 15) + 960 - 2400);
    expect(account.vacationTaken).toBe(1);
    expect(account.vacationRemaining).toBe(29);
  });

  it("FZA senkt den Saldo genau um das Tages-Soll, Urlaub ist saldoneutral", () => {
    const week = (absences: AccountInput["absences"]) =>
      computeAccount({
        ...base,
        openingBalanceMinutes: 0,
        shifts: ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12"].map((date) => ({ date, start: t(7), end: t(15, 30) })),
        absences,
      }).balanceMinutes;
    expect(week([{ date: "2026-11-13", type: "U", creditedMinutes: 480 }])).toBe(0);
    expect(week([{ date: "2026-11-13", type: "FZA", creditedMinutes: 0 }])).toBe(-480);
  });

  it("zählt doppelte Abwesenheits-Einträge eines Tages nur einmal", () => {
    const account = computeAccount({
      ...base,
      absences: [
        { date: "2026-11-11", type: "U", creditedMinutes: 480 },
        { date: "2026-11-11", type: "U", creditedMinutes: 480 },
      ],
    });
    expect(account.creditedMinutes).toBe(480);
    expect(account.vacationTaken).toBe(1);
  });

  it("zählt Urlaub im Kalenderjahr des Stichtags – auch geplante Tage, aber keine Wochenenden", () => {
    const account = computeAccount({
      ...base,
      absences: [
        { date: "2026-12-21", type: "U", creditedMinutes: 480 },
        { date: "2026-12-19", type: "U", creditedMinutes: 0 },
        { date: "2027-01-04", type: "U", creditedMinutes: 480 },
      ],
    });
    expect(account.vacationTaken).toBe(1);
    expect(account.creditedMinutes).toBe(0);
  });

  it("liefert vor Kontostart ein leeres Soll", () => {
    const account = computeAccount({ ...base, from: "2026-11-16", to: "2026-11-15" });
    expect(account.targetMinutes).toBe(0);
    expect(account.balanceMinutes).toBe(120);
  });
});
