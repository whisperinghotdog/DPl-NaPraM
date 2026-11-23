"use client";

import { useMemo, useState } from "react";
import { GripVertical, PanelRightClose, Users } from "lucide-react";
import { PROFESSION_LABELS } from "@/lib/permissions";
import type { PlanPerson } from "@/lib/plan/types";
import { DND_TYPE, GROUP_STYLE, type DragPayload } from "./slot-card";

type Props = { persons: PlanPerson[]; weekDays: number; canEdit: boolean; onCollapse: () => void };

/** Einklappbare Seitenleiste „Verfügbares Personal“ – Personen per Drag & Drop auf Lücken ziehen */
export function StaffSidebar({ persons, weekDays, canEdit, onCollapse }: Props) {
  const [group, setGroup] = useState<"ALLE" | "PFLEGE" | "ARZT">("ALLE");
  const [qual, setQual] = useState("ALLE");

  const planable = persons.filter((p) => p.group !== "VERWALTUNG");
  const quals = useMemo(() => [...new Set(planable.flatMap((p) => p.qualifications))].sort(), [planable]);
  const list = planable
    .filter((p) => group === "ALLE" || p.group === group)
    .filter((p) => qual === "ALLE" || p.qualifications.includes(qual))
    .sort((a, b) => a.load - b.load || a.name.localeCompare(b.name, "de"));

  return (
    <aside className="w-64 shrink-0 self-start rounded-lg border border-slate-200 bg-white" aria-label="Verfügbares Personal">
      <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2.5">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
          <Users className="size-4 text-slate-400" /> Verfügbares Personal
        </h2>
        <button onClick={onCollapse} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Seitenleiste einklappen">
          <PanelRightClose className="size-4" />
        </button>
      </div>
      <div className="space-y-2 border-b border-slate-100 p-3">
        <div className="inline-flex w-full rounded-md border border-slate-200 p-0.5 text-xs">
          {(["ALLE", "PFLEGE", "ARZT"] as const).map((g) => (
            <button
              key={g}
              onClick={() => setGroup(g)}
              className={`flex-1 rounded px-2 py-1 ${group === g ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-50"}`}
            >
              {g === "ALLE" ? "Alle" : g === "PFLEGE" ? "Pflege" : "Arzt"}
            </button>
          ))}
        </div>
        <select value={qual} onChange={(e) => setQual(e.target.value)} className="w-full rounded-md border border-slate-300 py-1 pl-2 pr-7 text-xs" aria-label="Qualifikation filtern">
          <option value="ALLE">Alle Qualifikationen</option>
          {quals.map((q) => (
            <option key={q} value={q}>
              {q}
            </option>
          ))}
        </select>
        <p className="text-[11px] text-slate-500">
          {canEdit ? "Auf eine Lücke ziehen. Sortiert nach Wochenauslastung." : "Nur Ansicht – Recht „Entwurf bearbeiten“ fehlt."}
        </p>
      </div>
      <ul className="max-h-[60vh] space-y-1.5 overflow-y-auto p-2">
        {list.map((p) => (
          <li
            key={p.id}
            draggable={canEdit}
            onDragStart={(e) => {
              const payload: DragPayload = { kind: "person", userId: p.id, name: p.name };
              e.dataTransfer.setData(DND_TYPE, JSON.stringify(payload));
              e.dataTransfer.effectAllowed = "move";
            }}
            className={`rounded-md border border-l-4 border-slate-200 bg-white px-2 py-1.5 text-xs ${GROUP_STYLE[p.group].border} ${
              canEdit ? "cursor-grab hover:shadow-sm active:cursor-grabbing" : ""
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="flex items-center gap-0.5 font-semibold text-slate-800">
                {canEdit ? <GripVertical className="-ml-1 size-3 text-slate-300" aria-hidden /> : null}
                {p.name}
              </span>
              <span
                className={`tabular rounded px-1 text-[10px] font-medium ${p.load >= weekDays && weekDays > 0 ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-600"}`}
                title="Verplante Tage in dieser Woche"
              >
                {p.load}/{weekDays} Tg.
              </span>
            </div>
            <div className="text-slate-500">{PROFESSION_LABELS[p.group]}</div>
            <div className="mt-1 flex flex-wrap gap-1">
              {p.qualifications.map((q) => (
                <span key={q} className="rounded bg-slate-100 px-1 text-[10px] text-slate-600">
                  {q}
                </span>
              ))}
            </div>
          </li>
        ))}
        {list.length === 0 ? <li className="px-1 py-2 text-xs text-slate-500">Keine Person passt zum Filter.</li> : null}
      </ul>
    </aside>
  );
}
