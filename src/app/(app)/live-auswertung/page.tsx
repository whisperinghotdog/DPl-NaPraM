import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { AlertTriangle, Building2, DoorOpen, Download, FileText, Inbox, Info } from "lucide-react";
import { Forbidden, Guarded } from "@/components/access-guard";
import { LiveRefresh } from "@/components/live/live-refresh";
import { Badge, LoadingBlock, PageHeader } from "@/components/ui";
import { getCurrentUser } from "@/lib/demo-role";
import { loadLiveOverview, type LiveStatus } from "@/lib/live";
import { hasPermission, type Permission } from "@/lib/permissions";
import { formatIsoDay } from "@/lib/plan/params";
import { buildReport, type ReportPeriod, type ReportRow } from "@/lib/reports";
import { fmtMinutes } from "@/lib/time-calc";

export default function LiveAuswertungPage(props: PageProps<"/live-auswertung">) {
  return (
    <Suspense fallback={<LoadingBlock rows={4} />}>
      <Guarded path="/live-auswertung">
        <PageHeader
          title="Live & Auswertung"
          description="Live-Übersicht der Standorte (heute) und Auswertungen mit nachvollziehbarer Datenherkunft – ohne erfundene Grenzwerte."
        />
        <Content searchParams={props.searchParams} />
      </Guarded>
    </Suspense>
  );
}

const TABS: { key: "live" | "auswertung"; label: string; need: Permission }[] = [
  { key: "live", label: "Live-Übersicht Standorte", need: "LIVE_VIEW" },
  { key: "auswertung", label: "Auswertungen", need: "REPORT_VIEW" },
];

async function Content({ searchParams }: { searchParams: PageProps<"/live-auswertung">["searchParams"] }) {
  const [me, sp] = await Promise.all([getCurrentUser(), searchParams]);
  if (!me) return null;
  const visible = TABS.filter((t) => hasPermission(me.permissions, t.need));
  const requested = TABS.find((t) => t.key === sp.tab) ?? visible[0] ?? TABS[0];
  const allowed = hasPermission(me.permissions, requested.need);
  const period: ReportPeriod = sp.period === "monat" ? "monat" : "woche";
  const locationId = typeof sp.location === "string" && sp.location ? sp.location : null;

  return (
    <div className="space-y-5">
      <nav className="flex gap-1 border-b border-slate-200" aria-label="Live & Auswertung">
        {visible.map((t) => (
          <Link
            key={t.key}
            href={`/live-auswertung?tab=${t.key}`}
            aria-current={t.key === requested.key ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${t.key === requested.key ? "border-brand-600 font-medium text-brand-700" : "border-transparent text-slate-600 hover:text-slate-900"}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {!allowed ? (
        <Forbidden area={requested.label} anyOf={[requested.need]} who={`${me.name} (${me.roleLabel})`} />
      ) : requested.key === "live" ? (
        <LiveTab />
      ) : (
        <ReportTab period={period} locationId={locationId} />
      )}
    </div>
  );
}

// ───────────────────────── Tab 1: Live ─────────────────────────

const STATUS_TONE: Record<LiveStatus["state"], string> = {
  IN: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  BREAK: "bg-amber-50 text-amber-800 ring-amber-200",
  OFF: "bg-slate-100 text-slate-600 ring-slate-200",
  DONE: "bg-sky-50 text-sky-800 ring-sky-200",
};

async function LiveTab() {
  await connection();
  const o = await loadLiveOverview(new Date());
  return (
    <div className="space-y-5" data-testid="live-tab">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-slate-600">
          Heute, <span className="font-medium text-slate-800">{formatIsoDay(o.todayIso, { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" })}</span> ·
          Geplante Besetzung aus{" "}
          {o.versionLabel ? <Badge tone="success">veröffentlicht {o.versionLabel}</Badge> : <Badge tone="warn">keine veröffentlichte Version</Badge>}
        </div>
        <LiveRefresh at={o.nowIso} />
      </div>
      {!o.versionLabel ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Für diese Woche ist keine Version veröffentlicht – eine geplante Besetzung wird nicht angezeigt (Entwürfe zählen nicht).
        </p>
      ) : null}

      {o.locations.map((l) => (
        <section key={l.id} className="rounded-lg border border-slate-200 bg-white" data-testid="live-location">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <Building2 className="size-4 text-brand-600" aria-hidden /> {l.name}
            </h2>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className={`rounded-full px-2 py-1 font-medium ${l.openGaps ? "bg-red-600 text-white" : "bg-emerald-50 text-emerald-700"}`}>
                {l.openGaps} offene Lücke{l.openGaps === 1 ? "" : "n"} heute
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-amber-800">
                <Inbox className="size-3.5" aria-hidden /> {l.openRequests === 1 ? "1 offener Antrag" : `${l.openRequests} offene Anträge`}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-slate-700">
                <FileText className="size-3.5" aria-hidden /> {l.unreadDirectives} ungelesene Dienstanweisung{l.unreadDirectives === 1 ? "" : "en"}
              </span>
            </div>
          </div>
          <div className="grid gap-3 p-4 lg:grid-cols-2 xl:grid-cols-3">
            {l.rooms.map((r) => (
              <div key={r.roomId} className="rounded-md border border-slate-200" data-testid="live-room">
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-2 text-sm">
                  <span className="flex items-center gap-1.5 font-medium text-slate-800">
                    <DoorOpen className="size-4 text-slate-400" aria-hidden /> {r.roomName}
                  </span>
                  <span className="tabular text-xs text-slate-600">{r.op ? `OP ${r.op}` : "kein Saalprogramm"}</span>
                </div>
                {r.slots.length === 0 ? <p className="px-3 py-3 text-xs text-slate-500">Heute kein veröffentlichtes Saalprogramm.</p> : null}
                <ul className="divide-y divide-slate-100">
                  {r.slots.map((s) =>
                    s.person ? (
                      <li key={s.slotId} className="px-3 py-2 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-800">{s.person.name}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_TONE[s.person.status.state]} ${s.person.status.state === "OFF" && s.started ? "!bg-amber-50 !text-amber-800 !ring-amber-300" : ""}`}
                            data-testid="live-status"
                          >
                            {s.person.status.text}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {s.demand} · Dienst {s.shift}
                          {s.person.status.state === "OFF" && s.started ? " · Dienstbeginn laut Plan erreicht" : ""}
                          {s.person.status.corrected ? " · genehmigte Korrektur vorhanden (Live-Status zeigt Rohstempel)" : ""}
                        </div>
                      </li>
                    ) : (
                      <li key={s.slotId} className="flex items-center justify-between gap-2 bg-red-50 px-3 py-2 text-sm text-red-800" data-testid="live-gap">
                        <span className="flex items-center gap-1.5 font-medium">
                          <AlertTriangle className="size-4" aria-hidden /> Offene Lücke
                        </span>
                        <span className="text-xs">
                          {s.demand} · {s.shift}
                        </span>
                      </li>
                    ),
                  )}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ))}

      {o.unplannedPresent.length ? (
        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-800">Heute gestempelt ohne geplanten Dienst</h2>
          <ul className="mt-2 flex flex-wrap gap-2 text-sm">
            {o.unplannedPresent.map((p) => (
              <li key={p.name} className="rounded-md border border-slate-200 px-2 py-1">
                {p.name} · <span className="text-slate-600">{p.status.text}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <p className="flex items-start gap-1.5 text-xs text-slate-500">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        Herkunft: geplante Besetzung = aktuell veröffentlichte Version (Entwürfe nicht berücksichtigt); Anwesenheit = heutige Rohstempel (RawClockEvent), unverändert und
        ohne Schätzung. Zähler je Standort nach Stammstandort der Personen.
      </p>
    </div>
  );
}

// ───────────────────────── Tab 2: Auswertung ─────────────────────────

function Num({ min, note, testId }: { min: number; note: string; testId?: string }) {
  return (
    <div>
      <div className="tabular font-medium text-slate-900" data-testid={testId}>
        {fmtMinutes(min)}
      </div>
      <div className="mt-0.5 text-[11px] leading-tight text-slate-500">{note}</div>
    </div>
  );
}

function Row({ r, total }: { r: ReportRow; total?: boolean }) {
  const cls = total ? "bg-slate-50 font-semibold" : "";
  return (
    <>
      <tr className={`border-t border-slate-200 align-top ${cls}`} data-testid={total ? "report-total" : "report-row"}>
        <td className="px-3 py-2">
          <div className="text-slate-800">{r.name}</div>
          {!total ? (
            <div className="text-xs font-normal text-slate-500">
              {r.role} · {r.location}
            </div>
          ) : null}
        </td>
        <td className="px-3 py-2">
          <Num min={r.plannedMin} note={r.plannedShifts ? `${r.plannedShifts} Dienste · ${r.plannedVersions.join(", ")}` : "keine Dienste"} />
        </td>
        <td className="px-3 py-2">
          <Num min={r.rawMin} note={`${r.rawStamps} Rohstempel`} />
        </td>
        <td className="px-3 py-2">
          <Num min={r.effectiveMin} note={`+ ${r.appliedCorrections} genehmigte Korr.`} />
        </td>
        <td className={`px-3 py-2 tabular ${r.pendingCorrections ? "text-amber-700" : "text-slate-600"}`}>{r.pendingCorrections}</td>
        <td className={`px-3 py-2 tabular ${r.incompleteDays ? "text-amber-700" : "text-slate-600"}`}>{r.incompleteDays}</td>
        <td className="px-3 py-2 text-xs font-normal text-slate-600">{r.assessment}</td>
      </tr>
      <tr className={cls}>
        <td colSpan={7} className="px-3 pb-2 text-[11px] font-normal text-slate-500" data-testid="lineage">
          <span className="font-medium text-slate-600">Herkunft Ist:</span> {r.lineage.summary}
          <br />
          <span className="font-medium text-slate-600">Herkunft Plan:</span> {r.lineage.planned}
        </td>
      </tr>
    </>
  );
}

async function ReportTab({ period, locationId }: { period: ReportPeriod; locationId: string | null }) {
  await connection();
  const r = await buildReport({ period, locationId, now: new Date() });
  const exportHref = `/api/reports/export?period=${period}${r.location ? `&location=${r.location.id}` : ""}`;
  const d = (iso: string) => formatIsoDay(iso, { day: "2-digit", month: "2-digit", year: "numeric" });
  return (
    <div className="space-y-5" data-testid="report-tab">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form method="get" className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="tab" value="auswertung" />
          <label className="text-xs text-slate-600">
            Zeitraum
            <select name="period" defaultValue={period} className="mt-1 block rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
              <option value="woche">Aktuelle Woche</option>
              <option value="monat">Aktueller Monat</option>
            </select>
          </label>
          <label className="text-xs text-slate-600">
            Standort
            <select name="location" defaultValue={r.location?.id ?? ""} className="mt-1 block rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
              <option value="">Alle Standorte</option>
              {r.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
          <button className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">Anwenden</button>
        </form>
        <a href={exportHref} download className="inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">
          <Download className="size-4" aria-hidden /> CSV exportieren
        </a>
      </div>

      <p className="text-sm text-slate-600">
        {r.periodLabel}: {d(r.fromIso)} – {d(r.toIso)} · {r.location ? r.location.name : "alle Standorte"} · Stand: {r.standText}
        {r.countedUntilIso && r.countedUntilIso < r.toIso ? ` · Ist-Zeiten bis ${d(r.countedUntilIso)} (Zukunft nicht eingerechnet)` : ""}
      </p>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Geplante Stunden", value: fmtMinutes(r.total.plannedMin), note: r.total.lineage.planned },
          { label: "Gestempelte Roh-Stunden", value: fmtMinutes(r.total.rawMin), note: r.total.lineage.raw },
          { label: "Effektive Stunden", value: fmtMinutes(r.total.effectiveMin), note: r.total.lineage.summary },
          {
            label: "Besetzungsquote",
            value: r.coverage.rate == null ? "–" : `${String(r.coverage.rate).replace(".", ",")} %`,
            note: `${r.coverage.assigned} von ${r.coverage.total} besetzt · ${r.coverage.open} offene Lücken · ${r.coverage.lineage}`,
          },
        ].map((k) => (
          <div key={k.label} className="rounded-lg border border-slate-200 bg-white p-4" data-testid="report-kpi">
            <div className="text-sm text-slate-500">{k.label}</div>
            <div className="tabular mt-1 text-2xl font-semibold text-slate-900">{k.value}</div>
            <div className="mt-2 text-[11px] leading-snug text-slate-500">{k.note}</div>
          </div>
        ))}
      </div>

      <section className="rounded-lg border border-amber-200 bg-amber-50/60 p-4" data-testid="thresholds">
        <h2 className="text-sm font-semibold text-amber-900">Bewertungsgrundlagen</h2>
        <ul className="mt-2 grid gap-1 text-sm md:grid-cols-2">
          {r.thresholds.map((t) => (
            <li key={t.key} className="flex flex-wrap gap-x-2">
              <span className="font-medium text-slate-800">{t.label}:</span>
              <span className={t.resolved ? "text-slate-700" : "text-amber-800"}>{t.status}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-amber-900/80">Es wird nichts gekappt, gerundet oder pauschal abgezogen. Vertragliche Wochenstunden liegen im HR-Tresor und fließen nicht ein.</p>
      </section>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[900px] text-sm">
          <thead>
            <tr className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <th className="px-3 py-2">Person</th>
              <th className="px-3 py-2">Geplant (veröff.)</th>
              <th className="px-3 py-2">Roh (Stempel)</th>
              <th className="px-3 py-2">Effektiv</th>
              <th className="px-3 py-2">Offene Korr.</th>
              <th className="px-3 py-2">Unvollst. Tage</th>
              <th className="px-3 py-2">Bewertung</th>
            </tr>
          </thead>
          <tbody>
            {r.rows.map((row) => (
              <Row key={row.userId} r={row} />
            ))}
            <Row r={r.total} total />
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">
        Standortfilter: Personen nach Stammstandort, Besetzungsquote nach Saal-Standort. Offene Korrekturanträge und offene Intervalle unvollständiger Tage sind ausgewiesen,
        aber nicht eingerechnet.
      </p>
    </div>
  );
}
