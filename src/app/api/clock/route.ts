import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError, readJson, requirePermission } from "@/lib/api";
import { allowedNext, CLOCK_LABELS, STATE_LABELS, type ClockType } from "@/lib/time-calc";
import { todayStatus } from "@/lib/time-tracking";

type Body = { type?: string; source?: string };
const TYPES: ClockType[] = ["CLOCK_IN", "BREAK_START", "BREAK_END", "CLOCK_OUT"];

/**
 * 1-Tap-Stempeln. Zeitpunkt = Serverzeit (nicht vom Gerät übernommen).
 * Schreibt einen neuen, unveränderlichen RawClockEvent (append-only per Trigger) und einen AuditLog-Eintrag.
 * Nur der im aktuellen Zustand passende Stempel ist erlaubt (verhindert Doppel-Taps).
 */
export async function POST(req: Request) {
  try {
    const me = await requirePermission("TIME_CLOCK_SELF");
    const b = await readJson<Body>(req);
    if (!TYPES.includes(b.type as ClockType)) throw new ApiError(400, "Stempelart ungültig");
    const type = b.type as ClockType;
    const source = b.source === "MOBILE" ? "MOBILE" : "WEB";

    const out = await db.$transaction(async (tx) => {
      const now = new Date();
      const day = await todayStatus(tx, me.id, now);
      const state = day.effectiveSummary.state;
      if (!allowedNext(state).includes(type)) {
        throw new ApiError(409, `„${CLOCK_LABELS[type]}“ ist im Status „${STATE_LABELS[state]}“ nicht möglich`, { state });
      }
      const ev = await tx.rawClockEvent.create({ data: { userId: me.id, type, timestamp: now, source } });
      await tx.auditLog.create({
        data: {
          actorId: me.id,
          action: "CLOCK_EVENT",
          entityType: "RawClockEvent",
          entityId: ev.id,
          afterJson: { clockType: CLOCK_LABELS[type], timestamp: now.toISOString(), source, previousState: STATE_LABELS[state] },
        },
      });
      return { id: ev.id, type, timestamp: now.toISOString() };
    });
    return NextResponse.json(out, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
