"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BADGES_EVENT } from "@/components/sidebar";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Info,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  Send,
  ShieldCheck,
  Smartphone,
  Stethoscope,
} from "lucide-react";
import { formatIsoDay } from "@/lib/plan/params";
import { AVAILABILITY_LABELS, PRIORITY_LABELS, REQUEST_STATUS_LABELS, REQUEST_TYPE_LABELS } from "@/lib/staff";
import { fmtMinutes, summarize, type CalcEvent, type ClockState } from "@/lib/time-calc";
import Link from "next/link";
import { ChevronRight, Timer } from "lucide-react";

type Note = { id: string; kind: string; body: string; author: string; createdAt: string };
export type MyAreaData = {
  me: { id: string; name: string; roleLabel: string; canRequest: boolean };
  todayIso: string;
  weeks: { weekStart: string; label: string; publishedAt: string | null }[];
  shifts: {
    slotId: string;
    date: string;
    weekStart: string;
    versionLabel: string;
    location: string;
    room: string;
    demand: string;
    shift: string;
    op: string;
    past: boolean;
    notes: Note[];
  }[];
  weekNotes: { id: string; body: string; author: string; createdAt: string; weekStart: string | null }[];
  requests: {
    id: string;
    type: keyof typeof REQUEST_TYPE_LABELS;
    status: keyof typeof REQUEST_STATUS_LABELS;
    dateFrom: string;
    dateTo: string;
    note: string | null;
    reasonSensitive: string | null;
    requestedStatus: keyof typeof AVAILABILITY_LABELS | null;
    slot: string | null;
    swapWith: string | null;
    createdAt: string;
    decidedAt: string | null;
    decidedBy: string | null;
    decisionComment: string | null;
  }[];
  swapOptions: { slotId: string; label: string }[];
  partners: { id: string; name: string }[];
  directives: {
    id: string;
    title: string;
    body: string;
    priority: keyof typeof PRIORITY_LABELS;
    requiresReceipt: boolean;
    createdAt: string;
    author: string;
    readAt: string | null;
  }[];
  nextWeekHint: string;
  clock: { state: ClockState; since: string | null; events: CalcEvent[] } | null;
};

type Tab = "plan" | "antraege" | "anweisungen";

const dt = (iso: string) =>
  new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));
const tm = (iso: string) => new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export function MyArea({ data, initialTab }: { data: MyAreaData; initialTab: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [preview, setPreview] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const unread = data.directives.filter((d) => d.requiresReceipt && !d.readAt).length;
  const openRequests = data.requests.filter((r) => r.status === "PENDING").length;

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

  const content = (
    <div className="mx-auto w-full max-w-xl space-y-4 pb-24">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Mein Bereich</h1>
        <p className="text-sm text-slate-500">
          {data.me.name} · {data.me.roleLabel}
        </p>
      </div>

      {data.clock ? <ClockTile clock={data.clock} /> : null}

      <nav className="sticky top-0 z-20 -mx-1 grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm" role="tablist" aria-label="Bereiche">
        <TabButton active={tab === "plan"} onClick={() => setTab("plan")} icon={<CalendarClock className="size-5" />} label="Mein Plan" />
        <TabButton
          active={tab === "antraege"}
          onClick={() => setTab("antraege")}
          icon={<ClipboardList className="size-5" />}
          label="Anträge & Tausch"
          badge={openRequests ? { n: openRequests, tone: "slate" } : undefined}
        />
        <TabButton
          active={tab === "anweisungen"}
          onClick={() => setTab("anweisungen")}
          icon={<ShieldCheck className="size-5" />}
          label="Dienst­anweisungen"
          badge={unread ? { n: unread, tone: "red" } : undefined}
        />
      </nav>

      {pending ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Aktualisiere …
        </div>
      ) : null}

      {tab === "plan" ? <PlanTab data={data} onDone={done} /> : null}
      {tab === "antraege" ? <RequestsTab data={data} onDone={done} /> : null}
      {tab === "anweisungen" ? <DirectivesTab data={data} onDone={done} /> : null}
    </div>
  );

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <button
          role="switch"
          aria-checked={preview}
          onClick={() => setPreview((p) => !p)}
          className="hidden items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 md:inline-flex"
        >
          <Smartphone className="size-4" />
          Smartphone-Vorschau (390px)
          <span className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${preview ? "bg-brand-600" : "bg-slate-300"}`}>
            <span className={`inline-block size-4 rounded-full bg-white shadow transition ${preview ? "translate-x-4.5" : "translate-x-0.5"}`} />
          </span>
        </button>
      </div>
      {preview ? (
        <div className="flex justify-center">
          <div className="rounded-[2.5rem] border-[10px] border-slate-800 bg-slate-800 shadow-2xl" data-testid="phone-frame">
            <div className="mx-auto mb-1 h-5 w-24 rounded-b-xl bg-slate-800" aria-hidden />
            <div className="h-[760px] w-[390px] overflow-y-auto rounded-[1.6rem] bg-[#f6f7f9] px-3 py-3">{content}</div>
          </div>
        </div>
      ) : (
        content
      )}
      {toast ? (
        <div
          role="status"
          className={`pointer-events-none fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-xl px-4 py-3 text-sm text-white shadow-lg ${toast.tone === "ok" ? "bg-slate-900" : "bg-red-700"}`}
        >
          {toast.text}
        </div>
      ) : null}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
  badge,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  badge?: { n: number; tone: "red" | "slate" };
}) {
  return (
    <button
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-center text-xs font-medium transition ${
        active ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-50"
      }`}
    >
      {icon}
      <span className="leading-tight">{label}</span>
      {badge ? (
        <span
          className={`absolute right-1.5 top-1 min-w-5 rounded-full px-1 text-[11px] font-bold ${badge.tone === "red" ? "bg-red-600 text-white" : "bg-slate-200 text-slate-700"}`}
        >
          {badge.n}
        </span>
      ) : null}
    </button>
  );
}

// ─────────────────────────────── Mein Plan ───────────────────────────────

function PlanTab({ data, onDone }: { data: MyAreaData; onDone: (t: string, tone?: "ok" | "err") => void }) {
  if (data.weeks.length === 0) {
    return (
      <Card>
        <p className="text-base text-slate-700">Für die nächsten Wochen ist noch kein Plan veröffentlicht.</p>
        <p className="mt-1 text-sm text-slate-500">Entwürfe der Disposition sind für dich nicht sichtbar.</p>
      </Card>
    );
  }
  return (
    <div className="space-y-5">
      <div className="flex gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
        <Lock className="mt-0.5 size-4 shrink-0" />
        <p>Du siehst nur den veröffentlichten, verbindlichen Plan. Änderungen im Entwurf erscheinen erst nach der nächsten Veröffentlichung.</p>
      </div>
      {data.weeks.map((w) => {
        const shifts = data.shifts.filter((s) => s.weekStart === w.weekStart);
        const notes = data.weekNotes.filter((n) => n.weekStart === w.weekStart);
        return (
          <section key={w.weekStart} className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                Woche ab {formatIsoDay(w.weekStart, { day: "2-digit", month: "2-digit" })}
              </h2>
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">Stand: {w.label}</span>
            </div>
            {notes.map((n) => (
              <div key={n.id} className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <Info className="mt-0.5 size-4 shrink-0" />
                <div>
                  <div>{n.body}</div>
                  <div className="mt-1 text-xs text-amber-800/80">
                    Hinweis von {n.author} · {dt(n.createdAt)} {tm(n.createdAt)}
                  </div>
                </div>
              </div>
            ))}
            {shifts.length === 0 ? <Card>In dieser Woche bist du nicht eingeteilt.</Card> : null}
            {shifts.map((s) => (
              <ShiftCard key={s.slotId} s={s} onDone={onDone} />
            ))}
          </section>
        );
      })}
    </div>
  );
}

function ShiftCard({ s, onDone }: { s: MyAreaData["shifts"][number]; onDone: (t: string, tone?: "ok" | "err") => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    const res = await fetch("/api/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "RUECKFRAGE", demandSlotId: s.slotId, body: text }),
    });
    setBusy(false);
    const b = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return onDone(b.error ?? "Senden fehlgeschlagen", "err");
    setText("");
    setOpen(false);
    onDone("Rückfrage gesendet – die Disposition sieht sie im Plan");
  }

  return (
    <article className={`rounded-2xl border bg-white p-4 shadow-sm ${s.past ? "border-slate-200 opacity-70" : "border-slate-200"}`} data-testid="shift-card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-lg font-semibold text-slate-900">{formatIsoDay(s.date, { weekday: "long", day: "2-digit", month: "2-digit" })}</div>
          <div className="mt-0.5 flex items-center gap-1 text-sm text-slate-600">
            <MapPin className="size-4 text-slate-400" /> {s.location} · {s.room}
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">Stand: {s.versionLabel}</span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-brand-50 p-3">
          <dt className="text-xs font-medium text-brand-700">Mein Dienst</dt>
          <dd className="tabular text-xl font-bold text-brand-700">{s.shift}</dd>
        </div>
        <div className="rounded-xl bg-slate-50 p-3">
          <dt className="text-xs font-medium text-slate-500">OP-Laufzeit Saal</dt>
          <dd className="tabular text-xl font-semibold text-slate-700">{s.op}</dd>
        </div>
      </dl>
      <div className="mt-2 flex items-center gap-1 text-sm text-slate-500">
        <Stethoscope className="size-4" /> {s.demand}
      </div>

      {s.notes.length ? (
        <ul className="mt-3 space-y-2">
          {s.notes.map((n) => (
            <li
              key={n.id}
              className={`rounded-xl p-3 text-sm ${n.kind === "RUECKFRAGE" ? "ml-6 bg-slate-100 text-slate-800" : "border border-amber-200 bg-amber-50 text-amber-900"}`}
            >
              <div>{n.body}</div>
              <div className="mt-1 text-xs opacity-70">
                {n.kind === "RUECKFRAGE" ? "Deine Rückfrage" : `Hinweis von ${n.author}`} · {dt(n.createdAt)} {tm(n.createdAt)}
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {!s.past ? (
        open ? (
          <div className="mt-3 space-y-2">
            <label htmlFor={`q-${s.slotId}`} className="text-sm font-medium text-slate-700">
              Rückfrage zu diesem Dienst
            </label>
            <textarea
              id={`q-${s.slotId}`}
              rows={3}
              maxLength={500}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
              placeholder="z. B. Kann ich 15 Minuten später anfangen?"
            />
            <div className="flex gap-2">
              <button
                onClick={send}
                disabled={busy || text.trim().length < 2}
                className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-600 text-base font-semibold text-white disabled:opacity-50"
              >
                {busy ? <Loader2 className="size-5 animate-spin" /> : <Send className="size-5" />} Senden
              </button>
              <button onClick={() => setOpen(false)} className="min-h-12 rounded-xl px-4 text-base text-slate-600 hover:bg-slate-100">
                Abbrechen
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setOpen(true)}
            className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 text-base font-medium text-slate-700 hover:bg-slate-50"
          >
            <MessageSquare className="size-5" /> Rückfrage stellen
          </button>
        )
      ) : null}
    </article>
  );
}

// ─────────────────────────────── Anträge & Tausch ───────────────────────────────

type ReqType = keyof typeof REQUEST_TYPE_LABELS;
const STATUS_STYLE = {
  PENDING: "bg-amber-50 text-amber-800 ring-amber-200",
  APPROVED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  REJECTED: "bg-red-50 text-red-700 ring-red-200",
} as const;

function RequestsTab({ data, onDone }: { data: MyAreaData; onDone: (t: string, tone?: "ok" | "err") => void }) {
  const [type, setType] = useState<ReqType>("VACATION");
  const [from, setFrom] = useState(data.nextWeekHint);
  const [to, setTo] = useState(data.nextWeekHint);
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [avail, setAvail] = useState<"NICHT_VERFUEGBAR" | "VERFUEGBAR">("NICHT_VERFUEGBAR");
  const [slotId, setSlotId] = useState(data.swapOptions[0]?.slotId ?? "");
  const [partner, setPartner] = useState("");
  const [busy, setBusy] = useState(false);
  const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body =
      type === "SWAP"
        ? { type, demandSlotId: slotId, swapWithUserId: partner || null, note }
        : { type, dateFrom: from, dateTo: to, note, reasonSensitive: reason, requestedStatus: type === "AVAILABILITY" ? avail : undefined };
    const res = await fetch("/api/requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setBusy(false);
    const b = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return onDone(b.error ?? "Antrag konnte nicht gestellt werden", "err");
    setNote("");
    setReason("");
    onDone(`${REQUEST_TYPE_LABELS[type]} eingereicht – Status OFFEN. Der Dienstplan bleibt unverändert.`);
  }

  return (
    <div className="space-y-5">
      <div className="flex gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900" data-testid="request-rule">
        <Info className="mt-0.5 size-4 shrink-0" />
        <p>
          <strong>Ein Antrag ändert den Dienstplan nicht.</strong> Weder Entwurf noch veröffentlichter Plan werden angefasst – erst wenn die Disposition
          genehmigt, wird der Antrag wirksam.
        </p>
      </div>

      {data.me.canRequest ? (
        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Neuer Antrag</h2>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Antragsart">
            {(Object.keys(REQUEST_TYPE_LABELS) as ReqType[]).map((t) => (
              <button
                type="button"
                key={t}
                role="radio"
                aria-checked={type === t}
                onClick={() => setType(t)}
                className={`min-h-12 rounded-xl border px-2 text-sm font-medium ${type === t ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-700"}`}
              >
                {REQUEST_TYPE_LABELS[t]}
              </button>
            ))}
          </div>

          {type === "SWAP" ? (
            data.swapOptions.length === 0 ? (
              <p className="text-sm text-slate-500">Du hast keine künftigen Dienste im veröffentlichten Plan.</p>
            ) : (
              <>
                <div>
                  <label htmlFor="req-slot" className="mb-1 block text-sm font-medium text-slate-700">
                    Eigener Dienst (veröffentlicht)
                  </label>
                  <select id="req-slot" className={field} value={slotId} onChange={(e) => setSlotId(e.target.value)}>
                    {data.swapOptions.map((o) => (
                      <option key={o.slotId} value={o.slotId}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="req-partner" className="mb-1 block text-sm font-medium text-slate-700">
                    Wunsch-Tauschpartner (optional, gleiche Berufsgruppe)
                  </label>
                  <select id="req-partner" className={field} value={partner} onChange={(e) => setPartner(e.target.value)}>
                    <option value="">– offen lassen –</option>
                    {data.partners.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="req-from" className="mb-1 block text-sm font-medium text-slate-700">
                  Von
                </label>
                <input id="req-from" type="date" required className={field} value={from} onChange={(e) => setFrom(e.target.value)} />
              </div>
              <div>
                <label htmlFor="req-to" className="mb-1 block text-sm font-medium text-slate-700">
                  Bis
                </label>
                <input id="req-to" type="date" required className={field} value={to} min={from} onChange={(e) => setTo(e.target.value)} />
              </div>
            </div>
          )}

          {type === "AVAILABILITY" ? (
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Verfügbarkeit">
              {(["NICHT_VERFUEGBAR", "VERFUEGBAR"] as const).map((v) => (
                <button
                  type="button"
                  key={v}
                  role="radio"
                  aria-checked={avail === v}
                  onClick={() => setAvail(v)}
                  className={`min-h-12 rounded-xl border text-sm font-medium ${avail === v ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-700"}`}
                >
                  {AVAILABILITY_LABELS[v]}
                </button>
              ))}
            </div>
          ) : null}

          <div>
            <label htmlFor="req-note" className="mb-1 block text-sm font-medium text-slate-700">
              {type === "WISH" ? "Dein Wunsch" : "Notiz für die Disposition (optional)"}
            </label>
            <input
              id="req-note"
              className={field}
              maxLength={300}
              required={type === "WISH"}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={type === "WISH" ? "z. B. Frühdienst gewünscht" : "sichtbar für die Disposition"}
            />
          </div>

          {type === "VACATION" || type === "AVAILABILITY" ? (
            <div>
              <label htmlFor="req-reason" className="mb-1 flex items-center gap-1.5 text-sm font-medium text-slate-700">
                <Lock className="size-3.5" /> Vertraulicher Grund (optional)
              </label>
              <textarea
                id="req-reason"
                rows={2}
                maxLength={500}
                className={field}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Wird getrennt gespeichert – in der Planung nicht sichtbar"
              />
              <p className="mt-1 text-xs text-slate-500">Die Disposition sieht nur Art und Zeitraum, nicht den Grund.</p>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={busy || (type === "SWAP" && !slotId)}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 text-base font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {busy ? <Loader2 className="size-5 animate-spin" /> : <Send className="size-5" />}
            Antrag einreichen
          </button>
        </form>
      ) : null}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Meine Anträge</h2>
        {data.requests.length === 0 ? <Card>Noch keine Anträge.</Card> : null}
        {data.requests.map((r) => (
          <article key={r.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="my-request">
            <div className="flex items-start justify-between gap-2">
              <div className="font-semibold text-slate-900">{REQUEST_TYPE_LABELS[r.type]}</div>
              <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${STATUS_STYLE[r.status]}`}>{REQUEST_STATUS_LABELS[r.status]}</span>
            </div>
            <div className="mt-1 text-sm text-slate-600">
              {r.slot ? r.slot : r.dateFrom === r.dateTo ? dt(r.dateFrom) : `${dt(r.dateFrom)} – ${dt(r.dateTo)}`}
              {r.requestedStatus && r.type === "AVAILABILITY" ? ` · ${AVAILABILITY_LABELS[r.requestedStatus]}` : ""}
              {r.swapWith ? ` · Partner: ${r.swapWith}` : ""}
            </div>
            {r.note ? <div className="mt-1 text-sm text-slate-700">„{r.note}“</div> : null}
            {r.reasonSensitive ? (
              <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                <Lock className="size-3" /> Vertraulicher Grund hinterlegt – getrennt gespeichert, in der Planung nicht sichtbar
              </div>
            ) : null}
            {r.decidedAt ? (
              <div className={`mt-2 rounded-xl p-2.5 text-sm ${r.status === "APPROVED" ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-900"}`}>
                {r.status === "APPROVED" ? "Genehmigt" : "Abgelehnt"} von {r.decidedBy} am {dt(r.decidedAt)}
                {r.decisionComment ? <div className="mt-0.5">Begründung: {r.decisionComment}</div> : null}
              </div>
            ) : (
              <div className="mt-2 text-xs text-slate-500">Eingereicht am {dt(r.createdAt)} um {tm(r.createdAt)} · wartet auf Entscheidung</div>
            )}
          </article>
        ))}
      </section>
    </div>
  );
}

// ─────────────────────────────── Dienstanweisungen ───────────────────────────────

function DirectivesTab({ data, onDone }: { data: MyAreaData; onDone: (t: string, tone?: "ok" | "err") => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  async function confirm(id: string) {
    setBusy(id);
    const res = await fetch(`/api/directives/${id}/receipt`, { method: "POST" });
    setBusy(null);
    const b = (await res.json().catch(() => ({}))) as { readAt?: string; error?: string };
    if (!res.ok || !b.readAt) return onDone(b.error ?? "Bestätigung fehlgeschlagen", "err");
    onDone(`Quittiert am ${dt(b.readAt)} um ${tm(b.readAt)}`);
  }
  const sorted = [...data.directives].sort((a, b) => Number(Boolean(a.readAt)) - Number(Boolean(b.readAt)));
  if (sorted.length === 0) return <Card>Keine Dienstanweisungen für dich.</Card>;
  return (
    <div className="space-y-3">
      {sorted.map((d) => {
        const unread = d.requiresReceipt && !d.readAt;
        return (
          <article
            key={d.id}
            data-testid="directive"
            className={`rounded-2xl border-2 bg-white p-4 shadow-sm ${unread ? "border-red-300" : "border-slate-200"}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              {unread ? <span className="rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-bold text-white">UNGELESEN</span> : null}
              {d.priority !== "NORMAL" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                  <AlertTriangle className="size-3" /> {PRIORITY_LABELS[d.priority]}
                </span>
              ) : null}
            </div>
            <h3 className="mt-2 text-lg font-semibold text-slate-900">{d.title}</h3>
            <p className="mt-1 whitespace-pre-line text-base text-slate-700">{d.body}</p>
            <div className="mt-2 text-xs text-slate-500">
              {d.author} · {dt(d.createdAt)}
            </div>
            {d.readAt ? (
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800" data-testid="receipt">
                <CheckCircle2 className="size-5" /> Quittiert am {dt(d.readAt)} um {tm(d.readAt)}
              </div>
            ) : d.requiresReceipt ? (
              <button
                onClick={() => confirm(d.id)}
                disabled={busy !== null}
                className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-base font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {busy === d.id ? <Loader2 className="size-5 animate-spin" /> : <CheckCircle2 className="size-5" />}
                Gelesen & verstanden bestätigen
              </button>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600 shadow-sm">{children}</div>;
}

/** Schnellzugriff auf die Stempeluhr mit aktuellem Status */
function ClockTile({ clock }: { clock: NonNullable<MyAreaData["clock"]> }) {
  const [now, setNow] = useState<string | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date().toISOString());
    tick();
    const i = setInterval(tick, 30000);
    return () => clearInterval(i);
  }, []);
  const s = summarize(clock.events, now);
  const text =
    clock.state === "IN" ? `Im Dienst seit ${tm(clock.since!)}` : clock.state === "BREAK" ? `In Pause seit ${tm(clock.since!)}` : clock.state === "DONE" ? "Feierabend" : "Nicht eingestempelt";
  const dot = { OFF: "bg-slate-400", IN: "bg-emerald-500", BREAK: "bg-amber-500", DONE: "bg-slate-600" }[clock.state];
  return (
    <Link
      href="/zeiterfassung"
      data-testid="clock-tile"
      className="flex min-h-16 items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand-300 hover:bg-brand-50/40"
    >
      <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
        <Timer className="size-6" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-base font-semibold text-slate-900">Zeiterfassung</div>
        <div className="flex items-center gap-1.5 text-sm text-slate-600">
          <span className={`size-2 rounded-full ${dot}`} /> {text}
          {now && (clock.state === "IN" || clock.state === "BREAK" || clock.state === "DONE") ? <span className="tabular text-slate-500">· {fmtMinutes(s.workMin)}</span> : null}
        </div>
      </div>
      <span className="text-sm font-semibold text-brand-700">{clock.state === "OFF" || clock.state === "DONE" ? "Kommen" : "Stempeln"}</span>
      <ChevronRight className="size-5 text-slate-400" />
    </Link>
  );
}
