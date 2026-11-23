import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError, HHMM, readJson, requirePermission } from "@/lib/api";
import { isIsoDate, parseDay, toIsoDay } from "@/lib/plan/params";
import { berlinDateTime, berlinToday, formatTime } from "@/lib/time";
import { CLOCK_LABELS, type ClockType } from "@/lib/time-calc";

type Body = { rawClockEventId?: string; day?: string; requestedType?: string; requestedTime?: string; reason?: string };
const TYPES: ClockType[] = ["CLOCK_IN", "BREAK_START", "BREAK_END", "CLOCK_OUT"];

/**
 * Korrektur zu einem eigenen Rohstempel beantragen oder einen fehlenden Stempel nachmelden.
 * Der Rohstempel wird NICHT verändert (Trigger: RawClockEvent ist append-only) – es entsteht nur ein Antrag.
 */
export async function POST(req: Request) {
  try {
    const me = await requirePermission("TIME_CLOCK_SELF");
    const b = await readJson<Body>(req);
    const reason = (b.reason ?? "").trim();
    if (reason.length < 5) throw new ApiError(400, "Bitte eine Begründung angeben (mind. 5 Zeichen)");
    if (reason.length > 500) throw new ApiError(400, "Begründung: max. 500 Zeichen");
    if (!b.requestedTime || !HHMM.test(b.requestedTime)) throw new ApiError(400, "Uhrzeit ungültig (HH:MM)");

    let day: Date;
    let type: ClockType;
    let raw: { id: string; type: ClockType; timestamp: Date } | null = null;
    if (b.rawClockEventId) {
      raw = await db.rawClockEvent.findFirst({ where: { id: b.rawClockEventId, userId: me.id }, select: { id: true, type: true, timestamp: true } });
      if (!raw) throw new ApiError(404, "Rohstempel nicht gefunden oder nicht deiner");
      const open = await db.timeCorrectionRequest.count({ where: { rawClockEventId: raw.id, status: "PENDING" } });
      if (open) throw new ApiError(409, "Zu diesem Rohstempel ist bereits eine Korrektur offen");
      day = berlinToday(raw.timestamp);
      type = raw.type;
    } else {
      if (!isIsoDate(b.day)) throw new ApiError(400, "Tag ungültig");
      if (!TYPES.includes(b.requestedType as ClockType)) throw new ApiError(400, "Stempelart ungültig");
      day = parseDay(b.day);
      type = b.requestedType as ClockType;
    }
    const requestedTimestamp = berlinDateTime(day, b.requestedTime);
    if (requestedTimestamp > new Date()) throw new ApiError(422, "Die beantragte Zeit liegt in der Zukunft");
    if (raw && raw.timestamp.getTime() === requestedTimestamp.getTime()) throw new ApiError(422, "Die beantragte Zeit entspricht dem Rohstempel");

    const created = await db.$transaction(async (tx) => {
      const c = await tx.timeCorrectionRequest.create({
        data: {
          forUserId: me.id,
          rawClockEventId: raw?.id ?? null,
          day,
          requestedType: type,
          requestedTimestamp,
          reason,
          requestedById: me.id,
        },
        select: { id: true },
      });
      await tx.auditLog.create({
        data: {
          actorId: me.id,
          action: "CORRECTION_REQUESTED",
          entityType: "TimeCorrectionRequest",
          entityId: c.id,
          beforeJson: raw ? { clockType: CLOCK_LABELS[raw.type], original: formatTime(raw.timestamp), date: toIsoDay(day) } : { original: "kein Rohstempel (Nachmeldung)" },
          afterJson: { clockType: CLOCK_LABELS[type], requestedTime: b.requestedTime, date: toIsoDay(day), reason, rawUnchanged: true },
        },
      });
      return c;
    });
    return NextResponse.json({ id: created.id }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
