import { FirstVisitHint } from "@/components/first-visit-hint";
import { Suspense } from "react";
import { Guarded } from "@/components/access-guard";
import { redirect } from "next/navigation";
import { LoadingBlock } from "@/components/ui";
import { TimeBoard, type TimeBoardData } from "@/components/time/time-board";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/demo-role";
import { hasPermission } from "@/lib/permissions";
import { isIsoDate, parseDay, toIsoDay } from "@/lib/plan/params";
import { addDays, berlinToday, mondayOf } from "@/lib/time";
import { summarize, type CalcEvent } from "@/lib/time-calc";
import { emptyDay, loadTimeDays, type DayData } from "@/lib/time-tracking";

export default function ZeiterfassungPage(props: PageProps<"/zeiterfassung">) {
  return (
    <Suspense fallback={<LoadingBlock rows={3} />}>
      <Guarded path="/zeiterfassung">
        <Content searchParams={props.searchParams} />
      </Guarded>
    </Suspense>
  );
}

const CORR_SELECT = {
  id: true,
  status: true,
  requestedType: true,
  requestedTimestamp: true,
  reason: true,
  day: true,
  createdAt: true,
  reviewedAt: true,
  reviewNote: true,
  requestedById: true,
  forUserId: true,
  forUser: { select: { name: true } },
  requestedBy: { select: { name: true } },
  reviewedBy: { select: { name: true } },
  rawClockEvent: { select: { id: true, type: true, timestamp: true, source: true } },
} as const;

async function Content({ searchParams }: { searchParams: PageProps<"/zeiterfassung">["searchParams"] }) {
  const [me, sp] = await Promise.all([getCurrentUser(), searchParams]);
  if (!me) redirect("/login?next=/zeiterfassung");
  const now = new Date();
  const today = berlinToday(now);
  const todayIso = toIsoDay(today);
  const day = typeof sp.day === "string" && isIsoDate(sp.day) && parseDay(sp.day) <= today ? parseDay(sp.day) : today;
  const monday = mondayOf(day);
  const sunday = addDays(monday, 6);

  const canClock = hasPermission(me.permissions, "TIME_CLOCK_SELF");
  const canReview = hasPermission(me.permissions, "TIME_CORRECTION_REVIEW");
  const canViewAll = hasPermission(me.permissions, "TIME_VIEW_ALL");

  // Eigene Woche (+ heute für die Stempelkarte, falls andere Woche gewählt)
  const fromDay = monday < today ? monday : today;
  const toDay = sunday > today ? sunday : today;
  const mine = (await loadTimeDays(db, { userIds: [me.id], fromDay, toDay, now })).get(me.id) ?? new Map<string, DayData>();
  const weekDays = Array.from({ length: 7 }, (_, i) => toIsoDay(addDays(monday, i)));

  const [myCorrections, pending, decided, users] = await Promise.all([
    db.timeCorrectionRequest.findMany({ where: { forUserId: me.id }, orderBy: { createdAt: "desc" }, take: 30, select: CORR_SELECT }),
    canReview ? db.timeCorrectionRequest.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, select: CORR_SELECT }) : Promise.resolve([]),
    canReview ? db.timeCorrectionRequest.findMany({ where: { status: { not: "PENDING" } }, orderBy: { reviewedAt: "desc" }, take: 10, select: CORR_SELECT }) : Promise.resolve([]),
    canViewAll ? db.user.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true } }) : Promise.resolve([]),
  ]);

  const corr = (c: (typeof myCorrections)[number]) => ({
    id: c.id,
    status: c.status,
    person: c.forUser.name,
    requestedBy: c.requestedBy.name,
    own: c.requestedById === me.id || c.forUserId === me.id,
    date: c.day ? toIsoDay(c.day) : c.rawClockEvent ? toIsoDay(berlinToday(c.rawClockEvent.timestamp)) : "",
    requestedType: c.requestedType,
    requestedAt: c.requestedTimestamp.toISOString(),
    reason: c.reason,
    createdAt: c.createdAt.toISOString(),
    reviewedBy: c.reviewedBy?.name ?? null,
    reviewedAt: c.reviewedAt?.toISOString() ?? null,
    reviewNote: c.reviewNote,
    raw: c.rawClockEvent ? { type: c.rawClockEvent.type, at: c.rawClockEvent.timestamp.toISOString(), source: c.rawClockEvent.source } : null,
  });

  // Vorschau der Wirkung je offenem Antrag: Arbeitszeit des Tages vorher/nachher (Rohstempel bleibt unberührt)
  const pendingOut = await Promise.all(
    pending.map(async (c) => {
      const base = corr(c);
      const d = c.day ?? (c.rawClockEvent ? berlinToday(c.rawClockEvent.timestamp) : null);
      if (!d) return { ...base, effect: null };
      const dayData = (await loadTimeDays(db, { userIds: [c.forUserId], fromDay: d, toDay: d, now })).get(c.forUserId)?.get(toIsoDay(d)) ?? emptyDay(toIsoDay(d));
      const nowIso = toIsoDay(d) === todayIso ? now.toISOString() : null;
      let events: CalcEvent[] = dayData.effectiveEvents.map((e) => ({ type: e.type, at: e.at }));
      if (c.rawClockEvent) {
        const i = dayData.effectiveEvents.findIndex((e) => e.origin === "RAW" && e.at === c.rawClockEvent!.timestamp.toISOString());
        if (i >= 0) events[i] = { type: c.requestedType, at: c.requestedTimestamp.toISOString() };
      } else events = [...events, { type: c.requestedType, at: c.requestedTimestamp.toISOString() }];
      const before = dayData.effectiveSummary;
      const after = summarize(events, nowIso);
      return {
        ...base,
        effect: {
          beforeWork: before.workMin,
          afterWork: after.workMin,
          beforeIncomplete: before.incomplete,
          afterIncomplete: after.incomplete,
          dayStamps: dayData.raw.map((r) => ({ type: r.type, at: r.at })),
        },
      };
    }),
  );

  let team: TimeBoardData["team"] = [];
  if (canViewAll) {
    const all = await loadTimeDays(db, { fromDay: today, toDay: today, now });
    team = users
      .map((u) => ({ name: u.name, day: all.get(u.id)?.get(todayIso) ?? null }))
      .filter((x): x is { name: string; day: DayData } => Boolean(x.day))
      .map((x) => ({ name: x.name, summary: x.day.effectiveSummary, stamps: x.day.raw.map((r) => ({ type: r.type, at: r.at })), corrected: x.day.corrected }));
  }

  const data: TimeBoardData = {
    me: { name: me.name, roleLabel: me.roleLabel },
    canClock,
    canReview,
    canViewAll,
    todayIso,
    nowIso: now.toISOString(),
    selectedDay: toIsoDay(day),
    today: mine.get(todayIso) ?? emptyDay(todayIso),
    selected: mine.get(toIsoDay(day)) ?? emptyDay(toIsoDay(day)),
    week: weekDays.map((d) => mine.get(d) ?? emptyDay(d)),
    prevWeek: toIsoDay(addDays(monday, -7)),
    nextWeek: addDays(monday, 7) <= today ? toIsoDay(addDays(monday, 7)) : null,
    myCorrections: myCorrections.map(corr),
    pending: pendingOut,
    decided: decided.map(corr),
    team,
  };
  const tab = sp.tab === "korrekturen" || sp.tab === "pruefung" || sp.tab === "team" ? sp.tab : "stempeln";
  return (
    <>
      <div className="mx-auto mb-4 w-full max-w-3xl">
        <FirstVisitHint id="time-welcome" title="Stempeln in einem Tipp">
          Es erscheint immer nur der passende Knopf (Kommen, Pause, Gehen). Stimmt ein Stempel nicht, beantragen Sie eine Korrektur – eine zweite Person
          gibt sie frei. Ihr Originalstempel bleibt dabei immer erhalten.
        </FirstVisitHint>
      </div>
      <TimeBoard data={data} initialTab={tab} />
    </>
  );
}
