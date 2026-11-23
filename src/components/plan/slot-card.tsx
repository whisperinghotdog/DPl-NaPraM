"use client";

import { useState, type DragEvent } from "react";
import { AlertTriangle, Check, CircleSlash, GripVertical, Lightbulb, MessageSquare } from "lucide-react";
import { PROFESSION_LABELS } from "@/lib/permissions";
import type { PlanSlot, ProfessionGroupKey } from "@/lib/plan/types";

export const GROUP_STYLE: Record<ProfessionGroupKey, { dot: string; bar: string; border: string; text: string }> = {
  PFLEGE: { dot: "bg-sky-500", bar: "bg-sky-100 border-sky-400", border: "border-l-sky-500", text: "text-sky-800" },
  ARZT: { dot: "bg-indigo-500", bar: "bg-indigo-100 border-indigo-400", border: "border-l-indigo-500", text: "text-indigo-800" },
  VERWALTUNG: { dot: "bg-slate-400", bar: "bg-slate-100 border-slate-300", border: "border-l-slate-400", text: "text-slate-700" },
};

/** MIME-Typ für Drag & Drop innerhalb der Planungsoberfläche */
export const DND_TYPE = "application/x-napram-plan";

export type DragPayload =
  | { kind: "person"; userId: string; name: string }
  | { kind: "move"; assignmentId: string; userId: string; name: string; fromSlotId: string };

export function readDragPayload(e: DragEvent): DragPayload | null {
  try {
    const raw = e.dataTransfer.getData(DND_TYPE);
    return raw ? (JSON.parse(raw) as DragPayload) : null;
  } catch {
    return null;
  }
}

export type DndHandlers = {
  enabled: boolean;
  onDrop: (slot: PlanSlot, payload: DragPayload) => void;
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
  onSuggest?: () => void;
  dnd?: DndHandlers;
  showTime?: boolean;
};

/**
 * Bedarfs-Slot: Lücke (gestrichelt rot, Drop-Ziel, „Vorschlag“) oder Besetzung
 * (Name, Berufsgruppe, Qualifikations-Match, Dienstzeit; ziehbar zum Umbesetzen).
 * Die äußere ID dient als Sprungmarke aus dem Prüfbericht.
 */
export function SlotCard({ slot, publishedLabel, dimAssigned, onOpen, onSuggest, dnd, showTime = true }: Props) {
  const [over, setOver] = useState(false);
  const g = GROUP_STYLE[slot.requiredGroup];
  const changed = Boolean(slot.change);
  const changedCls = changed ? "outline outline-2 outline-offset-1 outline-amber-400" : "";

  if (!slot.assignee) {
    const dropProps = dnd?.enabled
      ? {
          onDragOver: (e: DragEvent) => {
            if (!e.dataTransfer.types.includes(DND_TYPE)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            if (!over) setOver(true);
          },
          onDragLeave: () => setOver(false),
          onDrop: (e: DragEvent) => {
            e.preventDefault();
            setOver(false);
            const p = readDragPayload(e);
            if (p) dnd.onDrop(slot, p);
          },
        }
      : {};
    return (
      <div id={`slot-${slot.id}`} className="plan-slot scroll-mt-40 rounded-md" {...dropProps}>
        <button
          type="button"
          onClick={onOpen}
          className={`w-full rounded-md border-2 border-dashed px-2 py-1.5 text-left text-xs transition focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300 ${
            over ? "scale-[1.02] border-emerald-500 bg-emerald-50 shadow-md" : "border-red-400 bg-red-50 hover:border-red-500 hover:bg-red-100"
          } ${changedCls}`}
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
          {over ? <div className="mt-0.5 text-[11px] font-semibold text-emerald-700">Hier ablegen</div> : null}
          <ChangeNote slot={slot} publishedLabel={publishedLabel} />
        </button>
        {onSuggest ? (
          <button
            type="button"
            onClick={onSuggest}
            className="mt-1 inline-flex w-full items-center justify-center gap-1 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
          >
            <Lightbulb className="size-3" /> Vorschlag
          </button>
        ) : null}
      </div>
    );
  }

  const a = slot.assignee;
  const draggable = Boolean(dnd?.enabled);
  return (
    <div id={`slot-${slot.id}`} className="plan-slot scroll-mt-40 rounded-md">
      <button
        type="button"
        onClick={onOpen}
        draggable={draggable}
        onDragStart={(e) => {
          const payload: DragPayload = { kind: "move", assignmentId: a.assignmentId, userId: a.userId, name: a.name, fromSlotId: slot.id };
          e.dataTransfer.setData(DND_TYPE, JSON.stringify(payload));
          e.dataTransfer.effectAllowed = "move";
        }}
        className={`group w-full rounded-md border border-l-4 border-slate-200 bg-white px-2 py-1.5 text-left text-xs transition hover:border-slate-300 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-100 ${g.border} ${changedCls} ${
          dimAssigned ? "opacity-35 hover:opacity-100" : ""
        } ${draggable ? "cursor-grab active:cursor-grabbing" : ""}`}
        title={draggable ? "Klicken für Details · Ziehen zum Umbesetzen" : undefined}
      >
        <div className="flex items-start justify-between gap-1">
          <span className="flex items-center gap-0.5 font-semibold text-slate-800">
            {draggable ? <GripVertical className="-ml-1 size-3 text-slate-300 group-hover:text-slate-500" aria-hidden /> : null}
            {a.name}
          </span>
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
        {slot.noteCount ? (
          <div className="mt-0.5 inline-flex items-center gap-1 rounded bg-sky-50 px-1 text-[11px] font-medium text-sky-800" title="Hinweise / Rückfragen">
            <MessageSquare className="size-3" /> {slot.noteCount}
          </div>
        ) : null}
      </button>
    </div>
  );
}
