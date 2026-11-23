import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { toIsoDay } from "./plan/params";
import { addDays, berlinDateTime, berlinToday } from "./time";
import { summarize, type CalcEvent, type ClockType, type DaySummary } from "./time-calc";

type Client = Prisma.TransactionClient | typeof db;

export type CorrInfo = {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  requestedType: ClockType;
  requestedAt: string;
  reason: string;
  requestedBy: string;
  requestedById: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
  rawClockEventId: string | null;
};

export type RawRow = {
  id: string;
  type: ClockType;
  at: string;
  source: string;
  /** maßgebliche Korrektur für die Anzeige: genehmigt > offen > abgelehnt (jeweils neueste) */
  correction: CorrInfo | null;
  hasPending: boolean;
};

export type DayData = {
  day: string;
  raw: RawRow[];
  /** Nachmeldungen ohne Rohstempel */
  extras: CorrInfo[];
  /** Berechnung nur aus Rohstempeln */
  rawSummary: DaySummary;
  /** Rohstempel mit genehmigten Korrekturen (Rohstempel selbst bleiben unverändert) */
  effectiveSummary: DaySummary;
  effectiveEvents: (CalcEvent & { origin: "RAW" | "CORRECTED" | "ADDED"; reviewedBy?: string | null })[];
  corrected: boolean;
};

const CORR_SELECT = {
  id: true,
  status: true,
  requestedType: true,
  requestedTimestamp: true,
  reason: true,
  rawClockEventId: true,
  day: true,
  forUserId: true,
  requestedById: true,
  reviewedAt: true,
  reviewNote: true,
  createdAt: true,
  requestedBy: { select: { name: true } },
  reviewedBy: { select: { name: true } },
} as const;

/** Berliner Tagesgrenzen in UTC */
export function dayBounds(fromDay: Date, toDay: Date) {
  return { gte: berlinDateTime(fromDay, "00:00"), lt: berlinDateTime(addDays(toDay, 1), "00:00") };
}

/**
 * Lädt Rohstempel und Korrekturanträge und bildet je Person und Tag:
 * Rohstempel (unverändert), Nachmeldungen, Berechnung roh und effektiv.
 */
export async function loadTimeDays(
  c: Client,
  opts: { userIds?: string[]; fromDay: Date; toDay: Date; now: Date },
): Promise<Map<string, Map<string, DayData>>> {
  const bounds = dayBounds(opts.fromDay, opts.toDay);
  const raws = await c.rawClockEvent.findMany({
    where: { timestamp: bounds, ...(opts.userIds ? { userId: { in: opts.userIds } } : {}) },
    orderBy: { timestamp: "asc" },
    select: { id: true, userId: true, type: true, timestamp: true, source: true },
  });
  const corrections = await c.timeCorrectionRequest.findMany({
    where: {
      ...(opts.userIds ? { forUserId: { in: opts.userIds } } : {}),
      OR: [{ rawClockEventId: { in: raws.map((r) => r.id) } }, { rawClockEventId: null, day: { gte: opts.fromDay, lte: opts.toDay } }],
    },
    orderBy: { createdAt: "asc" },
    select: CORR_SELECT,
  });

  const info = (k: (typeof corrections)[number]): CorrInfo => ({
    id: k.id,
    status: k.status,
    requestedType: k.requestedType,
    requestedAt: k.requestedTimestamp.toISOString(),
    reason: k.reason,
    requestedBy: k.requestedBy.name,
    requestedById: k.requestedById,
    reviewedBy: k.reviewedBy?.name ?? null,
    reviewedAt: k.reviewedAt?.toISOString() ?? null,
    reviewNote: k.reviewNote,
    createdAt: k.createdAt.toISOString(),
    rawClockEventId: k.rawClockEventId,
  });
  const byRaw = new Map<string, CorrInfo[]>();
  for (const k of corrections) if (k.rawClockEventId) byRaw.set(k.rawClockEventId, [...(byRaw.get(k.rawClockEventId) ?? []), info(k)]);

  const todayIso = toIsoDay(berlinToday(opts.now));
  const out = new Map<string, Map<string, DayData>>();
  const dayOf = (userId: string, day: string) => {
    let u = out.get(userId);
    if (!u) out.set(userId, (u = new Map()));
    let d = u.get(day);
    if (!d) {
      d = { day, raw: [], extras: [], rawSummary: summarize([], null), effectiveSummary: summarize([], null), effectiveEvents: [], corrected: false };
      u.set(day, d);
    }
    return d;
  };
  const latest = (list: CorrInfo[], status: CorrInfo["status"]) =>
    list.filter((x) => x.status === status).sort((a, b) => (b.reviewedAt ?? b.createdAt).localeCompare(a.reviewedAt ?? a.createdAt))[0] ?? null;

  for (const r of raws) {
    const list = byRaw.get(r.id) ?? [];
    dayOf(r.userId, toIsoDay(berlinToday(r.timestamp))).raw.push({
      id: r.id,
      type: r.type,
      at: r.timestamp.toISOString(),
      source: r.source,
      correction: latest(list, "APPROVED") ?? latest(list, "PENDING") ?? latest(list, "REJECTED"),
      hasPending: list.some((x) => x.status === "PENDING"),
    });
  }
  for (const k of corrections) if (!k.rawClockEventId && k.day) dayOf(k.forUserId, toIsoDay(k.day)).extras.push(info(k));

  for (const days of out.values()) {
    for (const d of days.values()) {
      const nowIso = d.day === todayIso ? opts.now.toISOString() : null;
      const effective: DayData["effectiveEvents"] = [];
      for (const r of d.raw) {
        const ok = r.correction?.status === "APPROVED" ? r.correction : null;
        effective.push(
          ok
            ? { type: ok.requestedType, at: ok.requestedAt, origin: "CORRECTED", reviewedBy: ok.reviewedBy }
            : { type: r.type, at: r.at, origin: "RAW" },
        );
      }
      for (const x of d.extras) if (x.status === "APPROVED") effective.push({ type: x.requestedType, at: x.requestedAt, origin: "ADDED", reviewedBy: x.reviewedBy });
      effective.sort((a, b) => a.at.localeCompare(b.at));
      d.effectiveEvents = effective;
      d.corrected = effective.some((e) => e.origin !== "RAW");
      d.rawSummary = summarize(d.raw.map((r) => ({ type: r.type, at: r.at })), nowIso);
      d.effectiveSummary = summarize(effective, nowIso);
    }
  }
  return out;
}

/** Leerer Tag (keine Stempel) */
export function emptyDay(day: string): DayData {
  return { day, raw: [], extras: [], rawSummary: summarize([], null), effectiveSummary: summarize([], null), effectiveEvents: [], corrected: false };
}

/** Aktueller Stempelstatus einer Person (heute, effektiv) */
export async function todayStatus(c: Client, userId: string, now: Date) {
  const today = berlinToday(now);
  const map = await loadTimeDays(c, { userIds: [userId], fromDay: today, toDay: today, now });
  return map.get(userId)?.get(toIsoDay(today)) ?? emptyDay(toIsoDay(today));
}
