import type { EmployeeInput, EmployeeRecord } from "./server/employees";
import type { CellInput, WeekPlan } from "./server/plan";
import type { RequestView, SwapCandidate } from "./server/requests";
import type { TemplateView } from "./server/templates";

export type ActionResult<T = null> = { ok: true; data: T } | { ok: false; error: string };

export interface PlanActions {
  saveCells: (weekStart: string, inputs: CellInput[]) => Promise<ActionResult<WeekPlan>>;
  publishWeek: (weekStart: string) => Promise<ActionResult<{ plan: WeekPlan; notified: number }>>;
  decideRequest: (requestId: string, approve: boolean, weekStart: string) => Promise<ActionResult<{ plan: WeekPlan; requests: RequestView[] }>>;
  saveTemplate: (name: string, weekStart: string) => Promise<ActionResult<TemplateView[]>>;
  deleteTemplate: (templateId: string) => Promise<ActionResult<TemplateView[]>>;
  rolloutTemplate: (templateId: string, startWeek: string, weeks: number) => Promise<ActionResult<{ plan: WeekPlan; written: number }>>;
}

export interface SelfServiceActions {
  createAbsenceRequest: (input: { type: "URLAUB" | "FZA"; dateFrom: string; dateTo: string; note: string }) => Promise<ActionResult>;
  createWishRequest: (input: { date: string; locationId: string | null; note: string }) => Promise<ActionResult>;
  setAvailability: (input: { weekday: number; available: boolean }) => Promise<ActionResult>;
  listSwapCandidates: (date: string, locationId: string) => Promise<ActionResult<SwapCandidate[]>>;
  createSwapRequest: (input: { date: string; locationId: string; swapWithId: string }) => Promise<ActionResult>;
  respondToSwap: (requestId: string, accept: boolean) => Promise<ActionResult>;
}

export type SaveEmployeeAction = (input: EmployeeInput) => Promise<ActionResult<EmployeeRecord[]>>;
