"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BADGES_EVENT } from "@/components/sidebar";
import { AlertTriangle, Check, ChevronDown, ClipboardList, Loader2, Lock, Megaphone, Plus, ShieldCheck, X } from "lucide-react";
import { Modal } from "@/components/plan/modal";
import { AVAILABILITY_LABELS, PRIORITY_LABELS, REQUEST_STATUS_LABELS, REQUEST_TYPE_LABELS } from "@/lib/staff";

type Req = {
  id: string;
  type: keyof typeof REQUEST_TYPE_LABELS;
  status: keyof typeof REQUEST_STATUS_LABELS;
  own: boolean;
  user: string;
  group: string;
  dateFrom: string;
  dateTo: string;
  note: string | null;
  requestedStatus: keyof typeof AVAILABILITY_LABELS | null;
  slot: string | null;
  swapWith: string | null;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  decisionComment: string | null;
  affected: string[];
};

export type DispositionData = {
  canDecide: boolean;
  canDirect: boolean;
  pending: Req[];
  decided: Req[];
  directives: {
    id: string;
    title: string;
    body: string;
    priority: keyof typeof PRIORITY_LABELS;
    requiresReceipt: boolean;
    createdAt: string;
    author: string;
    target: string;
    readers: { name: string; readAt: string }[];
    open: string[];
  }[];
  locations: { id: string; name: string }[];
};

const dt = (iso: string) => new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));
const dtt = (iso: string) =>
  new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const period = (r: Req) => (r.dateFrom === r.dateTo ? dt(r.dateFrom) : `${dt(r.dateFrom)} – ${dt(r.dateTo)}`);

export function DispositionBoard({ data, initialTab }: { data: DispositionData; initialTab: "antraege" | "anweisungen" }) {
  const [tab, setTab] = useState(initialTab);
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [newDirective, setNewDirective] = useState(false);
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);
  const done = (text: string, tone: "ok" | "err" = "ok") => {
    setToast({ text, tone });
    if (tone === "ok") {
      startTransition(() => router.refresh());
      window.dispatchEvent(new Event(BADGES_EVENT));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-sm" role="tablist">
          {data.canDecide ? (
            <button
              role="tab"
              aria-selected={tab === "antraege"}
              onClick={() => setTab("antraege")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm ${tab === "antraege" ? "bg-brand-600 font-medium text-white" : "text-slate-600 hover:bg-slate-50"}`}
            >
              <ClipboardList className="size-4" /> Offene Anträge
              {data.pending.length ? <span className="rounded-full bg-red-600 px-1.5 text-xs font-bold text-white">{data.pending.length}</span> : null}
            </button>
          ) : null}
          <button
            role="tab"
            aria-selected={tab === "anweisungen"}
            onClick={() => setTab("anweisungen")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm ${tab === "anweisungen" ? "bg-brand-600 font-medium text-white" : "text-slate-600 hover:bg-slate-50"}`}
          >
            <Megaphone className="size-4" /> Dienstanweisungen
          </button>
        </div>
        {pending ? <Loader2 className="size-4 animate-spin text-slate-400" /> : null}
        {tab === "anweisungen" && data.canDirect ? (
          <button
            onClick={() => setNewDirective(true)}
            className="ml-auto inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-brand-700"
          >
            <Plus className="size-4" /> Neue Dienstanweisung
          </button>
        ) : null}
      </div>

      {tab === "antraege" ? <RequestsPanel data={data} onDone={done} /> : <DirectivesPanel data={data} />}

      {newDirective ? (
        <NewDirectiveDialog
          locations={data.locations}
          onClose={() => setNewDirective(false)}
          onDone={(m) => {
            setNewDirective(false);
            done(m);
          }}
        />
      ) : null}

      {toast ? (
        <div role="status" className={`pointer-events-none fixed right-6 bottom-6 z-[60] max-w-md rounded-lg px-4 py-2.5 text-sm text-white shadow-lg ${toast.tone === "ok" ? "bg-slate-900" : "bg-red-700"}`}>
          {toast.text}
        </div>
      ) : null}
    </div>
  );
}

// ─────────────────────────────── Anträge ───────────────────────────────

function RequestsPanel({ data, onDone }: { data: DispositionData; onDone: (t: string, tone?: "ok" | "err") => void }) {
  return (
    <div className="space-y-6">
      <div className="flex gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-600">
        <Lock className="mt-0.5 size-4 shrink-0 text-slate-400" />
        Datenschutz: Bei Abwesenheiten werden nur Art und Zeitraum gezeigt. Vertrauliche Gründe sind getrennt gespeichert und in der Planung nicht abrufbar.
      </div>
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-800">Offen ({data.pending.length})</h2>
        {data.pending.length === 0 ? <p className="text-sm text-slate-500">Keine offenen Anträge.</p> : null}
        {data.pending.map((r) => (
          <PendingCard key={r.id} r={r} onDone={onDone} />
        ))}
      </section>
      {data.decided.length ? (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-800">Zuletzt entschieden</h2>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
            {data.decided.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                <StatusBadge status={r.status} />
                <span className="font-medium text-slate-800">{r.user}</span>
                <span className="text-slate-600">
                  {REQUEST_TYPE_LABELS[r.type]} · {r.slot ?? period(r)}
                </span>
                <span className="ml-auto text-xs text-slate-500">
                  {r.decidedBy} · {r.decidedAt ? dtt(r.decidedAt) : ""}
                  {r.decisionComment ? ` · „${r.decisionComment}“` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function StatusBadge({ status }: { status: Req["status"] }) {
  const cls = { PENDING: "bg-amber-50 text-amber-800 ring-amber-200", APPROVED: "bg-emerald-50 text-emerald-700 ring-emerald-200", REJECTED: "bg-red-50 text-red-700 ring-red-200" }[status];
  return <span className={`rounded px-1.5 py-0.5 text-[11px] font-bold ring-1 ${cls}`}>{REQUEST_STATUS_LABELS[status]}</span>;
}

function PendingCard({ r, onDone }: { r: Req; onDone: (t: string, tone?: "ok" | "err") => void }) {
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[] | null>(null);

  async function decide(decision: "APPROVE" | "REJECT", acceptWarnings = false) {
    setBusy(decision);
    const res = await fetch(`/api/requests/${r.id}/decide`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, comment, acceptWarnings }),
    });
    setBusy(null);
    const b = (await res.json().catch(() => ({}))) as { error?: string; effect?: string | null; blocks?: string[]; warnings?: string[]; needsConfirmation?: boolean };
    if (b.needsConfirmation && b.warnings) return setWarnings(b.warnings);
    if (!res.ok) return onDone([b.error, ...(b.blocks ?? [])].filter(Boolean).join(" – "), "err");
    onDone(decision === "APPROVE" ? `Genehmigt: ${r.user} – ${b.effect ?? ""}` : `Abgelehnt: ${r.user}`);
  }

  return (
    <article className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm" data-testid="pending-request">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={r.status} />
            <span className="font-semibold text-slate-900">{REQUEST_TYPE_LABELS[r.type]}</span>
            <span className="text-sm text-slate-600">
              · {r.user} ({r.group})
            </span>
          </div>
          <div className="mt-1 text-sm text-slate-700">
            {r.type === "SWAP" ? (
              <>
                Dienst: <strong>{r.slot}</strong> · Tauschpartner: {r.swapWith ?? "offen (Dienst wird zur Lücke)"}
              </>
            ) : (
              <>
                Zeitraum: <strong>{period(r)}</strong>
                {r.requestedStatus && r.type === "AVAILABILITY" ? ` · ${AVAILABILITY_LABELS[r.requestedStatus]}` : ""}
              </>
            )}
          </div>
          {r.note ? <div className="mt-1 text-sm text-slate-600">Notiz: „{r.note}“</div> : null}
          {r.affected.length ? (
            <div className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <span className="font-semibold">Im aktuellen Stand eingeteilt:</span> {r.affected.join(" · ")} – bei Genehmigung erscheint ein Konflikt als Warnung in
              der Plan-Prüfung.
            </div>
          ) : null}
        </div>
        <span className="text-xs text-slate-500">eingereicht {dtt(r.createdAt)}</span>
      </div>

      {r.own ? (
        <p className="mt-3 text-xs text-slate-500">Eigener Antrag – entscheidet eine andere berechtigte Person (Vier-Augen-Prinzip).</p>
      ) : (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div className="min-w-56 flex-1">
            <label htmlFor={`c-${r.id}`} className="mb-1 block text-xs font-medium text-slate-600">
              Kommentar / Begründung (optional, für die Person sichtbar)
            </label>
            <input
              id={`c-${r.id}`}
              value={comment}
              maxLength={500}
              onChange={(e) => setComment(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
          </div>
          <button
            onClick={() => decide("APPROVE")}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {busy === "APPROVE" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Genehmigen
          </button>
          <button
            onClick={() => decide("REJECT")}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
          >
            {busy === "REJECT" ? <Loader2 className="size-4 animate-spin" /> : <X className="size-4" />} Ablehnen
          </button>
        </div>
      )}

      {warnings ? (
        <div className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
          <div className="flex items-center gap-1.5 font-medium text-amber-900">
            <AlertTriangle className="size-4" /> Tausch trotz Warnung durchführen?
          </div>
          <ul className="mt-1 list-disc pl-6 text-amber-800">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          <div className="mt-2 flex gap-2">
            <button
              onClick={() => {
                setWarnings(null);
                void decide("APPROVE", true);
              }}
              className="rounded-md bg-amber-600 px-3 py-1 text-sm font-medium text-white"
            >
              Trotzdem genehmigen
            </button>
            <button onClick={() => setWarnings(null)} className="rounded-md px-3 py-1 text-sm text-slate-600 hover:bg-amber-100">
              Abbrechen
            </button>
          </div>
        </div>
      ) : null}
    </article>
  );
}

// ─────────────────────────────── Dienstanweisungen ───────────────────────────────

function DirectivesPanel({ data }: { data: DispositionData }) {
  if (data.directives.length === 0) return <p className="text-sm text-slate-500">Noch keine Dienstanweisungen.</p>;
  return (
    <div className="space-y-3">
      {data.directives.map((d) => {
        const total = d.readers.length + d.open.length;
        const pct = total ? Math.round((d.readers.length / total) * 100) : 0;
        return (
          <article key={d.id} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm" data-testid="directive-status">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold text-slate-900">{d.title}</h3>
                  {d.priority !== "NORMAL" ? (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">{PRIORITY_LABELS[d.priority]}</span>
                  ) : null}
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">Zielgruppe: {d.target}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-slate-600">{d.body}</p>
                <div className="mt-1 text-xs text-slate-500">
                  {d.author} · {dtt(d.createdAt)}
                </div>
              </div>
              {d.requiresReceipt ? (
                <div className="w-48 shrink-0">
                  <div className={`tabular text-right text-sm font-semibold ${d.open.length ? "text-amber-700" : "text-emerald-700"}`} data-testid="read-count">
                    {d.readers.length} von {total} gelesen
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className={`h-full ${d.open.length ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              ) : (
                <span className="text-xs text-slate-500">ohne Lesebestätigung</span>
              )}
            </div>
            {d.requiresReceipt ? (
              <details className="group mt-3">
                <summary className="flex cursor-pointer list-none items-center gap-1 text-sm text-brand-600 [&::-webkit-details-marker]:hidden">
                  <ChevronDown className="size-4 transition group-open:rotate-180" /> Wer hat quittiert?
                </summary>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <ShieldCheck className="size-3.5" /> Quittiert ({d.readers.length})
                    </div>
                    <ul className="space-y-1 text-sm">
                      {d.readers.map((r) => (
                        <li key={r.name} className="flex justify-between gap-2 rounded bg-emerald-50 px-2 py-1">
                          <span className="text-slate-800">{r.name}</span>
                          <span className="tabular text-xs text-slate-500">{dtt(r.readAt)}</span>
                        </li>
                      ))}
                      {d.readers.length === 0 ? <li className="text-xs text-slate-400">noch niemand</li> : null}
                    </ul>
                  </div>
                  <div>
                    <div className="mb-1 text-xs font-semibold text-amber-700">Offen ({d.open.length})</div>
                    <ul className="space-y-1 text-sm">
                      {d.open.map((n) => (
                        <li key={n} className="rounded bg-amber-50 px-2 py-1 text-slate-800">
                          {n}
                        </li>
                      ))}
                      {d.open.length === 0 ? <li className="text-xs text-slate-400">alle gelesen</li> : null}
                    </ul>
                  </div>
                </div>
              </details>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}

function NewDirectiveDialog({ locations, onClose, onDone }: { locations: { id: string; name: string }[]; onClose: () => void; onDone: (m: string) => void }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [priority, setPriority] = useState("NORMAL");
  const [targetKind, setTargetKind] = useState<"ALL" | "GROUP" | "LOCATION">("GROUP");
  const [targetGroup, setTargetGroup] = useState("PFLEGE");
  const [targetLocationId, setTargetLocationId] = useState(locations[0]?.id ?? "");
  const [requiresReceipt, setRequiresReceipt] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = "w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/directives", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, body, priority, targetKind, targetGroup, targetLocationId, requiresReceipt }),
    });
    setBusy(false);
    const b = (await res.json().catch(() => ({}))) as { error?: string; audience?: number };
    if (!res.ok) return setError(b.error ?? `Fehler ${res.status}`);
    onDone(`Dienstanweisung „${title}“ an ${b.audience} Person(en) verteilt`);
  }

  return (
    <Modal title="Neue Dienstanweisung" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="d-title" className="mb-1 block text-xs font-medium text-slate-600">
            Titel
          </label>
          <input id="d-title" required minLength={3} maxLength={120} className={field} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div>
          <label htmlFor="d-body" className="mb-1 block text-xs font-medium text-slate-600">
            Text
          </label>
          <textarea id="d-body" required minLength={3} rows={5} className={field} value={body} onChange={(e) => setBody(e.target.value)} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="d-prio" className="mb-1 block text-xs font-medium text-slate-600">
              Priorität
            </label>
            <select id="d-prio" className={field} value={priority} onChange={(e) => setPriority(e.target.value)}>
              {Object.entries(PRIORITY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="d-target" className="mb-1 block text-xs font-medium text-slate-600">
              Zielgruppe
            </label>
            <select id="d-target" className={field} value={targetKind} onChange={(e) => setTargetKind(e.target.value as "ALL" | "GROUP" | "LOCATION")}>
              <option value="ALL">Alle Mitarbeitenden</option>
              <option value="GROUP">Berufsgruppe</option>
              <option value="LOCATION">Standort</option>
            </select>
          </div>
          {targetKind === "GROUP" ? (
            <div className="sm:col-span-2">
              <label htmlFor="d-group" className="mb-1 block text-xs font-medium text-slate-600">
                Berufsgruppe
              </label>
              <select id="d-group" className={field} value={targetGroup} onChange={(e) => setTargetGroup(e.target.value)}>
                <option value="PFLEGE">Pflege (PFLEGE)</option>
                <option value="ARZT">Ärztlicher Dienst (ARZT)</option>
                <option value="VERWALTUNG">Verwaltung (VERWALTUNG)</option>
              </select>
            </div>
          ) : null}
          {targetKind === "LOCATION" ? (
            <div className="sm:col-span-2">
              <label htmlFor="d-loc" className="mb-1 block text-xs font-medium text-slate-600">
                Standort (Stammstandort der Personen)
              </label>
              <select id="d-loc" className={field} value={targetLocationId} onChange={(e) => setTargetLocationId(e.target.value)}>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={requiresReceipt} onChange={(e) => setRequiresReceipt(e.target.checked)} className="size-4" />
          Lesebestätigung erforderlich
        </label>
        {error ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div> : null}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100">
            Abbrechen
          </button>
          <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Megaphone className="size-4" />} Verteilen
          </button>
        </div>
      </form>
    </Modal>
  );
}
