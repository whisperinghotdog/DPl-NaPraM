import { Suspense } from "react";
import { Badge, Card, EmptyHint, LoadingBlock, PageHeader } from "@/components/ui";
import { PlannedFeatures } from "@/components/placeholder";
import { db } from "@/lib/db";
import { getDemoUser } from "@/lib/demo-role";
import { hasPermission } from "@/lib/permissions";
import { addDays, berlinToday, formatDay, formatTime } from "@/lib/time";

const TYPE_LABEL = { CLOCK_IN: "Kommen", BREAK_START: "Pause Beginn", BREAK_END: "Pause Ende", CLOCK_OUT: "Gehen" } as const;

export default function ZeiterfassungPage() {
  return (
    <>
      <PageHeader
        title="Zeiterfassung"
        description="Rohstempel sind unveränderlich. Abweichungen werden ausschließlich über Korrekturanträge mit Vier-Augen-Prüfung geklärt."
      />
      <div className="space-y-4">
        <Suspense fallback={<LoadingBlock rows={2} />}>
          <TodayStamps />
        </Suspense>
        <PlannedFeatures
          sprint="einen späteren Sprint"
          items={[
            "Stempeln (Kommen, Pause, Gehen) mit Plausibilitätsprüfung",
            "Korrekturanträge stellen und durch eine zweite Person prüfen",
            "Soll-/Ist-Abgleich gegen den veröffentlichten Plan",
          ]}
        />
      </div>
    </>
  );
}

async function TodayStamps() {
  const me = await getDemoUser();
  if (!me) return <EmptyHint>Keine Demo-Daten gefunden.</EmptyHint>;
  const canSeeAll = hasPermission(me.permissions, "TIME_VIEW_ALL");
  const today = berlinToday(new Date());

  const [events, corrections] = await Promise.all([
    db.rawClockEvent.findMany({
      where: {
        timestamp: { gte: addDays(today, -1), lt: addDays(today, 2) }, // Puffer, Filter auf Berliner Tag unten
        ...(canSeeAll ? {} : { userId: me.id }),
      },
      orderBy: [{ timestamp: "asc" }],
      select: { id: true, type: true, timestamp: true, source: true, user: { select: { name: true } } },
    }),
    db.timeCorrectionRequest.findMany({
      where: { status: "PENDING", ...(canSeeAll ? {} : { forUserId: me.id }) },
      select: {
        id: true,
        requestedType: true,
        requestedTimestamp: true,
        reason: true,
        forUser: { select: { name: true } },
        requestedBy: { select: { name: true } },
      },
    }),
  ]);
  const todays = events.filter((e) => berlinToday(e.timestamp).getTime() === today.getTime());

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card
        className="lg:col-span-2"
        title={`Rohstempel ${formatDay(today, { weekday: "long", day: "2-digit", month: "2-digit" })}`}
        action={<Badge tone={canSeeAll ? "brand" : "neutral"}>{canSeeAll ? "alle Mitarbeitenden" : "nur eigene"}</Badge>}
      >
        {todays.length === 0 ? (
          <EmptyHint>Heute noch keine Stempel.</EmptyHint>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500">
                <th className="pb-2 font-medium">Zeit</th>
                <th className="pb-2 font-medium">Person</th>
                <th className="pb-2 font-medium">Art</th>
                <th className="pb-2 font-medium">Quelle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {todays.map((e) => (
                <tr key={e.id}>
                  <td className="tabular py-1.5 font-medium text-slate-800">{formatTime(e.timestamp)}</td>
                  <td className="py-1.5 text-slate-700">{e.user.name}</td>
                  <td className="py-1.5 text-slate-600">{TYPE_LABEL[e.type]}</td>
                  <td className="py-1.5 text-xs text-slate-400">{e.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card title="Offene Korrekturanträge">
        {corrections.length === 0 ? (
          <EmptyHint>Keine offenen Anträge.</EmptyHint>
        ) : (
          <ul className="space-y-3 text-sm">
            {corrections.map((c) => (
              <li key={c.id} className="rounded-md border border-amber-200 bg-amber-50/60 p-2.5">
                <div className="font-medium text-slate-800">
                  {c.forUser.name}: {TYPE_LABEL[c.requestedType]} {formatTime(c.requestedTimestamp)}
                </div>
                <div className="mt-0.5 text-xs text-slate-600">{c.reason}</div>
                <div className="mt-1 text-xs text-slate-500">
                  Beantragt von {c.requestedBy.name} · Prüfung nur durch andere Person
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
