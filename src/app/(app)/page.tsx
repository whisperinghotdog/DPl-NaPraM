import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/demo-role";
import { hasPermission } from "@/lib/permissions";
import { ArrowRight } from "lucide-react";
import { Badge, Card, EmptyHint, LoadingBlock, PageHeader, Stat } from "@/components/ui";
import { getOverview } from "@/lib/queries";
import { currentWorkWeek, formatDateTime, formatDay, formatTime } from "@/lib/time";

export default function OverviewPage() {
  return (
    <>
      <PageHeader title="Übersicht" description="Status der laufenden Woche – direkt aus der Datenbank." />
      <Suspense fallback={<LoadingBlock rows={4} />}>
        <OverviewContent />
      </Suspense>
    </>
  );
}

async function OverviewContent() {
  await connection();
  const me = await getCurrentUser();
  if (!me) redirect("/login");
  // Ohne Planungsrecht keine Wochenübersicht (enthält Entwurfsstand) → persönlicher Bereich
  if (!hasPermission(me.permissions, "PLAN_VIEW")) redirect("/mein-bereich");
  const week = currentWorkWeek(new Date());
  const o = await getOverview(week);
  const open = o.openSlots.length;
  const coverage = o.slotsTotal ? Math.round(((o.slotsTotal - open) / o.slotsTotal) * 100) : 0;

  const byDay = new Map<string, typeof o.openSlots>();
  for (const s of o.openSlots) {
    const k = s.roomSchedule.date.toISOString();
    byDay.set(k, [...(byDay.get(k) ?? []), s]);
  }

  return (
    <div className="space-y-6">
      <p className="text-sm text-slate-500">
        Woche {formatDay(week[0], { day: "2-digit", month: "2-digit" })} – {formatDay(week[4], { day: "2-digit", month: "2-digit", year: "numeric" })}
      </p>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Standorte" value={o.locations} />
        <Stat label="OP-Säle" value={o.rooms} />
        <Stat
          label="Offene Lücken"
          value={open}
          tone={open > 0 ? "danger" : "success"}
          hint={`${o.slotsTotal} Bedarfe · ${coverage} % besetzt (Entwurf)`}
        />
        <Stat
          label="Ungeklärte Regeln"
          value={o.unresolvedRules}
          tone={o.unresolvedRules > 0 ? "open" : "success"}
          hint="ohne festgelegten Grenzwert"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Planstand">
          <dl className="space-y-3 text-sm">
            <div className="flex items-start justify-between gap-3">
              <dt className="text-slate-500">Veröffentlicht</dt>
              <dd className="text-right">
                {o.versions.published ? (
                  <>
                    <Badge tone="success">{o.versions.published.label}</Badge>
                    <div className="mt-1 text-xs text-slate-500">
                      {o.versions.published.publishedAt ? formatDateTime(o.versions.published.publishedAt) : "–"} ·{" "}
                      {o.versions.published.publishedBy?.name ?? "–"}
                    </div>
                  </>
                ) : (
                  <span className="text-slate-400">noch keine</span>
                )}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt className="text-slate-500">Entwurf</dt>
              <dd className="text-right">
                {o.versions.draft ? (
                  <>
                    <Badge tone="warn">Entwurf</Badge>
                    <div className="mt-1 text-xs text-slate-500">
                      {o.versions.draft.basedOn?.label ? `basiert auf ${o.versions.draft.basedOn.label} · ` : ""}
                      {o.draftChanges} Änderung{o.draftChanges === 1 ? "" : "en"}
                    </div>
                  </>
                ) : (
                  <span className="text-slate-400">kein Entwurf</span>
                )}
              </dd>
            </div>
          </dl>
        </Card>

        <Card title="Offene Vorgänge">
          <ul className="space-y-2.5 text-sm">
            <li className="flex justify-between">
              <span className="text-slate-600">Mitarbeiter-Anträge</span>
              <Badge tone={o.pendingRequests ? "warn" : "neutral"}>{o.pendingRequests} offen</Badge>
            </li>
            <li className="flex justify-between">
              <span className="text-slate-600">Zeitkorrekturen</span>
              <Badge tone={o.pendingCorrections ? "warn" : "neutral"}>{o.pendingCorrections} offen</Badge>
            </li>
          </ul>
        </Card>

        <Card title="Dienstanweisung">
          {o.directive ? (
            <div className="text-sm">
              <div className="font-medium text-slate-800">{o.directive.title}</div>
              <div className="mt-2 flex items-center gap-3">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full bg-brand-500"
                    style={{ width: `${o.directive.audience ? Math.round((o.directive.read / o.directive.audience) * 100) : 0}%` }}
                  />
                </div>
                <span className="tabular text-xs text-slate-600">
                  {o.directive.read}/{o.directive.audience} bestätigt
                </span>
              </div>
            </div>
          ) : (
            <EmptyHint>Keine quittierungspflichtige Anweisung.</EmptyHint>
          )}
        </Card>
      </div>

      <Card
        title="Offene Lücken dieser Woche"
        action={
          <Link href="/dienstplan" className="inline-flex items-center gap-1 text-sm text-brand-600 hover:text-brand-700">
            Zum Dienstplan <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        }
      >
        {open === 0 ? (
          <EmptyHint>Alle Bedarfe sind besetzt.</EmptyHint>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {week.map((day) => {
              const slots = byDay.get(day.toISOString()) ?? [];
              return (
                <div key={day.toISOString()}>
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {formatDay(day, { weekday: "short", day: "2-digit", month: "2-digit" })}
                  </div>
                  {slots.length === 0 ? (
                    <div className="text-xs text-slate-400">keine Lücke</div>
                  ) : (
                    <ul className="space-y-2">
                      {slots.map((s) => (
                        <li key={s.id} className="rounded-md border border-red-200 bg-red-50/60 px-2.5 py-2 text-xs">
                          <div className="font-medium text-red-800">
                            {s.roomSchedule.operatingRoom.name} · {s.label}
                          </div>
                          <div className="tabular text-red-700/80">
                            {formatTime(s.shiftStart)}–{formatTime(s.shiftEnd)} · benötigt: {s.requiredQualification?.name ?? "keine Vorgabe"}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
