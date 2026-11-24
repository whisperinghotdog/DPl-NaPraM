import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/demo-role";
import { hasPermission } from "@/lib/permissions";
import { canAccess } from "@/lib/access";
import { ArrowRight, CalendarCheck, CheckCircle2, CircleHelp, Clock, Inbox, MailOpen, Send, type LucideIcon } from "lucide-react";
import { Badge, Card, EmptyHint, LoadingBlock, PageHeader, Stat } from "@/components/ui";
import { FirstVisitHint } from "@/components/first-visit-hint";
import { db } from "@/lib/db";
import { toIsoDay } from "@/lib/plan/params";
import { getOverview } from "@/lib/queries";
import { directivesForUserWhere } from "@/lib/staff";
import { currentWorkWeek, formatDateTime, formatDay, formatTime } from "@/lib/time";

type Task = { key: string; icon: LucideIcon; tone: "danger" | "warn" | "brand" | "open"; title: string; detail: string; href: string; cta: string };

const TASK_TONE: Record<Task["tone"], string> = {
  danger: "bg-red-50 text-red-700 ring-red-200",
  warn: "bg-amber-50 text-amber-700 ring-amber-200",
  brand: "bg-brand-50 text-brand-700 ring-brand-100",
  open: "bg-violet-50 text-violet-700 ring-violet-200",
};

export default function OverviewPage() {
  return (
    <>
      <PageHeader title="Übersicht" description="Ihr Startpunkt: offene Aufgaben zuerst, darunter der Stand der laufenden Woche." />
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
  const link = (href: string) => (canAccess(me.permissions, href) ? href : null);
  const week = currentWorkWeek(new Date());
  const can = (p: Parameters<typeof hasPermission>[1]) => hasPermission(me.permissions, p);
  const [o, unreadMine, requestsToDecide, correctionsToReview] = await Promise.all([
    getOverview(week),
    db.directive.count({
      where: {
        requiresReceipt: true,
        ...directivesForUserWhere({ professionGroup: me.professionGroup, role: me.role, primaryLocationId: me.primaryLocationId }),
        receipts: { none: { userId: me.id } },
      },
    }),
    can("REQUEST_DECIDE") ? db.staffRequest.count({ where: { status: "PENDING", userId: { not: me.id } } }) : Promise.resolve(0),
    can("TIME_CORRECTION_REVIEW") ? db.timeCorrectionRequest.count({ where: { status: "PENDING", requestedById: { not: me.id } } }) : Promise.resolve(0),
  ]);
  const open = o.openSlots.length;
  const weekIso = toIsoDay(week[0]);

  // „Als Nächstes zu tun“ – nur, was diese Person auch erledigen darf; Reihenfolge = fachliche Dringlichkeit
  const tasks: Task[] = [];
  if (open > 0 && can("PLAN_EDIT"))
    tasks.push({
      key: "gaps",
      icon: CalendarCheck,
      tone: "danger",
      title: `${open} offene Lücke${open === 1 ? "" : "n"} besetzen`,
      detail: "Dienste ohne zugewiesene Person in dieser Woche",
      href: `/dienstplan?date=${weekIso}&gaps=1`,
      cta: "Lücken zeigen",
    });
  if (requestsToDecide > 0)
    tasks.push({
      key: "requests",
      icon: Inbox,
      tone: "warn",
      title: `${requestsToDecide} ${requestsToDecide === 1 ? "Antrag" : "Anträge"} entscheiden`,
      detail: "Wünsche, Urlaub, Verfügbarkeit oder Tausch warten auf Ihre Antwort",
      href: "/disposition",
      cta: "Anträge öffnen",
    });
  if (correctionsToReview > 0)
    tasks.push({
      key: "corrections",
      icon: Clock,
      tone: "warn",
      title: `${correctionsToReview} Zeitkorrektur${correctionsToReview === 1 ? "" : "en"} prüfen`,
      detail: "Vier-Augen-Prüfung: Sie entscheiden über Korrekturen anderer",
      href: "/zeiterfassung?tab=pruefung",
      cta: "Prüfen",
    });
  if (o.versions.draft && o.draftChanges > 0 && can("PLAN_PUBLISH"))
    tasks.push({
      key: "publish",
      icon: Send,
      tone: "brand",
      title: `Plan veröffentlichen (${o.draftChanges} Änderung${o.draftChanges === 1 ? "" : "en"})`,
      detail: "Mitarbeitende sehen Änderungen erst nach dem Veröffentlichen",
      href: `/dienstplan?date=${weekIso}`,
      cta: "Zum Veröffentlichen",
    });
  if (unreadMine > 0)
    tasks.push({
      key: "directives",
      icon: MailOpen,
      tone: "danger",
      title: `${unreadMine} Dienstanweisung${unreadMine === 1 ? "" : "en"} lesen & bestätigen`,
      detail: "An Sie gerichtet, Lesebestätigung offen",
      href: "/mein-bereich?tab=anweisungen",
      cta: "Lesen",
    });
  if (o.unresolvedRules > 0)
    tasks.push({
      key: "rules",
      icon: CircleHelp,
      tone: "open",
      title: `${o.unresolvedRules} Regel${o.unresolvedRules === 1 ? "" : "n"} fachlich klären`,
      detail: "Ohne festgelegten Grenzwert wird nicht geprüft – Entscheidung der Leitung nötig",
      href: "/systemgrenzen",
      cta: "Ansehen",
    });
  const coverage = o.slotsTotal ? Math.round(((o.slotsTotal - open) / o.slotsTotal) * 100) : 0;

  const byDay = new Map<string, typeof o.openSlots>();
  for (const s of o.openSlots) {
    const k = s.roomSchedule.date.toISOString();
    byDay.set(k, [...(byDay.get(k) ?? []), s]);
  }

  return (
    <div className="space-y-6">
      <FirstVisitHint id="overview-welcome" title={`Willkommen, ${me.name.split(" ")[0]}!`}>
        Links finden Sie alle Bereiche, gruppiert nach Aufgaben. Unten steht, was als Nächstes zu tun ist – ein Klick führt direkt hin. Auf jeder Seite
        erklärt <strong>Hilfe</strong> oben rechts (oder die Taste <kbd className="rounded border border-brand-200 bg-white px-1">?</kbd>), wie es funktioniert.
      </FirstVisitHint>

      <section className="rounded-lg border border-slate-200 bg-white" aria-labelledby="todo-title" data-testid="todo">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h2 id="todo-title" className="text-sm font-semibold text-slate-800">
            Als Nächstes zu tun
          </h2>
          <span className="text-xs text-slate-500">
            Woche {formatDay(week[0], { day: "2-digit", month: "2-digit" })} – {formatDay(week[4], { day: "2-digit", month: "2-digit", year: "numeric" })}
          </span>
        </div>
        {tasks.length === 0 ? (
          <div className="flex items-center gap-3 px-4 py-5 text-sm text-emerald-800">
            <CheckCircle2 className="size-5 text-emerald-600" aria-hidden /> Alles erledigt – aktuell gibt es nichts zu tun.
          </div>
        ) : (
          <ol className="divide-y divide-slate-100">
            {tasks.map((t, i) => (
              <li key={t.key}>
                <Link href={t.href} className="group flex items-center gap-4 px-4 py-3 hover:bg-slate-50">
                  <span className="w-4 text-right text-xs font-semibold text-slate-400 tabular">{i + 1}</span>
                  <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${TASK_TONE[t.tone]}`}>
                    <t.icon className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-slate-900">{t.title}</span>
                    <span className="block truncate text-xs text-slate-500">{t.detail}</span>
                  </span>
                  <span className="hidden shrink-0 items-center gap-1 text-sm font-medium text-brand-700 group-hover:underline sm:inline-flex">
                    {t.cta} <ArrowRight className="size-3.5" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </section>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5" data-testid="kpi-row">
        <Stat label="Standorte / OP-Säle" value={`${o.locations} / ${o.rooms}`} hint="aktiv" href={link("/stammdaten")} linkLabel="Stammdaten" />
        <Stat
          label="Offene Lücken"
          value={open}
          tone={open > 0 ? "danger" : "success"}
          hint={`${o.slotsTotal} Bedarfe · ${coverage} % besetzt (Entwurf)`}
          href={link("/dienstplan")}
          linkLabel="Dienstplan"
        />
        <Stat label="Offene Anträge" value={o.pendingRequests} tone={o.pendingRequests ? "warn" : "success"} hint="Wünsche, Urlaub, Tausch" href={link("/disposition")} linkLabel="Anträge" />
        <Stat
          label="Offene Zeitkorrekturen"
          value={o.pendingCorrections}
          tone={o.pendingCorrections ? "warn" : "success"}
          hint="Vier-Augen-Prüfung"
          href={hasPermission(me.permissions, "TIME_CORRECTION_REVIEW") ? "/zeiterfassung?tab=pruefung" : link("/zeiterfassung")}
          linkLabel="Prüfen"
        />
        <Stat
          label="Ungeklärte Regeln"
          value={o.unresolvedRules}
          tone={o.unresolvedRules > 0 ? "open" : "success"}
          hint="ohne festgelegten Grenzwert"
          href={link("/systemgrenzen")}
          linkLabel="Systemgrenzen"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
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
                        <li key={s.id}>
                          <Link
                            href={`/dienstplan?view=tag&date=${toIsoDay(day)}`}
                            className="block rounded-md border border-red-200 bg-red-50/60 px-2.5 py-2 text-xs transition hover:border-red-300 hover:bg-red-50"
                            title="In der Tagesansicht öffnen"
                          >
                            <div className="font-medium text-red-800">
                              {s.roomSchedule.operatingRoom.name} · {s.label}
                            </div>
                            <div className="tabular text-red-700/80">
                              {formatTime(s.shiftStart)}–{formatTime(s.shiftEnd)} · benötigt: {s.requiredQualification?.name ?? "keine Vorgabe"}
                            </div>
                          </Link>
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
