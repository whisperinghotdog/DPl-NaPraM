"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Info,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { BADGES_EVENT } from "@/components/sidebar";
import { Modal } from "@/components/plan/modal";
import { PhonePreview, useInPhonePreview } from "@/components/phone-preview";
import { formatIsoDay } from "@/lib/plan/params";
import { allowedNext, CLOCK_LABELS, fmtMinutes, FOUR_EYES_MESSAGE, STATE_LABELS, summarize, type ClockType, type DaySummary } from "@/lib/time-calc";
import type { CorrInfo, DayData, RawRow } from "@/lib/time-tracking";

type Corr = {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  person: string;
  requestedBy: string;
  own: boolean;
  date: string;
  requestedType: ClockType;
  requestedAt: string;
  reason: string;
  createdAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  raw: { type: ClockType; at: string; source: string } | null;
};

export type TimeBoardData = {
  me: { name: string; roleLabel: string };
  canClock: boolean;
  canReview: boolean;
  canViewAll: boolean;
  todayIso: string;
  nowIso: string;
  selectedDay: string;
  today: DayData;
  selected: DayData;
  week: DayData[];
  prevWeek: string;
  nextWeek: string | null;
  myCorrections: Corr[];
  pending: (Corr & {
    effect: { beforeWork: number; afterWork: number; beforeIncomplete: boolean; afterIncomplete: boolean; dayStamps: { type: ClockType; at: string }[] } | null;
  })[];
  decided: Corr[];
  team: { name: string; summary: DaySummary; stamps: { type: ClockType; at: string }[]; corrected: boolean }[];
};

type Tab = "stempeln" | "korrekturen" | "pruefung" | "team";
type CorrTarget = { kind: "raw"; raw: RawRow; day: string } | { kind: "missing"; day: string };

const tm = (iso: string) => new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const tms = (iso: string) => new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(iso));
const dt = (iso: string) => new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));
const STATUS = {
  PENDING: { label: "OFFEN", cls: "bg-amber-50 text-amber-800 ring-amber-200" },
  APPROVED: { label: "GENEHMIGT", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  REJECTED: { label: "ABGELEHNT", cls: "bg-red-50 text-red-700 ring-red-200" },
} as const;
const TYPE_ICON: Record<ClockType, typeof LogIn> = { CLOCK_IN: LogIn, BREAK_START: Coffee, BREAK_END: Coffee, CLOCK_OUT: LogOut };

export function TimeBoard({ data, initialTab }: { data: TimeBoardData; initialTab: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [corrTarget, setCorrTarget] = useState<CorrTarget | null>(null);
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);
  const done = (text: string, tone: "ok" | "err" = "ok") => {
    setToast({ text, tone });
    if (tone === "ok") {
      startTransition(() => router.refresh());
      window.dispatchEvent(new Event(BADGES_EVENT));
    }
  };

  const tabs: { key: Tab; label: string; badge?: number; show: boolean }[] = [
    { key: "stempeln", label: "Stempeluhr", show: true },
    { key: "korrekturen", label: "Meine Korrekturen", badge: data.myCorrections.filter((c) => c.status === "PENDING").length, show: true },
    { key: "pruefung", label: "Prüfung & Freigabe", badge: data.pending.length, show: data.canReview },
    { key: "team", label: "Team heute", show: data.canViewAll },
  ];

  return (
    <PhonePreview>
      <div className="mx-auto w-full max-w-3xl space-y-4 pb-24">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Zeiterfassung</h1>
          <p className="text-sm text-slate-500">
            {data.me.name} · Rohstempel sind unveränderlich – Abweichungen nur per Korrekturantrag mit Vier-Augen-Prüfung.
          </p>
        </div>

        <nav className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm" role="tablist">
          {tabs
            .filter((t) => t.show)
            .map((t) => (
              <button
                key={t.key}
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-medium ${tab === t.key ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}
              >
                {t.label}
                {t.badge ? <span className={`rounded-full px-1.5 text-[11px] font-bold ${tab === t.key ? "bg-white text-brand-700" : "bg-red-600 text-white"}`}>{t.badge}</span> : null}
              </button>
            ))}
          {pending ? <Loader2 className="ml-auto size-4 shrink-0 animate-spin self-center text-slate-400" /> : null}
        </nav>

        {tab === "stempeln" ? (
          <>
            {data.canClock ? (
              <ClockCard data={data} onDone={done} />
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">Für diese Rolle ist Selbst-Stempeln nicht vorgesehen.</div>
            )}
            <DayTimeline data={data} onCorrect={setCorrTarget} />
            <WeekOverview data={data} />
          </>
        ) : null}
        {tab === "korrekturen" ? <MyCorrections items={data.myCorrections} /> : null}
        {tab === "pruefung" ? <ReviewPanel data={data} onDone={done} /> : null}
        {tab === "team" ? <TeamToday data={data} /> : null}
      </div>

      {corrTarget ? (
        <CorrectionModal
          target={corrTarget}
          onClose={() => setCorrTarget(null)}
          onDone={(m) => {
            setCorrTarget(null);
            done(m);
          }}
        />
      ) : null}
      {toast ? (
        <div
          role="status"
          className={`pointer-events-none fixed inset-x-4 bottom-4 z-[60] mx-auto max-w-md rounded-xl px-4 py-3 text-sm text-white shadow-lg ${toast.tone === "ok" ? "bg-slate-900" : "bg-red-700"}`}
        >
          {toast.text}
        </div>
      ) : null}
    </PhonePreview>
  );
}

// ─────────────────────────────── Stempelkarte ───────────────────────────────

const BUTTON_STYLE: Record<ClockType, string> = {
  CLOCK_IN: "bg-emerald-600 hover:bg-emerald-700 text-white",
  BREAK_START: "bg-amber-500 hover:bg-amber-600 text-amber-950",
  BREAK_END: "bg-sky-600 hover:bg-sky-700 text-white",
  CLOCK_OUT: "bg-slate-800 hover:bg-slate-900 text-white",
};
const BUTTON_LABEL: Record<ClockType, string> = {
  CLOCK_IN: "Kommen stempeln",
  BREAK_START: "Pause starten",
  BREAK_END: "Pause beenden",
  CLOCK_OUT: "Gehen stempeln",
};

function ClockCard({ data, onDone }: { data: TimeBoardData; onDone: (t: string, tone?: "ok" | "err") => void }) {
  const [now, setNow] = useState(data.nowIso);
  const [busy, setBusy] = useState<ClockType | null>(null);
  const inPhone = useInPhonePreview();
  useEffect(() => {
    const i = setInterval(() => setNow(new Date().toISOString()), 1000);
    return () => clearInterval(i);
  }, []);
  const events = data.today.effectiveEvents;
  const s = useMemo(() => summarize(events, now), [events, now]);
  const actions = allowedNext(s.state);

  async function stamp(type: ClockType) {
    setBusy(type);
    const res = await fetch("/api/clock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, source: inPhone || window.innerWidth < 640 ? "MOBILE" : "WEB" }),
    });
    setBusy(null);
    const b = (await res.json().catch(() => ({}))) as { error?: string; timestamp?: string };
    if (!res.ok || !b.timestamp) return onDone(b.error ?? "Stempeln fehlgeschlagen", "err");
    onDone(`${CLOCK_LABELS[type]} gestempelt um ${tms(b.timestamp)} – Rohstempel gespeichert`);
  }

  const statusText =
    s.state === "IN" ? `Im Dienst seit ${tm(s.since!)}` : s.state === "BREAK" ? `In Pause seit ${tm(s.since!)}` : s.state === "DONE" ? `Feierabend (seit ${tm(s.since!)})` : STATE_LABELS.OFF;
  const dot = { OFF: "bg-slate-400", IN: "bg-emerald-500", BREAK: "bg-amber-500", DONE: "bg-slate-600" }[s.state];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-label="Stempeluhr">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{formatIsoDay(data.todayIso, { weekday: "long", day: "2-digit", month: "long" })}</div>
          <div className="tabular text-5xl font-bold tracking-tight text-slate-900" data-testid="live-clock">
            {tms(now)}
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-full bg-slate-50 px-3 py-1.5 ring-1 ring-slate-200" data-testid="clock-status">
          <span className={`size-2.5 rounded-full ${dot} ${s.running ? "animate-pulse" : ""}`} />
          <span className="text-sm font-semibold text-slate-800">{statusText}</span>
        </div>
      </div>

      <div className={`mt-4 grid gap-3 ${actions.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
        {actions.map((a) => {
          const Icon = TYPE_ICON[a];
          return (
            <button
              key={a}
              onClick={() => stamp(a)}
              disabled={busy !== null}
              className={`flex min-h-16 items-center justify-center gap-2 rounded-2xl px-4 text-lg font-bold shadow-sm transition active:scale-[0.98] disabled:opacity-60 ${BUTTON_STYLE[a]}`}
            >
              {busy === a ? <Loader2 className="size-6 animate-spin" /> : <Icon className="size-6" />}
              {BUTTON_LABEL[a]}
            </button>
          );
        })}
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-brand-50 p-2">
          <dt className="text-[11px] font-medium text-brand-700">Arbeitszeit heute</dt>
          <dd className="tabular text-lg font-bold text-brand-700">{fmtMinutes(s.workMin)}</dd>
        </div>
        <div className="rounded-xl bg-amber-50 p-2">
          <dt className="text-[11px] font-medium text-amber-800">Pause (gestempelt)</dt>
          <dd className="tabular text-lg font-bold text-amber-800">{fmtMinutes(s.breakMin)}</dd>
        </div>
        <div className="rounded-xl bg-slate-50 p-2">
          <dt className="text-[11px] font-medium text-slate-500">Anwesend</dt>
          <dd className="tabular text-lg font-bold text-slate-700">{fmtMinutes(s.presenceMin)}</dd>
        </div>
      </dl>
      <p className="mt-2 text-[11px] text-slate-500">Zeitpunkt = Serverzeit beim Tippen. Berechnet nur aus Stempeln – keine automatischen Pausenabzüge oder Rundung.</p>
    </section>
  );
}

// ─────────────────────────────── Tages-Timeline ───────────────────────────────

function DayTimeline({ data, onCorrect }: { data: TimeBoardData; onCorrect: (t: CorrTarget) => void }) {
  const d = data.selected;
  const isToday = d.day === data.todayIso;
  const rows: ({ kind: "raw"; at: string; raw: RawRow } | { kind: "extra"; at: string; c: CorrInfo })[] = [
    ...d.raw.map((r) => ({ kind: "raw" as const, at: r.at, raw: r })),
    ...d.extras.map((c) => ({ kind: "extra" as const, at: c.requestedAt, c })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const eff = d.effectiveSummary;
  const raw = d.rawSummary;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Tages-Timeline">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">
          {isToday ? "Heute" : formatIsoDay(d.day, { weekday: "long" })}, {formatIsoDay(d.day, { day: "2-digit", month: "2-digit", year: "numeric" })}
        </h2>
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">
          <Lock className="size-3" /> Rohstempel · unveränderlich
        </span>
      </div>

      {rows.length === 0 ? <p className="mt-3 text-sm text-slate-500">Keine Stempel an diesem Tag.</p> : null}
      <ol className="mt-3 space-y-2">
        {rows.map((row) =>
          row.kind === "raw" ? (
            <RawLine key={row.raw.id} r={row.raw} canClock={data.canClock} onCorrect={() => onCorrect({ kind: "raw", raw: row.raw, day: d.day })} />
          ) : (
            <ExtraLine key={row.c.id} c={row.c} />
          ),
        )}
      </ol>

      {data.canClock ? (
        <button
          onClick={() => onCorrect({ kind: "missing", day: d.day })}
          className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <Plus className="size-4" /> Fehlenden Stempel nachmelden
        </button>
      ) : null}

      <div className="mt-4 grid gap-2 sm:grid-cols-2" data-testid="day-summary">
        <div className="rounded-xl border border-slate-200 p-3">
          <div className="text-xs font-medium text-slate-500">Laut Rohstempeln</div>
          <div className="tabular text-xl font-semibold text-slate-700">{raw.incomplete ? "unvollständig" : fmtMinutes(raw.workMin)}</div>
          <div className="text-xs text-slate-500">Pause {fmtMinutes(raw.breakMin)}</div>
        </div>
        <div className={`rounded-xl border p-3 ${d.corrected ? "border-emerald-300 bg-emerald-50" : "border-slate-200"}`}>
          <div className={`text-xs font-medium ${d.corrected ? "text-emerald-800" : "text-slate-500"}`}>
            Effektiv {d.corrected ? "(mit genehmigten Korrekturen)" : "(keine Korrekturen)"}
          </div>
          <div className={`tabular text-xl font-bold ${d.corrected ? "text-emerald-800" : "text-slate-900"}`}>
            {eff.incomplete ? "unvollständig" : fmtMinutes(eff.workMin)}
            {eff.running ? <span className="ml-1 text-xs font-medium text-slate-500">(läuft)</span> : null}
          </div>
          <div className="text-xs text-slate-500">Pause {fmtMinutes(eff.breakMin)}</div>
        </div>
      </div>
      {eff.incomplete ? (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-800">
          <AlertTriangle className="mt-px size-3.5 shrink-0" /> Gehen-Stempel fehlt – es wird kein Dienstende angenommen. Bitte nachmelden.
        </p>
      ) : null}
      {eff.anomalies.map((a) => (
        <p key={a} className="mt-1 flex items-start gap-1.5 text-xs text-amber-800">
          <AlertTriangle className="mt-px size-3.5 shrink-0" /> {a}
        </p>
      ))}
      <p className="mt-2 text-[11px] text-slate-500">Keine automatischen Pausenabzüge, Rundungen oder Grenzwerte – diese Regeln sind noch ungeklärt (siehe Systemgrenzen).</p>
    </section>
  );
}

function RawLine({ r, canClock, onCorrect }: { r: RawRow; canClock: boolean; onCorrect: () => void }) {
  const Icon = TYPE_ICON[r.type];
  const c = r.correction;
  const approved = c?.status === "APPROVED";
  return (
    <li className="rounded-xl border border-slate-200 p-3" data-testid="raw-stamp">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Icon className="size-5 shrink-0 text-slate-400" />
        <span className={`tabular text-xl font-semibold ${approved ? "text-slate-400 line-through" : "text-slate-900"}`} data-testid="raw-time">
          {tms(r.at)}
        </span>
        <span className={`text-sm ${approved ? "text-slate-400" : "text-slate-700"}`}>{CLOCK_LABELS[r.type]}</span>
        <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
          <Lock className="size-2.5" /> Rohstempel · {r.source}
        </span>
        {canClock && !r.hasPending && !approved ? (
          <button onClick={onCorrect} className="ml-auto inline-flex min-h-10 items-center gap-1 rounded-lg px-2.5 text-sm text-brand-700 hover:bg-brand-50">
            <Pencil className="size-4" /> Korrektur beantragen
          </button>
        ) : null}
      </div>
      {approved ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm" data-testid="approved-correction">
          <span className="inline-flex items-center gap-1 text-xs text-slate-500" title="Der Rohstempel bleibt unverändert gespeichert">
            <Info className="size-3.5" /> Rohstempel unverändert
          </span>
          <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800 ring-1 ring-emerald-200">
            Korrigiert: {tm(c!.requestedAt)} · genehmigt von {c!.reviewedBy}
          </span>
        </div>
      ) : c?.status === "PENDING" ? (
        <div className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1 text-sm text-amber-900 ring-1 ring-amber-200">
          Korrektur beantragt: {tm(c.requestedAt)} – wartet auf Prüfung
        </div>
      ) : c?.status === "REJECTED" ? (
        <div className="mt-2 text-xs text-red-700">
          Korrektur auf {tm(c.requestedAt)} abgelehnt von {c.reviewedBy}
          {c.reviewNote ? `: „${c.reviewNote}“` : ""}
        </div>
      ) : null}
    </li>
  );
}

function ExtraLine({ c }: { c: CorrInfo }) {
  const tone = c.status === "APPROVED" ? "border-emerald-300 bg-emerald-50" : c.status === "PENDING" ? "border-amber-300 bg-amber-50" : "border-red-200 bg-red-50 opacity-70";
  return (
    <li className={`rounded-xl border border-dashed p-3 ${tone}`} data-testid="added-stamp">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Plus className="size-5 text-slate-400" />
        <span className={`tabular text-xl font-semibold ${c.status === "REJECTED" ? "line-through" : ""}`}>{tm(c.requestedAt)}</span>
        <span className="text-sm text-slate-700">{CLOCK_LABELS[c.requestedType]}</span>
        <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600 ring-1 ring-slate-200">Nachmeldung · kein Rohstempel</span>
      </div>
      <div className="mt-1 text-xs text-slate-700">
        {c.status === "APPROVED" ? `Genehmigt von ${c.reviewedBy}` : c.status === "PENDING" ? "Wartet auf Prüfung" : `Abgelehnt von ${c.reviewedBy}`} · „{c.reason}“
      </div>
    </li>
  );
}

// ─────────────────────────────── Wochenübersicht ───────────────────────────────

function WeekOverview({ data }: { data: TimeBoardData }) {
  const total = data.week.reduce((n, d) => n + (d.effectiveSummary.incomplete ? 0 : d.effectiveSummary.workMin), 0);
  const href = (day: string) => `/zeiterfassung?day=${day}`;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Wochenübersicht">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">Woche ab {formatIsoDay(data.week[0].day, { day: "2-digit", month: "2-digit" })}</h2>
        <div className="flex items-center gap-1">
          <Link href={href(data.prevWeek)} className="flex size-10 items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-50" aria-label="Vorherige Woche">
            <ChevronLeft className="size-4" />
          </Link>
          <Link href={href(data.todayIso)} className="flex h-10 items-center rounded-lg border border-slate-200 px-3 text-sm hover:bg-slate-50">
            Heute
          </Link>
          {data.nextWeek ? (
            <Link href={href(data.nextWeek)} className="flex size-10 items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-50" aria-label="Nächste Woche">
              <ChevronRight className="size-4" />
            </Link>
          ) : null}
        </div>
      </div>
      <ul className="divide-y divide-slate-100">
        {data.week.map((d) => {
          const s = d.effectiveSummary;
          const has = d.raw.length + d.extras.length > 0;
          const future = d.day > data.todayIso;
          const sel = d.day === data.selectedDay;
          const pendingN = d.raw.filter((r) => r.hasPending).length + d.extras.filter((x) => x.status === "PENDING").length;
          return (
            <li key={d.day}>
              <Link
                href={future ? "#" : href(d.day)}
                aria-disabled={future}
                className={`flex min-h-12 items-center gap-3 rounded-lg px-2 py-1.5 text-sm ${sel ? "bg-brand-50" : future ? "pointer-events-none opacity-40" : "hover:bg-slate-50"}`}
              >
                <span className={`w-24 shrink-0 whitespace-nowrap ${sel ? "font-semibold text-brand-700" : "text-slate-700"}`}>{formatIsoDay(d.day, { weekday: "short", day: "2-digit", month: "2-digit" })}</span>
                {has ? (
                  <>
                    <span className="tabular w-28 shrink-0 text-xs text-slate-500">
                      {s.firstIn ? tm(s.firstIn) : "–"} – {s.lastOut ? tm(s.lastOut) : s.running ? "läuft" : "?"}
                    </span>
                    <span className="tabular w-16 shrink-0 font-semibold text-slate-900">{s.incomplete ? "–" : fmtMinutes(s.workMin)}</span>
                    <span className="flex flex-wrap gap-1">
                      {d.corrected ? <Chip cls="bg-emerald-50 text-emerald-800 ring-emerald-200">korrigiert</Chip> : null}
                      {pendingN ? <Chip cls="bg-amber-50 text-amber-800 ring-amber-200">Korrektur offen</Chip> : null}
                      {s.incomplete ? <Chip cls="bg-red-50 text-red-700 ring-red-200">Gehen fehlt</Chip> : null}
                      {s.running ? <Chip cls="bg-sky-50 text-sky-800 ring-sky-200">läuft</Chip> : null}
                    </span>
                  </>
                ) : (
                  <span className="text-xs text-slate-400">{future ? "" : "keine Stempel"}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-2 flex justify-between border-t border-slate-100 pt-2 text-sm">
        <span className="text-slate-500">Summe (abgeschlossene Tage, effektiv)</span>
        <span className="tabular font-bold text-slate-900">{fmtMinutes(total)}</span>
      </div>
    </section>
  );
}

function Chip({ cls, children }: { cls: string; children: React.ReactNode }) {
  return <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ring-1 ${cls}`}>{children}</span>;
}

// ─────────────────────────────── Korrektur beantragen ───────────────────────────────

function CorrectionModal({ target, onClose, onDone }: { target: CorrTarget; onClose: () => void; onDone: (m: string) => void }) {
  const [time, setTime] = useState(target.kind === "raw" ? tm(target.raw.at) : "");
  const [type, setType] = useState<ClockType>("CLOCK_OUT");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body =
      target.kind === "raw"
        ? { rawClockEventId: target.raw.id, requestedTime: time, reason }
        : { day: target.day, requestedType: type, requestedTime: time, reason };
    const res = await fetch("/api/time-corrections", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setBusy(false);
    const b = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return setError(b.error ?? `Fehler ${res.status}`);
    onDone("Korrektur beantragt – der Rohstempel bleibt unverändert, Status OFFEN");
  }

  return (
    <Modal
      title={target.kind === "raw" ? "Korrektur beantragen" : "Fehlenden Stempel nachmelden"}
      subtitle={formatIsoDay(target.day, { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" })}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        {target.kind === "raw" ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3" data-testid="original-readonly">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Lock className="size-3.5" /> Original-Rohstempel (nur lesend)
            </div>
            <div className="mt-1 flex items-baseline gap-3">
              <span className="tabular text-2xl font-bold text-slate-900">{tms(target.raw.at)}</span>
              <span className="text-sm text-slate-700">{CLOCK_LABELS[target.raw.type]}</span>
              <span className="text-xs text-slate-500">Quelle: {target.raw.source}</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">Bleibt unverändert gespeichert – auch nach Genehmigung.</p>
          </div>
        ) : (
          <div>
            <label htmlFor="corr-type" className="mb-1 block text-sm font-medium text-slate-700">
              Stempelart
            </label>
            <select id="corr-type" className={field} value={type} onChange={(e) => setType(e.target.value as ClockType)}>
              {(Object.keys(CLOCK_LABELS) as ClockType[]).map((t) => (
                <option key={t} value={t}>
                  {CLOCK_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label htmlFor="corr-time" className="mb-1 block text-sm font-medium text-slate-700">
            {target.kind === "raw" ? "Beantragte Zeit" : "Uhrzeit"}
          </label>
          <input id="corr-time" type="time" required className={field} value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
        <div>
          <label htmlFor="corr-reason" className="mb-1 block text-sm font-medium text-slate-700">
            Begründung <span className="text-red-600">*</span>
          </label>
          <textarea
            id="corr-reason"
            required
            minLength={5}
            maxLength={500}
            rows={3}
            className={field}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="z. B. Terminal ausgefallen, Dienstbeginn war 06:35"
          />
        </div>
        {error ? <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div> : null}
        <button type="submit" disabled={busy} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 text-base font-semibold text-white hover:bg-brand-700 disabled:opacity-60">
          {busy ? <Loader2 className="size-5 animate-spin" /> : <Check className="size-5" />} Korrektur beantragen
        </button>
        <p className="text-xs text-slate-500">Die Prüfung erfolgt durch eine andere berechtigte Person (Vier-Augen-Prinzip).</p>
      </form>
    </Modal>
  );
}

// ─────────────────────────────── Meine Korrekturen ───────────────────────────────

function Before({ c }: { c: Corr }) {
  return c.raw ? (
    <span>
      {CLOCK_LABELS[c.raw.type]} <span className="tabular font-semibold">{tms(c.raw.at)}</span>
    </span>
  ) : (
    <span className="italic text-slate-500">kein Rohstempel (Nachmeldung)</span>
  );
}

function MyCorrections({ items }: { items: Corr[] }) {
  if (items.length === 0) return <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">Noch keine Korrekturanträge.</div>;
  return (
    <ul className="space-y-3">
      {items.map((c) => (
        <li key={c.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="my-correction">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-900">{c.date ? formatIsoDay(c.date, { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" }) : ""}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${STATUS[c.status].cls}`}>{STATUS[c.status].label}</span>
          </div>
          <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
            <div className="rounded-lg bg-slate-50 p-2">
              <div className="text-[11px] font-semibold uppercase text-slate-500">Rohstempel</div>
              <Before c={c} />
            </div>
            <div className="rounded-lg bg-brand-50 p-2">
              <div className="text-[11px] font-semibold uppercase text-brand-700">Beantragt</div>
              {CLOCK_LABELS[c.requestedType]} <span className="tabular font-semibold">{tm(c.requestedAt)}</span>
            </div>
          </div>
          <p className="mt-2 text-sm text-slate-700">„{c.reason}“</p>
          <div className="mt-1 text-xs text-slate-500">
            {c.reviewedBy ? `Prüfer: ${c.reviewedBy} · ${c.reviewedAt ? `${dt(c.reviewedAt)} ${tm(c.reviewedAt)}` : ""}` : `Beantragt am ${dt(c.createdAt)} um ${tm(c.createdAt)} · noch nicht geprüft`}
            {c.reviewNote ? ` · Kommentar: „${c.reviewNote}“` : ""}
          </div>
        </li>
      ))}
    </ul>
  );
}

// ─────────────────────────────── Prüfung & Freigabe ───────────────────────────────

function ReviewPanel({ data, onDone }: { data: TimeBoardData; onDone: (t: string, tone?: "ok" | "err") => void }) {
  return (
    <div className="space-y-4">
      <div className="flex gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-600">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-slate-400" />
        Genehmigte Korrekturen überschreiben keinen Rohstempel – sie gelten zusätzlich und werden in der Berechnung als „effektiv“ ausgewiesen.
      </div>
      {data.pending.length === 0 ? <p className="text-sm text-slate-500">Keine offenen Korrekturanträge.</p> : null}
      {data.pending.map((c) => (
        <ReviewCard key={c.id} c={c} onDone={onDone} />
      ))}
      {data.decided.length ? (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-slate-800">Zuletzt entschieden</h2>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {data.decided.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                <span className={`rounded px-1.5 py-0.5 text-[11px] font-bold ring-1 ${STATUS[c.status].cls}`}>{STATUS[c.status].label}</span>
                <span className="font-medium text-slate-800">{c.person}</span>
                <span className="text-slate-600">
                  {c.date ? formatIsoDay(c.date, { day: "2-digit", month: "2-digit" }) : ""} · <Before c={c} /> → {CLOCK_LABELS[c.requestedType]} {tm(c.requestedAt)}
                </span>
                <span className="ml-auto text-xs text-slate-500">
                  {c.reviewedBy}
                  {c.reviewNote ? ` · „${c.reviewNote}“` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function ReviewCard({ c, onDone }: { c: TimeBoardData["pending"][number]; onDone: (t: string, tone?: "ok" | "err") => void }) {
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  async function decide(decision: "APPROVE" | "REJECT") {
    setBusy(decision);
    const res = await fetch(`/api/time-corrections/${c.id}/decide`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, comment }),
    });
    setBusy(null);
    const b = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return onDone(b.error ?? `Fehler ${res.status}`, "err");
    onDone(decision === "APPROVE" ? `Korrektur für ${c.person} genehmigt – Rohstempel bleibt unverändert` : `Korrektur für ${c.person} abgelehnt`);
  }
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="review-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-semibold text-slate-900">{c.person}</span>
          <span className="text-sm text-slate-600"> · {c.date ? formatIsoDay(c.date, { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" }) : ""}</span>
        </div>
        <span className="text-xs text-slate-500">
          beantragt von {c.requestedBy} · {dt(c.createdAt)} {tm(c.createdAt)}
        </span>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <Lock className="size-3" /> Vorher · Original-Rohstempel
          </div>
          <div className="mt-1 text-lg">
            <Before c={c} />
          </div>
          <p className="mt-1 text-xs italic text-slate-500">bleibt unverändert erhalten</p>
        </div>
        <div className="rounded-xl border border-brand-200 bg-brand-50 p-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-brand-700">Nachher · Beantragte Korrektur</div>
          <div className="mt-1 text-lg">
            {CLOCK_LABELS[c.requestedType]} <span className="tabular font-bold">{tm(c.requestedAt)}</span>
          </div>
          <p className="mt-1 text-sm text-slate-700">Begründung: „{c.reason}“</p>
        </div>
      </div>
      {c.effect ? (
        <div className="mt-2 text-sm text-slate-600">
          Arbeitszeit des Tages:{" "}
          <span className="tabular font-semibold">{c.effect.beforeIncomplete ? "unvollständig" : fmtMinutes(c.effect.beforeWork)}</span> →{" "}
          <span className="tabular font-semibold text-emerald-700">{c.effect.afterIncomplete ? "unvollständig" : fmtMinutes(c.effect.afterWork)}</span>
          <span className="ml-2 text-xs text-slate-500">(Stempel des Tages: {c.effect.dayStamps.map((s) => `${CLOCK_LABELS[s.type]} ${tm(s.at)}`).join(", ") || "keine"})</span>
        </div>
      ) : null}

      {c.own ? (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800" data-testid="four-eyes-block">
          <Ban className="mt-0.5 size-4 shrink-0" /> {FOUR_EYES_MESSAGE}
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1">
          <label htmlFor={`rc-${c.id}`} className="mb-1 block text-xs font-medium text-slate-600">
            Entscheidungskommentar (optional)
          </label>
          <input
            id={`rc-${c.id}`}
            value={comment}
            disabled={c.own}
            onChange={(e) => setComment(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:bg-slate-100"
          />
        </div>
        <button
          onClick={() => decide("APPROVE")}
          disabled={c.own || busy !== null}
          title={c.own ? FOUR_EYES_MESSAGE : undefined}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {busy === "APPROVE" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Genehmigen
        </button>
        <button
          onClick={() => decide("REJECT")}
          disabled={c.own || busy !== null}
          title={c.own ? FOUR_EYES_MESSAGE : undefined}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-red-300 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400"
        >
          {busy === "REJECT" ? <Loader2 className="size-4 animate-spin" /> : <X className="size-4" />} Ablehnen
        </button>
      </div>
    </article>
  );
}

// ─────────────────────────────── Team heute ───────────────────────────────

function TeamToday({ data }: { data: TimeBoardData }) {
  if (data.team.length === 0) return <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">Heute noch keine Stempel.</div>;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="mb-2 flex items-center gap-1.5 text-base font-semibold text-slate-900">
        <Users className="size-4 text-slate-400" /> Team heute
      </h2>
      <ul className="divide-y divide-slate-100">
        {data.team.map((t) => (
          <li key={t.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
            <span className="w-40 font-medium text-slate-800">{t.name}</span>
            <span className="inline-flex items-center gap-1.5 text-slate-700">
              <Clock className="size-3.5 text-slate-400" />
              {STATE_LABELS[t.summary.state]}
              {t.summary.since ? ` seit ${tm(t.summary.since)}` : ""}
            </span>
            <span className="tabular font-semibold text-slate-900">{fmtMinutes(t.summary.workMin)}</span>
            {t.corrected ? <Chip cls="bg-emerald-50 text-emerald-800 ring-emerald-200">korrigiert</Chip> : null}
            <span className="ml-auto text-xs text-slate-500">{t.stamps.map((s) => `${CLOCK_LABELS[s.type]} ${tm(s.at)}`).join(" · ")}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
