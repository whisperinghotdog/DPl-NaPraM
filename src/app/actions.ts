"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-types";
import { ForbiddenError, homePathFor } from "@/lib/domain/rbac";
import { isRole } from "@/lib/domain/constants";
import { login, logout, SESSION_COOKIE } from "@/lib/server/auth";
import { ValidationError, type Ctx } from "@/lib/server/context";
import { prisma } from "@/lib/server/db";
import { listEmployees, saveEmployee, type EmployeeInput, type EmployeeRecord } from "@/lib/server/employees";
import { markNotificationsRead } from "@/lib/server/notifications";
import { getWeekPlan, publishWeek, saveCells, type CellInput, type WeekPlan } from "@/lib/server/plan";
import {
  createAbsenceRequest,
  createSwapRequest,
  createWishRequest,
  decideRequest,
  listOpenRequests,
  listSwapCandidates,
  respondToSwap,
  setAvailability,
  type RequestView,
  type SwapCandidate,
} from "@/lib/server/requests";
import { getCtx } from "@/lib/server/session";
import { deleteTemplate, listTemplates, rolloutTemplate, saveWeekAsTemplate, type TemplateView } from "@/lib/server/templates";

async function run<T>(fn: (ctx: Ctx) => Promise<T>): Promise<ActionResult<T>> {
  const ctx = await getCtx();
  if (!ctx) return { ok: false, error: "Nicht angemeldet" };
  try {
    return { ok: true, data: await fn(ctx) };
  } catch (error) {
    if (error instanceof ValidationError || error instanceof ForbiddenError) return { ok: false, error: error.message };
    throw error;
  }
}

export async function loginAction(_previous: { error: string }, formData: FormData): Promise<{ error: string }> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const session = await login(prisma, email, password);
  if (!session || !isRole(session.role)) return { error: "E-Mail oder Passwort ist falsch." };
  (await cookies()).set(SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: session.expiresAt,
  });
  redirect(homePathFor(session.role));
}

export async function logoutAction(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await logout(prisma, token);
  store.delete(SESSION_COOKIE);
  redirect("/login");
}

export async function saveCellsAction(weekStart: string, inputs: CellInput[]): Promise<ActionResult<WeekPlan>> {
  return run(async (ctx) => {
    await saveCells(ctx, inputs);
    return getWeekPlan(ctx, weekStart);
  });
}

export async function publishWeekAction(weekStart: string): Promise<ActionResult<{ plan: WeekPlan; notified: number }>> {
  return run(async (ctx) => {
    const notified = await publishWeek(ctx, weekStart);
    return { plan: await getWeekPlan(ctx, weekStart), notified };
  });
}

export async function decideRequestAction(
  requestId: string,
  approve: boolean,
  weekStart: string,
): Promise<ActionResult<{ plan: WeekPlan; requests: RequestView[] }>> {
  return run(async (ctx) => {
    await decideRequest(ctx, requestId, approve);
    return { plan: await getWeekPlan(ctx, weekStart), requests: await listOpenRequests(ctx) };
  });
}

export async function saveTemplateAction(name: string, weekStart: string): Promise<ActionResult<TemplateView[]>> {
  return run(async (ctx) => {
    await saveWeekAsTemplate(ctx, name, weekStart);
    return listTemplates(ctx);
  });
}

export async function deleteTemplateAction(templateId: string): Promise<ActionResult<TemplateView[]>> {
  return run(async (ctx) => {
    await deleteTemplate(ctx, templateId);
    return listTemplates(ctx);
  });
}

export async function rolloutTemplateAction(
  templateId: string,
  startWeek: string,
  weeks: number,
): Promise<ActionResult<{ plan: WeekPlan; written: number }>> {
  return run(async (ctx) => {
    const written = await rolloutTemplate(ctx, templateId, startWeek, weeks);
    return { plan: await getWeekPlan(ctx, startWeek), written };
  });
}

export async function saveEmployeeAction(input: EmployeeInput): Promise<ActionResult<EmployeeRecord[]>> {
  return run(async (ctx) => {
    await saveEmployee(ctx, input);
    return listEmployees(ctx);
  });
}

export async function createAbsenceRequestAction(input: { type: "URLAUB" | "FZA"; dateFrom: string; dateTo: string; note: string }): Promise<ActionResult> {
  return run(async (ctx) => {
    await createAbsenceRequest(ctx, input);
    return null;
  });
}

export async function createWishRequestAction(input: { date: string; locationId: string | null; note: string }): Promise<ActionResult> {
  return run(async (ctx) => {
    await createWishRequest(ctx, input);
    return null;
  });
}

export async function setAvailabilityAction(input: { weekday: number; available: boolean }): Promise<ActionResult> {
  return run(async (ctx) => {
    await setAvailability(ctx, input);
    return null;
  });
}

export async function listSwapCandidatesAction(date: string, locationId: string): Promise<ActionResult<SwapCandidate[]>> {
  return run((ctx) => listSwapCandidates(ctx, date, locationId));
}

export async function createSwapRequestAction(input: { date: string; locationId: string; swapWithId: string }): Promise<ActionResult> {
  return run(async (ctx) => {
    await createSwapRequest(ctx, input);
    return null;
  });
}

export async function respondToSwapAction(requestId: string, accept: boolean): Promise<ActionResult> {
  return run(async (ctx) => {
    await respondToSwap(ctx, requestId, accept);
    return null;
  });
}

export async function markNotificationsReadAction(): Promise<ActionResult<number>> {
  return run((ctx) => markNotificationsRead(ctx));
}
