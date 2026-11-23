import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LoadingBlock, PageHeader } from "@/components/ui";
import { DispositionBoard, type DispositionData } from "@/components/disposition/disposition-board";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/demo-role";
import { hasPermission, PROFESSION_LABELS } from "@/lib/permissions";
import { toIsoDay } from "@/lib/plan/params";
import { slotLabel } from "@/lib/plan/slot-label";
import { getWeekVersions } from "@/lib/plan/versions";
import { audienceUserWhere } from "@/lib/staff";
import { addDays, formatTime, mondayOf } from "@/lib/time";

export default function DispositionPage(props: PageProps<"/disposition">) {
  return (
    <>
      <PageHeader
        title="Anträge & Dienstanweisungen"
        description="Offene Anträge entscheiden und Dienstanweisungen verteilen. Vertrauliche Abwesenheitsgründe sind hier bewusst nicht sichtbar."
      />
      <Suspense fallback={<LoadingBlock rows={3} />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/disposition">["searchParams"] }) {
  const [me, sp] = await Promise.all([getCurrentUser(), searchParams]);
  if (!me) redirect("/login?next=/disposition");
  const canDecide = hasPermission(me.permissions, "REQUEST_DECIDE");
  const canDirect = hasPermission(me.permissions, "DIRECTIVE_MANAGE");
  if (!canDecide && !canDirect) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Für diese Seite fehlen der angemeldeten Person die Rechte „Anträge entscheiden“ bzw. „Dienstanweisungen verwalten“.
      </div>
    );
  }

  // Datenschutz: reasonSensitive wird NICHT selektiert (zusätzlich global per omit ausgeblendet)
  const reqSelect = {
    id: true,
    type: true,
    status: true,
    userId: true,
    dateFrom: true,
    dateTo: true,
    note: true,
    requestedStatus: true,
    demandSlotId: true,
    createdAt: true,
    decidedAt: true,
    user: { select: { name: true, professionGroup: true } },
    swapWithUser: { select: { name: true } },
    decidedBy: { select: { name: true } },
    notes: { where: { kind: "ANTRAG_ENTSCHEIDUNG" as const }, select: { body: true } },
  };
  const [pending, decided, directives, locations] = await Promise.all([
    canDecide ? db.staffRequest.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, select: reqSelect }) : Promise.resolve([]),
    canDecide ? db.staffRequest.findMany({ where: { status: { not: "PENDING" } }, orderBy: { decidedAt: "desc" }, take: 10, select: reqSelect }) : Promise.resolve([]),
    db.directive.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        body: true,
        priority: true,
        requiresReceipt: true,
        createdAt: true,
        targetProfessionGroup: true,
        targetRole: true,
        targetLocationId: true,
        targetLocation: { select: { name: true } },
        createdBy: { select: { name: true } },
        receipts: { select: { userId: true, readAt: true } },
      },
    }),
    db.location.findMany({ where: { isActive: true }, orderBy: { name: "desc" }, select: { id: true, name: true } }),
  ]);

  // Betroffene Dienste im aktuellen Stand (Entwurf, sonst Veröffentlichung) – hilft bei der Entscheidung
  async function affected(r: (typeof pending)[number]) {
    if (r.type === "SWAP" || r.type === "WISH") return [];
    const ids: string[] = [];
    for (let m = mondayOf(r.dateFrom); m <= r.dateTo; m = addDays(m, 7)) {
      const { draft, published } = await getWeekVersions(db, m);
      const v = draft ?? published;
      if (v) ids.push(v.id);
    }
    if (!ids.length) return [];
    const rows = await db.assignment.findMany({
      where: { userId: r.userId, planVersionId: { in: ids }, demandSlot: { roomSchedule: { date: { gte: r.dateFrom, lte: r.dateTo } } } },
      select: { demandSlot: { select: { shiftStart: true, shiftEnd: true, roomSchedule: { select: { date: true, operatingRoom: { select: { name: true } } } } } } },
    });
    return rows.map(
      (a) =>
        `${toIsoDay(a.demandSlot.roomSchedule.date)} · ${a.demandSlot.roomSchedule.operatingRoom.name} · ${formatTime(a.demandSlot.shiftStart)}–${formatTime(a.demandSlot.shiftEnd)}`,
    );
  }

  const mapReq = async (r: (typeof pending)[number]) => ({
    id: r.id,
    type: r.type,
    status: r.status,
    own: r.userId === me.id,
    user: r.user.name,
    group: PROFESSION_LABELS[r.user.professionGroup],
    dateFrom: toIsoDay(r.dateFrom),
    dateTo: toIsoDay(r.dateTo),
    note: r.note,
    requestedStatus: r.requestedStatus,
    slot: r.demandSlotId ? await db.$transaction((tx) => slotLabel(tx, r.demandSlotId!)) : null,
    swapWith: r.swapWithUser?.name ?? null,
    createdAt: r.createdAt.toISOString(),
    decidedAt: r.decidedAt?.toISOString() ?? null,
    decidedBy: r.decidedBy?.name ?? null,
    decisionComment: r.notes[0]?.body ?? null,
    affected: r.status === "PENDING" ? await affected(r) : [],
  });

  const directiveRows = await Promise.all(
    directives.map(async (d) => {
      const audience = await db.user.findMany({ where: audienceUserWhere(d), orderBy: { name: "asc" }, select: { id: true, name: true } });
      const readMap = new Map(d.receipts.map((r) => [r.userId, r.readAt.toISOString()]));
      const target = d.targetProfessionGroup
        ? PROFESSION_LABELS[d.targetProfessionGroup]
        : d.targetLocation
          ? d.targetLocation.name
          : "Alle";
      return {
        id: d.id,
        title: d.title,
        body: d.body,
        priority: d.priority,
        requiresReceipt: d.requiresReceipt,
        createdAt: d.createdAt.toISOString(),
        author: d.createdBy.name,
        target,
        readers: audience.filter((u) => readMap.has(u.id)).map((u) => ({ name: u.name, readAt: readMap.get(u.id)! })),
        open: audience.filter((u) => !readMap.has(u.id)).map((u) => u.name),
      };
    }),
  );

  const data: DispositionData = {
    canDecide,
    canDirect,
    pending: await Promise.all(pending.map(mapReq)),
    decided: await Promise.all(decided.map(mapReq)),
    directives: directiveRows,
    locations,
  };
  const tab = sp.tab === "anweisungen" || !canDecide ? "anweisungen" : "antraege";
  return <DispositionBoard data={data} initialTab={tab} />;
}
