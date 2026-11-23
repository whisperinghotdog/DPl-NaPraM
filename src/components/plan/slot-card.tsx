"use client";

import { AlertTriangle, Check, CircleSlash } from "lucide-react";
import { PROFESSION_LABELS } from "@/lib/permissions";
import type { PlanSlot, ProfessionGroupKey } from "@/lib/plan/types";

export const GROUP_STYLE: Record<ProfessionGroupKey, { dot: string; bar: string; border: string; text: string }> = {
  PFLEGE: { dot: "bg-sky-500", bar: "bg-sky-100 border-sky-400", border: "border-l-sky-500", text: "text-sky-800" },
  ARZT: { dot: "bg-indigo-500", bar: "bg-indigo-100 border-indigo-400", border: "border-l-indigo-500", text: "text-indigo-800" },
  VERWALTUNG: { dot: "bg-slate-400", bar: "bg-slate-100 border-slate-300", border: "border-l-slate-400", text: "text-slate-700" },
};

export function GapBadge() {
  return (
    <span className="inline-flex items-center rounded bg-red-600 px-1.5 py-px text-[10px] font-bold uppercase tracking-wider text-white">
      Lücke
    </span>
  );
}

export function ChangeNote({ slot, publishedLabel }: { slot: PlanSlot; publishedLabel: string | null }) {
  if (!slot.change) return null;
  if (slot.change.kind === "new") {
    return <div className="mt-0.5 text-[11px] font-medium text-amber-700">neu seit {publishedLabel ?? "Veröffentlichung"}</div>;
  }
  return (
    <div className="mt-0.5 text-[11px] text-amber-700">
      {publishedLabel ?? "Veröffentlicht"}: {slot.change.publishedName ?? "Lücke"}
    </div>
  );
}

type Props = {
  slot: PlanSlot;
  publishedLabel: string | null;
  dimAssigned: boolean;
  onOpen: () => void;
  showTime?: boolean;
};

/** Bedarfs-Slot: Lücke (gestrichelt rot) oder Besetzung (Name, Berufsgruppe, Qualifikations-Match, Dienstzeit) */
export function SlotCard({ slot, publishedLabel, dimAssigned, onOpen, showTime = true }: Props) {
  const g = GROUP_STYLE[slot.requiredGroup];
  const changed = Boolean(slot.change);

  if (!slot.assignee) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className={`w-full rounded-md border-2 border-dashed border-red-400 bg-red-50 px-2 py-1.5 text-left text-xs transition hover:border-red-500 hover:bg-red-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300 ${
          changed ? "outline outline-2 outline-offset-1 outline-amber-400" : ""
        }`}
      >
        <div className="flex items-center justify-between gap-1">
          <GapBadge />
          {showTime ? (
            <span className="tabular font-medium text-red-800">
              {slot.startLabel}–{slot.endLabel}
            </span>
          ) : null}
        </div>
        <div className="mt-1 font-medium text-red-900">{PROFESSION_LABELS[slot.requiredGroup]}</div>
        <div className="text-red-800/80">{slot.qualificationName ?? "ohne Qualifikationsvorgabe"}</div>
        <ChangeNote slot={slot} publishedLabel={publishedLabel} />
      </button>
    );
  }

  const a = slot.assignee;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`w-full rounded-md border border-l-4 border-slate-200 bg-white px-2 py-1.5 text-left text-xs transition hover:border-slate-300 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-100 ${g.border} ${
        changed ? "outline outline-2 outline-offset-1 outline-amber-400" : ""
      } ${dimAssigned ? "opacity-35 hover:opacity-100" : ""}`}
    >
      <div className="flex items-start justify-between gap-1">
        <span className="font-semibold text-slate-800">{a.name}</span>
        {a.qualMatch ? (
          <Check className="mt-px size-3.5 shrink-0 text-emerald-600" aria-label="Qualifikation passt" />
        ) : (
          <AlertTriangle className="mt-px size-3.5 shrink-0 text-red-600" aria-label="Qualifikation passt nicht" />
        )}
      </div>
      <div className="mt-0.5 flex items-center gap-1 text-slate-500">
        <span className={`size-1.5 rounded-full ${GROUP_STYLE[a.group].dot}`} />
        {PROFESSION_LABELS[a.group]}
        {showTime ? (
          <span className="tabular ml-auto text-slate-600">
            {slot.startLabel}–{slot.endLabel}
          </span>
        ) : null}
      </div>
      <div className={`mt-0.5 ${a.qualMatch ? "text-slate-500" : "font-medium text-red-700"}`}>
        {slot.qualificationName ? (
          <>
            {a.qualMatch ? "" : <CircleSlash className="mr-0.5 inline size-3" aria-hidden />}
            {slot.qualificationName}
          </>
        ) : (
          slot.label
        )}
      </div>
      <ChangeNote slot={slot} publishedLabel={publishedLabel} />
    </button>
  );
}
