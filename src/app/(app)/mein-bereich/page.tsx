import { FirstVisitHint } from "@/components/first-visit-hint";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LoadingBlock } from "@/components/ui";
import { MyArea, type MyAreaData } from "@/components/my-area/my-area";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/demo-role";
import { hasPermission } from "@/lib/permissions";
import { toIsoDay } from "@/lib/plan/params";
import { latestPublishedByWeek } from "@/lib/plan/published";
import { directivesForUserWhere } from "@/lib/staff";
import { todayStatus } from "@/lib/time-tracking";
import { addDays, berlinToday, formatTime, mondayOf } from "@/lib/time";

export default function MeinBereichPage(props: PageProps<"/mein-bereich">) {
  return (
    <Suspense fallback={<LoadingBlock rows={3} />}>
      <Content searchParams={props.searchParams} />
    </Suspense>
  );
}

const WEEKS = 4;

async function Content({ searchParams }: { searchParams: PageProps<"/mein-bereich">["searchParams"] }) {
  const [me, sp] = await Promise.all([getCurrentUser(), searchParams]);
  if (!me) redirect("/login?next=/mein-bereich");
  const today = berlinToday(new Date());
  const monday = mondayOf(today);

  // ── Persönlicher Plan: AUSSCHLIESSLICH veröffentlichte Versionen, nie der Entwurf ──
  const versions = await latestPublishedByWeek(db, monday, WEEKS);
  const versionIds = versions.map((v) => v.id);
  const versionById = new Map(versions.map((v) => [v.id, v]));

  const assignments = versionIds.length
    ? await db.assignment.findMany({
        where: { userId: me.id, planVersionId: { in: versionIds } },
        orderBy: { demandSlot: { shiftStart: "asc" } },
        select: {
          planVersionId: true,
          demandSlot: {
            select: {
              id: true,
              label: true,
              shiftStart: true,
              shiftEnd: true,
              requiredQualification: { select: { name: true } },
              roomSchedule: {
                select: { date: true, opStart: true, opEnd: true, operatingRoom: { select: { name: true, location: { select: { name: true } } } } },
              },
            },
          },
        },
      })
    : [];
  const slotIds = assignments.map((a) => a.demandSlot.id);

  const [notes, weekNotes, requests, partners, directives] = await Promise.all([
    db.planNote.findMany({
      where: {
        demandSlotId: { in: slotIds },
        OR: [{ targetUserId: me.id }, { targetUserId: null }, { authorId: me.id }],
        kind: { in: ["DISPO_HINWEIS", "RUECKFRAGE"] },
      },
      orderBy: { createdAt: "asc" },
      select: { id: true, kind: true, body: true, createdAt: true, demandSlotId: true, author: { select: { name: true } } },
    }),
    db.planNote.findMany({
      where: { demandSlotId: null, staffRequestId: null, targetUserId: me.id, weekStart: { gte: monday } },
      orderBy: { createdAt: "desc" },
      select: { id: true, body: true, createdAt: true, weekStart: true, author: { select: { name: true } } },
    }),
    db.staffRequest.findMany({
      where: { userId: me.id },
      orderBy: { createdAt: "desc" },
      take: 30,
      // Eigener vertraulicher Grund darf der Person selbst angezeigt werden – bewusst explizit angefordert
      select: {
        id: true,
        type: true,
        status: true,
        dateFrom: true,
        dateTo: true,
        note: true,
        reasonSensitive: true,
        requestedStatus: true,
        demandSlotId: true,
        createdAt: true,
        decidedAt: true,
        decidedBy: { select: { name: true } },
        swapWithUser: { select: { name: true } },
        notes: { where: { kind: "ANTRAG_ENTSCHEIDUNG" }, select: { body: true } },
      },
    }),
    db.user.findMany({
      where: { isActive: true, professionGroup: me.professionGroup, id: { not: me.id } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    db.directive.findMany({
      where: directivesForUserWhere({ professionGroup: me.professionGroup, role: me.role, primaryLocationId: me.primaryLocationId }),
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        body: true,
        priority: true,
        requiresReceipt: true,
        createdAt: true,
        createdBy: { select: { name: true } },
        receipts: { where: { userId: me.id }, select: { readAt: true } },
      },
    }),
  ]);

  const slotTexts = new Map(
    assignments.map((a) => [
      a.demandSlot.id,
      `${toIsoDay(a.demandSlot.roomSchedule.date)} · ${a.demandSlot.roomSchedule.operatingRoom.name} · ${formatTime(a.demandSlot.shiftStart)}–${formatTime(a.demandSlot.shiftEnd)}`,
    ]),
  );

  const data: MyAreaData = {
    me: { id: me.id, name: me.name, roleLabel: me.roleLabel, canRequest: hasPermission(me.permissions, "REQUEST_CREATE") },
    todayIso: toIsoDay(today),
    weeks: versions.map((v) => ({
      weekStart: toIsoDay(v.periodStart),
      label: v.label ?? "?",
      publishedAt: v.publishedAt?.toISOString() ?? null,
    })),
    shifts: assignments.map((a) => {
      const s = a.demandSlot;
      const v = versionById.get(a.planVersionId)!;
      return {
        slotId: s.id,
        date: toIsoDay(s.roomSchedule.date),
        weekStart: toIsoDay(mondayOf(s.roomSchedule.date)),
        versionLabel: v.label ?? "?",
        location: s.roomSchedule.operatingRoom.location.name,
        room: s.roomSchedule.operatingRoom.name,
        demand: s.requiredQualification?.name ?? s.label ?? "",
        shift: `${formatTime(s.shiftStart)}–${formatTime(s.shiftEnd)}`,
        op: `${formatTime(s.roomSchedule.opStart)}–${formatTime(s.roomSchedule.opEnd)}`,
        past: s.roomSchedule.date < today,
        notes: notes
          .filter((n) => n.demandSlotId === s.id)
          .map((n) => ({ id: n.id, kind: n.kind, body: n.body, author: n.author.name, createdAt: n.createdAt.toISOString() })),
      };
    }),
    weekNotes: weekNotes.map((n) => ({
      id: n.id,
      body: n.body,
      author: n.author.name,
      createdAt: n.createdAt.toISOString(),
      weekStart: n.weekStart ? toIsoDay(n.weekStart) : null,
    })),
    requests: requests.map((r) => ({
      id: r.id,
      type: r.type,
      status: r.status,
      dateFrom: toIsoDay(r.dateFrom),
      dateTo: toIsoDay(r.dateTo),
      note: r.note,
      reasonSensitive: r.reasonSensitive,
      requestedStatus: r.requestedStatus,
      slot: r.demandSlotId ? (slotTexts.get(r.demandSlotId) ?? null) : null,
      swapWith: r.swapWithUser?.name ?? null,
      createdAt: r.createdAt.toISOString(),
      decidedAt: r.decidedAt?.toISOString() ?? null,
      decidedBy: r.decidedBy?.name ?? null,
      decisionComment: r.notes[0]?.body ?? null,
    })),
    swapOptions: assignments
      .filter((a) => a.demandSlot.roomSchedule.date >= today)
      .map((a) => ({ slotId: a.demandSlot.id, label: slotTexts.get(a.demandSlot.id)! })),
    partners,
    directives: directives.map((d) => ({
      id: d.id,
      title: d.title,
      body: d.body,
      priority: d.priority,
      requiresReceipt: d.requiresReceipt,
      createdAt: d.createdAt.toISOString(),
      author: d.createdBy.name,
      readAt: d.receipts[0]?.readAt.toISOString() ?? null,
    })),
    nextWeekHint: toIsoDay(addDays(monday, 7)),
    clock: null,
  };

  // Schnellzugriff Zeiterfassung: Status heute (effektiv)
  if (hasPermission(me.permissions, "TIME_CLOCK_SELF")) {
    const t = await todayStatus(db, me.id, new Date());
    data.clock = { state: t.effectiveSummary.state, since: t.effectiveSummary.since, events: t.effectiveEvents.map((e) => ({ type: e.type, at: e.at })) };
  }
  const tab = typeof sp.tab === "string" ? sp.tab : "plan";
  return (
    <>
      <div className="mx-auto mb-4 w-full max-w-xl">
        <FirstVisitHint id="myarea-welcome" title="Ihr persönlicher Bereich">
          Hier sehen Sie Ihre verbindlichen Dienste, stellen Anträge (Urlaub, Tausch …) und bestätigen Dienstanweisungen. Stempeln geht über die Kachel
          „Zeiterfassung“ mit einem Tipp.
        </FirstVisitHint>
      </div>
      <MyArea data={data} initialTab={tab === "antraege" || tab === "anweisungen" ? tab : "plan"} />
    </>
  );
}
