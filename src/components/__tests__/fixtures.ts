import type { CellView, EntryView, WeekPlan } from "@/lib/server/plan";
import type { RequestView } from "@/lib/server/requests";

export const entry = (partial: Partial<EntryView> & { kuerzel: string }): EntryView => ({
  raw: partial.kuerzel,
  employeeId: `id-${partial.kuerzel}`,
  time: "07:30–15:30",
  absence: null,
  tags: [],
  cancelled: false,
  warnings: [],
  ...partial,
});

export const cellView = (text: string, entries: EntryView[] = [], extra: Partial<CellView> = {}): CellView => ({ text, entries, warnings: [], cancelledOn: null, ...extra });

export function makePlan(cells: Record<string, CellView> = {}): WeekPlan {
  return {
    weekStart: "2026-11-09",
    calendarWeek: 46,
    dates: ["2026-11-09", "2026-11-10"],
    published: false,
    locations: [
      { id: "ocm", code: "OCM", name: "OCM", kind: "OP", groupName: null },
      { id: "buc", code: "BUC", name: "Buchberger", kind: "OP", groupName: "Buchberger / Desmyttére / Engelschalk" },
      { id: "des", code: "DES", name: "Desmyttére", kind: "OP", groupName: "Buchberger / Desmyttére / Engelschalk" },
      { id: "eng", code: "ENG", name: "Engelschalk", kind: "OP", groupName: "Buchberger / Desmyttére / Engelschalk" },
    ],
    employees: [
      { id: "id-JaGei", kuerzel: "JaGei", name: "Jan Geisler", qualification: "F", weekTargetMinutes: 2400, weekActualMinutes: 450, balanceMinutes: -1950, vacationRemaining: 30 },
      { id: "id-RaNus", kuerzel: "RaNus", name: "Rana Nussbaum", qualification: "A", weekTargetMinutes: 2310, weekActualMinutes: 0, balanceMinutes: 300, vacationRemaining: 29 },
    ],
    cells,
    absences: [],
    operateurs: ["Buchberger"],
  };
}

export const request = (partial: Partial<RequestView> = {}): RequestView => ({
  id: "r1",
  type: "URLAUB",
  status: "OFFEN",
  employeeId: "id-RaNus",
  kuerzel: "RaNus",
  employeeName: "Rana Nussbaum",
  dateFrom: "2026-11-16",
  dateTo: "2026-11-20",
  locationCode: null,
  swapWithId: null,
  swapWithKuerzel: null,
  note: "",
  decisionNote: "",
  createdAt: "2026-11-09T08:00:00.000Z",
  ...partial,
});
