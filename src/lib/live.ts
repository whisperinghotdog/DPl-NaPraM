import "server-only";
import { db } from "./db";
import { toIsoDay } from "./plan/params";
import { loadPublishedSlots } from "./published-plan";
import { berlinToday, formatTime } from "./time";
import type { ClockState } from "./time-calc";
import { loadTimeDays } from "./time-tracking";

export type LiveStatus = { state: ClockState; text: string; stamps: number; corrected: boolean };

export type LiveRoom = {
  roomId: string;
  roomName: string;
  op: string | null;
  slots: {
    slotId: string;
    demand: string;
    shift: string;
    started: boolean;
    person: { id: string; name: string; status: LiveStatus } | null;
  }[];
};

export type LiveLocation = {
  id: string;
  name: string;
  rooms: LiveRoom[];
  openGaps: number;
  openRequests: number;
  unreadDirectives: number;
};

export type LiveOverview = {
  nowIso: string;
  todayIso: string;
  versionLabel: string | null;
  locations: LiveLocation[];
  unplannedPresent: { name: string; status: LiveStatus }[];
};

/** Live-Status ausschließlich aus den heutigen Rohstempeln (keine Korrekturen, keine Schätzung) */
function statusOf(day: { rawSummary: { state: ClockState; since: string | null; lastOut: string | null }; raw: unknown[]; corrected: boolean } | undefined): LiveStatus {
  if (!day || day.raw.length === 0) return { state: "OFF", text: "Noch nicht eingestempelt", stamps: 0, corrected: day?.corrected ?? false };
  const s = day.rawSummary;
  const t = (iso: string | null) => (iso ? formatTime(new Date(iso)) : "?");
  const text =
    s.state === "IN" ? `Im Dienst seit ${t(s.since)}` : s.state === "BREAK" ? `In Pause seit ${t(s.since)}` : s.state === "DONE" ? `Feierabend (${t(s.lastOut)})` : "Noch nicht eingestempelt";
  return { state: s.state, text, stamps: day.raw.length, corrected: day.corrected };
}

export async function loadLiveOverview(now: Date): Promise<LiveOverview> {
  const today = berlinToday(now);
  const todayIso = toIsoDay(today);
  const [{ slots, weeks }, locations, timeDays, pending, directives, users] = await Promise.all([
    loadPublishedSlots(today, today),
    db.location.findMany({
      where: { isActive: true },
      orderBy: { name: "desc" },
      select: { id: true, name: true, rooms: { where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } } },
    }),
    loadTimeDays(db, { fromDay: today, toDay: today, now }),
    db.staffRequest.findMany({ where: { status: "PENDING" }, select: { user: { select: { primaryLocationId: true } } } }),
    db.directive.findMany({
      where: { requiresReceipt: true },
      select: { targetProfessionGroup: true, targetRole: true, targetLocationId: true, receipts: { select: { userId: true } } },
    }),
    db.user.findMany({ where: { isActive: true }, select: { id: true, name: true, role: true, professionGroup: true, primaryLocationId: true } }),
  ]);

  const dayOf = (userId: string) => timeDays.get(userId)?.get(todayIso);
  const planned = new Set(slots.map((s) => s.assignee?.id).filter(Boolean) as string[]);

  const out: LiveLocation[] = locations.map((l) => {
    const rooms: LiveRoom[] = l.rooms.map((r) => {
      const rs = slots.filter((s) => s.roomId === r.id);
      return {
        roomId: r.id,
        roomName: r.name,
        op: rs.length ? `${formatTime(rs[0].opStart)}–${formatTime(rs[0].opEnd)}` : null,
        slots: rs.map((s) => ({
          slotId: s.slotId,
          demand: s.demand,
          shift: `${formatTime(s.shiftStart)}–${formatTime(s.shiftEnd)}`,
          started: s.shiftStart.getTime() <= now.getTime(),
          person: s.assignee ? { ...s.assignee, status: statusOf(dayOf(s.assignee.id)) } : null,
        })),
      };
    });
    // Ungelesen = Quittung offen bei Personen dieses Stammstandorts, die zur Zielgruppe der Anweisung gehören
    let unread = 0;
    for (const d of directives) {
      const got = new Set(d.receipts.map((x) => x.userId));
      for (const u of users) {
        if (u.primaryLocationId !== l.id) continue;
        if (d.targetProfessionGroup && d.targetProfessionGroup !== u.professionGroup) continue;
        if (d.targetRole && d.targetRole !== u.role) continue;
        if (d.targetLocationId && d.targetLocationId !== u.primaryLocationId) continue;
        if (!got.has(u.id)) unread++;
      }
    }
    return {
      id: l.id,
      name: l.name,
      rooms,
      openGaps: rooms.reduce((n, r) => n + r.slots.filter((s) => !s.person).length, 0),
      openRequests: pending.filter((p) => p.user.primaryLocationId === l.id).length,
      unreadDirectives: unread,
    };
  });

  const unplannedPresent = users
    .filter((u) => !planned.has(u.id))
    .map((u) => ({ name: u.name, status: statusOf(dayOf(u.id)) }))
    .filter((x) => x.status.stamps > 0)
    .sort((a, b) => a.name.localeCompare(b.name, "de"));

  return { nowIso: now.toISOString(), todayIso, versionLabel: weeks[0]?.label ?? null, locations: out, unplannedPresent };
}
