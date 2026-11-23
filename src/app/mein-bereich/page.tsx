import { Suspense } from "react";
import { Badge, Card, EmptyHint, LoadingBlock, PageHeader } from "@/components/ui";
import { PlannedFeatures } from "@/components/placeholder";
import { db } from "@/lib/db";
import { getDemoUser } from "@/lib/demo-role";
import { getCurrentPlanVersions } from "@/lib/queries";
import { currentWorkWeek, formatDay, formatTime } from "@/lib/time";

export default function MeinBereichPage() {
  return (
    <>
      <PageHeader title="Mein Bereich" description="Persönliche Sicht für das Smartphone – zeigt die Daten der aktiven Demo-Rolle." />
      <div className="mx-auto max-w-md space-y-4">
        <Suspense fallback={<LoadingBlock rows={2} />}>
          <MyWeek />
        </Suspense>
        <PlannedFeatures
          sprint="einen späteren Sprint"
          items={["Stempeln per Smartphone", "Anträge stellen (Wunsch, Urlaub, Verfügbarkeit, Tausch)", "Dienstanweisungen lesen und quittieren"]}
        />
      </div>
    </>
  );
}

async function MyWeek() {
  const me = await getDemoUser();
  if (!me) return <EmptyHint>Keine Demo-Daten gefunden.</EmptyHint>;
  const week = currentWorkWeek(new Date());
  const { draft, published } = await getCurrentPlanVersions(week[0]);
  const versionId = published?.id ?? draft?.id;

  const [shifts, requests] = await Promise.all([
    versionId
      ? db.assignment.findMany({
          where: { userId: me.id, planVersionId: versionId },
          orderBy: { demandSlot: { shiftStart: "asc" } },
          select: {
            id: true,
            demandSlot: {
              select: { label: true, shiftStart: true, shiftEnd: true, roomSchedule: { select: { date: true, operatingRoom: { select: { name: true } } } } },
            },
          },
        })
      : Promise.resolve([]),
    db.staffRequest.findMany({
      where: { userId: me.id, dateTo: { gte: week[0] } },
      orderBy: { dateFrom: "asc" },
      select: { id: true, type: true, status: true, dateFrom: true, note: true },
    }),
  ]);

  const TYPE: Record<string, string> = { WISH: "Wunsch", VACATION: "Urlaub", AVAILABILITY: "Verfügbarkeit", SWAP: "Tausch" };
  const STATUS: Record<string, { label: string; tone: "warn" | "success" | "danger" }> = {
    PENDING: { label: "offen", tone: "warn" },
    APPROVED: { label: "genehmigt", tone: "success" },
    REJECTED: { label: "abgelehnt", tone: "danger" },
  };

  return (
    <>
      <Card title={`Meine Dienste · ${me.name}`} action={published ? <Badge tone="success">{published.label}</Badge> : <Badge tone="warn">Entwurf</Badge>}>
        {shifts.length === 0 ? (
          <EmptyHint>Diese Woche sind keine Dienste eingeplant.</EmptyHint>
        ) : (
          <ul className="divide-y divide-slate-100">
            {shifts.map((s) => (
              <li key={s.id} className="flex items-center justify-between py-2.5 text-sm">
                <div>
                  <div className="font-medium text-slate-800">
                    {formatDay(s.demandSlot.roomSchedule.date, { weekday: "long", day: "2-digit", month: "2-digit" })}
                  </div>
                  <div className="text-xs text-slate-500">
                    {s.demandSlot.roomSchedule.operatingRoom.name} · {s.demandSlot.label}
                  </div>
                </div>
                <div className="tabular font-medium text-slate-700">
                  {formatTime(s.demandSlot.shiftStart)}–{formatTime(s.demandSlot.shiftEnd)}
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-slate-400">Angezeigt wird die veröffentlichte Version – Entwürfe sind für Mitarbeitende nicht verbindlich.</p>
      </Card>

      <Card title="Meine Anträge">
        {requests.length === 0 ? (
          <EmptyHint>Keine aktuellen Anträge.</EmptyHint>
        ) : (
          <ul className="space-y-2 text-sm">
            {requests.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2">
                <span className="text-slate-700">
                  {TYPE[r.type]} · {formatDay(r.dateFrom, { day: "2-digit", month: "2-digit" })}
                  {r.note ? <span className="text-slate-500"> – {r.note}</span> : null}
                </span>
                <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

