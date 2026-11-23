"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Ban, Check, Lightbulb, Loader2, Trash2, UserPlus } from "lucide-react";
import { formatIsoDay } from "@/lib/plan/params";
import { PROFESSION_LABELS } from "@/lib/permissions";
import type { Candidate, CandidatesResponse, SuggestionsResponse } from "@/lib/plan/types";
import { Modal } from "./modal";
import { GapBadge, GROUP_STYLE } from "./slot-card";
import { NotesThread } from "./notes-thread";
import type { SlotContext } from "./shared";

type Props = {
  ctx: SlotContext;
  canEdit: boolean;
  publishedLabel: string | null;
  onClose: () => void;
  onDone: (message: string) => void;
  /** Dialog direkt mit Besetzungsvorschlägen öffnen */
  initialSuggest?: boolean;
  /** Nach neuem Hinweis (Plan neu laden, Dialog bleibt offen) */
  onNoteSent?: () => void;
};

type Source = "DIALOG" | "SUGGESTION";

const MATCH_UI: Record<Candidate["match"], { label: string; cls: string }> = {
  PASST: { label: "Passt", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  QUALI_FEHLT: { label: "Qualifikation fehlt", cls: "bg-red-50 text-red-700 ring-red-200" },
  BERUFSGRUPPE_FALSCH: { label: "Falsche Berufsgruppe", cls: "bg-red-50 text-red-700 ring-red-200" },
};

async function readError(res: Response) {
  try {
    return (await res.json()) as { error?: string; blocks?: string[]; warnings?: string[]; needsConfirmation?: boolean };
  } catch {
    return { error: `Fehler ${res.status}` };
  }
}

export function AssignDialog({ ctx, canEdit, publishedLabel, onClose, onDone, initialSuggest = false, onNoteSent }: Props) {
  const { slot } = ctx;
  const [data, setData] = useState<CandidatesResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ userId: string; name: string; warnings: string[]; source: Source } | null>(null);
  const [suggest, setSuggest] = useState<SuggestionsResponse | "loading" | null>(initialSuggest && !slot.assignee ? "loading" : null);

  async function loadSuggestions() {
    setSuggest("loading");
    const r = await fetch(`/api/demand-slots/${slot.id}/suggestions`);
    if (!r.ok) {
      setSuggest(null);
      return setError((await readError(r)).error ?? "Vorschläge konnten nicht berechnet werden");
    }
    setSuggest((await r.json()) as SuggestionsResponse);
  }

  useEffect(() => {
    if (!initialSuggest || slot.assignee) return;
    let alive = true;
    fetch(`/api/demand-slots/${slot.id}/suggestions`)
      .then(async (r) => (r.ok ? ((await r.json()) as SuggestionsResponse) : null))
      .then((d) => alive && setSuggest(d))
      .catch(() => alive && setSuggest(null));
    return () => {
      alive = false;
    };
  }, [initialSuggest, slot.id, slot.assignee]);

  useEffect(() => {
    if (slot.assignee) return;
    let alive = true;
    fetch(`/api/demand-slots/${slot.id}/candidates`)
      .then(async (r) => {
        if (!r.ok) throw new Error((await readError(r)).error ?? "Laden fehlgeschlagen");
        return (await r.json()) as CandidatesResponse;
      })
      .then((d) => alive && setData(d))
      .catch((e: Error) => alive && setLoadError(e.message));
    return () => {
      alive = false;
    };
  }, [slot.id, slot.assignee]);

  async function assign(c: { userId: string; name: string }, acceptWarnings = false, source: Source = "DIALOG") {
    setBusy(c.userId);
    setError(null);
    const res = await fetch("/api/assignments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ demandSlotId: slot.id, userId: c.userId, acceptWarnings, source }),
    });
    setBusy(null);
    if (res.ok) return onDone(`${c.name} zugewiesen${source === "SUGGESTION" ? " (Vorschlag übernommen)" : ""}`);
    const err = await readError(res);
    if (err.needsConfirmation && err.warnings) return setConfirm({ ...c, warnings: err.warnings, source });
    setError([err.error, ...(err.blocks ?? [])].filter(Boolean).join(" – "));
  }

  async function remove() {
    if (!slot.assignee) return;
    setBusy("remove");
    setError(null);
    const res = await fetch(`/api/assignments/${slot.assignee.assignmentId}`, { method: "DELETE" });
    setBusy(null);
    if (res.ok) return onDone(`Besetzung entfernt – ${ctx.roomName} ist jetzt eine Lücke`);
    setError((await readError(res)).error ?? "Entfernen fehlgeschlagen");
  }

  const header = (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span>{ctx.roomName}</span>·<span>{formatIsoDay(ctx.date, { weekday: "long", day: "2-digit", month: "2-digit" })}</span>·
      <span className="tabular font-medium text-slate-700">
        Dienst {slot.startLabel}–{slot.endLabel}
      </span>
    </div>
  );

  // ── Besetzter Slot: Details + Entfernen ──
  if (slot.assignee) {
    const a = slot.assignee;
    return (
      <Modal
        title="Besetzung"
        subtitle={header}
        onClose={onClose}
        footer={
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">Entfernen löscht nur die Zuweisung – der Bedarf bleibt als Lücke sichtbar.</span>
            {canEdit ? (
              <button
                onClick={remove}
                disabled={busy !== null}
                className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                Entfernen
              </button>
            ) : null}
          </div>
        }
      >
        <div className={`rounded-lg border border-l-4 border-slate-200 p-4 ${GROUP_STYLE[a.group].border}`}>
          <div className="text-base font-semibold text-slate-900">{a.name}</div>
          <div className="mt-1 text-sm text-slate-600">{PROFESSION_LABELS[a.group]}</div>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Bedarf</dt>
              <dd className="text-slate-800">
                {PROFESSION_LABELS[slot.requiredGroup]} · {slot.qualificationName ?? "ohne Vorgabe"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Qualifikation</dt>
              <dd className={a.qualMatch ? "text-emerald-700" : "font-medium text-red-700"}>
                {a.qualMatch ? "passt" : "passt nicht"}
              </dd>
            </div>
          </dl>
          {slot.change ? (
            <div className="mt-3 rounded bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
              {slot.change.kind === "new"
                ? `Bedarf neu seit ${publishedLabel ?? "Veröffentlichung"}`
                : `Geändert – in ${publishedLabel ?? "Veröffentlichung"}: ${slot.change.publishedName ?? "Lücke"}`}
            </div>
          ) : null}
        </div>
        {canEdit ? <NotesThread slotId={slot.id} targetUserId={a.userId} targetName={a.name} onSent={onNoteSent ?? (() => undefined)} /> : null}
        {!canEdit ? <ReadOnlyNote /> : null}
        {error ? <ErrorBox text={error} /> : null}
      </Modal>
    );
  }

  // ── Lücke: Kandidaten nach Qualifikations-Passung ──
  const candidates = data?.candidates ?? [];
  const fitting = candidates.filter((c) => c.match === "PASST");
  const other = candidates.filter((c) => c.match !== "PASST");

  return (
    <Modal
      title="Lücke besetzen"
      subtitle={header}
      onClose={onClose}
      footer={
        data?.unresolvedRules.length ? (
          <p className="text-xs text-violet-700">
            Nicht geprüft, weil ungeklärt: {data.unresolvedRules.join(", ")}.
          </p>
        ) : undefined
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border-2 border-dashed border-red-300 bg-red-50 px-3 py-2 text-sm">
        <GapBadge />
        <span className="font-medium text-red-900">{PROFESSION_LABELS[slot.requiredGroup]}</span>
        <span className="text-red-800">· {slot.qualificationName ?? "ohne Qualifikationsvorgabe"}</span>
        {canEdit ? (
          <button
            onClick={loadSuggestions}
            disabled={suggest === "loading"}
            className="ml-auto inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
          >
            {suggest === "loading" ? <Loader2 className="size-3.5 animate-spin" /> : <Lightbulb className="size-3.5" />}
            Vorschlag
          </button>
        ) : null}
      </div>

      {suggest && suggest !== "loading" ? (
        <section className="mb-5 rounded-lg border border-amber-200 bg-amber-50/50 p-3" aria-label="Besetzungsvorschläge">
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-amber-900">
            <Lightbulb className="size-4" /> Vorschläge ({suggest.suggestions.length})
          </h3>
          {suggest.note ? <p className="mb-2 text-xs text-amber-800">{suggest.note}</p> : null}
          <ol className="space-y-2">
            {suggest.suggestions.map((s, i) => (
              <li key={s.userId} className="rounded-md border border-amber-200 bg-white p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900">
                      <span className="mr-1.5 inline-flex size-5 items-center justify-center rounded-full bg-amber-500 text-[11px] text-white">{i + 1}</span>
                      {s.name}
                    </div>
                    <ul className="mt-1.5 space-y-0.5 text-xs text-slate-700">
                      {s.reasons.map((r) => (
                        <li key={r} className={`flex gap-1.5 ${r.startsWith("Hinweis") ? "text-violet-700" : ""}`}>
                          <span aria-hidden>{r.startsWith("Hinweis") ? "ℹ" : "•"}</span>
                          {r}
                        </li>
                      ))}
                      {s.warnings.map((w) => (
                        <li key={w} className="flex gap-1.5 text-amber-800">
                          <AlertTriangle className="mt-px size-3 shrink-0" /> {w}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <button
                    onClick={() => assign(s, false, "SUGGESTION")}
                    disabled={busy !== null}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1.5 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-60"
                  >
                    {busy === s.userId ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                    Übernehmen
                  </button>
                </div>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {!canEdit ? <ReadOnlyNote /> : null}
      {error ? <ErrorBox text={error} /> : null}

      {confirm ? (
        <div className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
          <div className="flex items-center gap-1.5 font-medium text-amber-900">
            <AlertTriangle className="size-4" /> {confirm.name} trotz Warnung zuweisen?
          </div>
          <ul className="mt-1 list-disc pl-6 text-amber-800">
            {confirm.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          <div className="mt-2 flex gap-2">
            <button
              onClick={() => {
                const c = confirm;
                setConfirm(null);
                void assign(c, true, c.source);
              }}
              className="rounded-md bg-amber-600 px-3 py-1 text-sm font-medium text-white hover:bg-amber-700"
            >
              Trotzdem zuweisen
            </button>
            <button onClick={() => setConfirm(null)} className="rounded-md px-3 py-1 text-sm text-slate-600 hover:bg-amber-100">
              Abbrechen
            </button>
          </div>
        </div>
      ) : null}

      {loadError ? <ErrorBox text={loadError} /> : null}
      {!data && !loadError ? (
        <div className="flex items-center gap-2 py-6 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Kandidaten werden geprüft …
        </div>
      ) : null}

      {data ? (
        <div className="space-y-5">
          <CandidateList title={`Passend (${fitting.length})`} items={fitting} canEdit={canEdit} busy={busy} onAssign={assign} />
          <CandidateList title={`Nicht passend (${other.length})`} items={other} canEdit={canEdit} busy={busy} onAssign={assign} muted />
        </div>
      ) : null}
    </Modal>
  );
}

function CandidateList({
  title,
  items,
  canEdit,
  busy,
  onAssign,
  muted = false,
}: {
  title: string;
  items: Candidate[];
  canEdit: boolean;
  busy: string | null;
  onAssign: (c: { userId: string; name: string }) => void;
  muted?: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      <ul className="space-y-2">
        {items.map((c) => {
          const blocked = c.blocks.length > 0;
          return (
            <li
              key={c.userId}
              className={`flex items-start gap-3 rounded-lg border p-3 ${
                c.match === "PASST" && !blocked
                  ? c.warnings.length
                    ? "border-amber-200 bg-amber-50/40"
                    : "border-emerald-200 bg-emerald-50/40"
                  : "border-slate-200 bg-slate-50/60"
              } ${muted ? "opacity-90" : ""}`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`font-medium ${blocked ? "text-slate-500" : "text-slate-900"}`}>{c.name}</span>
                  <span className={`rounded px-1.5 py-px text-[11px] font-medium ring-1 ring-inset ${MATCH_UI[c.match].cls}`}>
                    {c.match === "PASST" ? <Check className="mr-0.5 inline size-3" /> : null}
                    {MATCH_UI[c.match].label}
                  </span>
                  <span className="flex items-center gap-1 text-xs text-slate-500">
                    <span className={`size-1.5 rounded-full ${GROUP_STYLE[c.group].dot}`} />
                    {PROFESSION_LABELS[c.group]}
                  </span>
                </div>
                {c.qualifications.length ? (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {c.qualifications.map((q) => (
                      <span key={q} className="rounded bg-white px-1.5 text-[11px] text-slate-600 ring-1 ring-slate-200">
                        {q}
                      </span>
                    ))}
                  </div>
                ) : null}
                {c.sameDayShifts.length ? <div className="mt-1 text-xs text-slate-500">Am selben Tag: {c.sameDayShifts.join(", ")}</div> : null}
                {c.blocks.map((b) => (
                  <div key={b} className="mt-1 flex items-center gap-1 text-xs font-medium text-red-700">
                    <Ban className="size-3" /> {b}
                  </div>
                ))}
                {c.warnings.map((w) => (
                  <div key={w} className="mt-1 flex items-center gap-1 text-xs text-amber-800">
                    <AlertTriangle className="size-3" /> {w}
                  </div>
                ))}
              </div>
              {canEdit ? (
                <button
                  onClick={() => onAssign(c)}
                  disabled={blocked || busy !== null}
                  title={blocked ? "Durch Regel gesperrt" : "Zuweisen"}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md bg-brand-600 px-2.5 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  {busy === c.userId ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />}
                  Zuweisen
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ReadOnlyNote() {
  return (
    <div className="mb-3 rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
      Nur Ansicht – der aktiven Demo-Rolle fehlt das Recht „Entwurf bearbeiten“.
    </div>
  );
}

function ErrorBox({ text }: { text: string }) {
  return <div className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{text}</div>;
}
