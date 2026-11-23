"use client";

import { useState } from "react";
import { AlertTriangle, BookmarkPlus, Loader2 } from "lucide-react";
import { formatIsoDay } from "@/lib/plan/params";
import type { PlanRoomDay } from "@/lib/plan/types";
import { Modal } from "./modal";

/** Saal-Konfiguration eines Tages als Vorlage speichern */
export function SaveTemplateDialog({ rd, onClose, onDone }: { rd: PlanRoomDay; onClose: () => void; onDone: (m: string) => void }) {
  const [name, setName] = useState(`${rd.roomName} – ${formatIsoDay(rd.date, { weekday: "long" })}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomScheduleId: rd.scheduleId, name }),
    });
    setBusy(false);
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return setError(body.error ?? `Fehler ${res.status}`);
    onDone(`Vorlage „${name}“ gespeichert`);
  }

  return (
    <Modal title="Als Vorlage speichern" subtitle={`${rd.roomName} · ${formatIsoDay(rd.date, { weekday: "long", day: "2-digit", month: "2-digit" })}`} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <p className="text-sm text-slate-600">
          Übernimmt OP-Zeit {rd.opStartLabel}–{rd.opEndLabel} und {rd.slots.length} Bedarf{rd.slots.length === 1 ? "" : "e"} mit ihren Dienstzeiten – ohne Personen.
        </p>
        <div>
          <label htmlFor="tpl-name" className="mb-1 block text-xs font-medium text-slate-600">
            Name der Vorlage
          </label>
          <input
            id="tpl-name"
            required
            minLength={3}
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
          />
        </div>
        {error ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div> : null}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <BookmarkPlus className="size-4" />}
            Speichern
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Bestätigung bei Warn-Regeln (z. B. nach Drag & Drop) */
export function ConfirmWarnings({
  title,
  warnings,
  onConfirm,
  onCancel,
}: {
  title: string;
  warnings: string[];
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      title={title}
      subtitle="Regel mit Wirkung „Warnen“ – Zuweisung ist mit Bestätigung möglich."
      onClose={onCancel}
      footer={
        <div className="flex justify-end gap-2">
          <button onClick={onCancel} className="rounded-md px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100">
            Abbrechen
          </button>
          <button onClick={onConfirm} className="rounded-md bg-amber-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-amber-700">
            Trotzdem zuweisen
          </button>
        </div>
      }
    >
      <ul className="space-y-1.5">
        {warnings.map((w) => (
          <li key={w} className="flex items-start gap-2 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" /> {w}
          </li>
        ))}
      </ul>
    </Modal>
  );
}
