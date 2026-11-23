"use client";

import { useState } from "react";
import { Ban, CircleHelp, Loader2, Send, TriangleAlert } from "lucide-react";
import type { PlanCheck, VersionStatus } from "@/lib/plan/types";
import { Modal } from "./modal";

type Props = { status: VersionStatus; check: PlanCheck; onClose: () => void; onDone: (message: string) => void };

/** Bestätigung vor der Veröffentlichung: Änderungen ggü. letzter Version, Hinweise, optionaler Kommentar */
export function PublishDialog({ status, check, onClose, onDone }: Props) {
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const blocked = check.blocks.length > 0;

  async function publish() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/plan-versions/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weekStart: status.weekStart, comment }),
    });
    setBusy(false);
    const body = (await res.json().catch(() => ({}))) as { label?: string; summary?: string; error?: string };
    if (!res.ok) return setError(body.error ?? `Fehler ${res.status}`);
    onDone(`${body.label} veröffentlicht – für Mitarbeitende sichtbar (${body.summary})`);
  }

  return (
    <Modal
      title={`Plan als ${status.nextLabel} veröffentlichen`}
      subtitle="Die Version wird eingefroren und ist danach für Mitarbeitende verbindlich."
      onClose={onClose}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button onClick={onClose} className="rounded-md px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100">
            Abbrechen
          </button>
          <button
            onClick={publish}
            disabled={busy || blocked}
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            {status.nextLabel} veröffentlichen
          </button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        <div className="rounded-lg border border-slate-200 p-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Änderungen gegenüber {status.published?.label ?? "– (erste Veröffentlichung)"}
          </div>
          <div className="mt-1 text-base font-medium text-slate-900">{status.changes.text}</div>
        </div>

        {blocked ? (
          <div className="flex gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-red-800">
            <Ban className="mt-0.5 size-4 shrink-0" />
            <div>
              <div className="font-semibold">{check.blocks.length} Sperre(n) – Veröffentlichung nicht möglich</div>
              <ul className="mt-1 list-disc pl-5 text-xs">
                {check.blocks.slice(0, 5).map((b) => (
                  <li key={b.id}>{b.message}</li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}
        {check.warnings.length ? (
          <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            <div>
              <div className="font-semibold">{check.warnings.length} Warnung(en) – Veröffentlichung mit Hinweis</div>
              <ul className="mt-1 list-disc pl-5 text-xs">
                {check.warnings.slice(0, 5).map((w) => (
                  <li key={w.id}>{w.message}</li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}
        {check.gaps.length ? (
          <p className="text-xs text-slate-600">
            {check.gaps.length} Bedarf{check.gaps.length === 1 ? " ist" : "e sind"} unbesetzt und werden als Lücke veröffentlicht.
          </p>
        ) : null}
        {check.unresolved.length ? (
          <p className="flex items-start gap-1.5 text-xs text-violet-700">
            <CircleHelp className="mt-px size-3.5 shrink-0" />
            Nicht geprüft, weil ungeklärt: {check.unresolved.map((r) => r.name).join(", ")}.
          </p>
        ) : null}

        <div>
          <label htmlFor="pub-comment" className="mb-1 block text-xs font-medium text-slate-600">
            Versions-Kommentar (optional)
          </label>
          <textarea
            id="pub-comment"
            rows={3}
            maxLength={500}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="z. B. Umplanung OP 3 nach Rücksprache"
            className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
          />
        </div>
        {error ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-800">{error}</div> : null}
      </div>
    </Modal>
  );
}
