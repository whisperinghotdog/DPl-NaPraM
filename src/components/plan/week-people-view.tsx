"use client";

import Link from "next/link";
import { MessageSquarePlus } from "lucide-react";
import { formatIsoDay, planHref } from "@/lib/plan/params";
import { PROFESSION_LABELS } from "@/lib/permissions";
import type { PlanRoomDay, PlanSlot, ProfessionGroupKey } from "@/lib/plan/types";
import { GapBadge, GROUP_STYLE } from "./slot-card";
import { slotContext, type ViewProps } from "./shared";
import { weekDays } from "./week-rooms-view";

const GROUP_ORDER: ProfessionGroupKey[] = ["PFLEGE", "ARZT", "VERWALTUNG"];

type Entry = { rd: PlanRoomDay; slot: PlanSlot };

/** Personen-Matrix mit fixierter Lückenzeile oben; Zeilen = Mitarbeitende nach Berufsgruppe */
export function WeekPeopleView({ data, params, todayIso, publishedLabel, onOpenSlot, onPersonNote }: ViewProps) {
  const days = weekDays(data, params.date);
  const entries: Entry[] = data.roomDays.flatMap((rd) => rd.slots.map((slot) => ({ rd, slot })));
  const gapsByDay = new Map(days.map((d) => [d, entries.filter((e) => e.rd.date === d && !e.slot.assignee)]));
  const byPersonDay = new Map<string, Entry[]>();
  for (const e of entries) {
    if (!e.slot.assignee) continue;
    const k = `${e.slot.assignee.userId}|${e.rd.date}`;
    byPersonDay.set(k, [...(byPersonDay.get(k) ?? []), e]);
  }
  const totalGaps = [...gapsByDay.values()].reduce((n, l) => n + l.length, 0);

  return (
    <div className="max-h-[72vh] overflow-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full min-w-[980px] table-fixed border-separate border-spacing-0 text-sm">
        <thead className="sticky top-0 z-20">
          <tr className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <th className="w-52 border-b border-slate-200 bg-slate-50 px-3 py-2.5">Person</th>
            {days.map((d) => (
              <th key={d} className={`border-b border-slate-200 px-2 py-2.5 ${d === todayIso ? "bg-brand-50 text-brand-700" : "bg-slate-50"}`}>
                <Link href={planHref(params, { view: "tag", date: d })} className="hover:text-slate-800">
                  {formatIsoDay(d, { weekday: "short", day: "2-digit", month: "2-digit" })}
                </Link>
              </th>
            ))}
          </tr>
          {/* Fixierte Lückenzeile */}
          <tr className="align-top">
            <th className="border-b-2 border-red-300 bg-red-50 px-3 py-2.5 text-left">
              <div className="flex items-center gap-2 text-sm font-bold text-red-800">
                <span className="relative flex size-2.5">
                  {totalGaps ? <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-400 opacity-60" /> : null}
                  <span className={`relative inline-flex size-2.5 rounded-full ${totalGaps ? "bg-red-600" : "bg-emerald-500"}`} />
                </span>
                Offene Lücken
              </div>
              <div className="text-xs font-normal text-red-700">unbesetzt · {totalGaps} gesamt</div>
            </th>
            {days.map((d) => {
              const gaps = gapsByDay.get(d) ?? [];
              return (
                <td key={d} className="border-b-2 border-red-300 bg-red-50 px-2 py-2">
                  {gaps.length === 0 ? (
                    <span className="text-xs text-emerald-700">keine</span>
                  ) : (
                    <div className="space-y-1">
                      {gaps.map(({ rd, slot }) => (
                        <button
                          key={slot.id}
                          id={`slot-${slot.id}`}
                          onClick={() => onOpenSlot(slotContext(rd, slot))}
                          className={`plan-slot w-full rounded border-2 border-dashed border-red-400 bg-white px-1.5 py-1 text-left text-[11px] hover:bg-red-100 ${
                            slot.change ? "outline outline-2 outline-offset-1 outline-amber-400" : ""
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <GapBadge />
                            <span className="tabular font-medium text-red-800">
                              {slot.startLabel}–{slot.endLabel}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate text-red-900">
                            {rd.roomName} · {slot.qualificationName ?? PROFESSION_LABELS[slot.requiredGroup]}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </td>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {GROUP_ORDER.map((group) => {
            const persons = data.persons.filter((p) => p.group === group);
            if (persons.length === 0) return null;
            return (
              <GroupRows key={group} label={PROFESSION_LABELS[group]} dot={GROUP_STYLE[group].dot} colSpan={days.length + 1} count={persons.length}>
                {persons.map((p) => (
                  <tr key={p.id} className="align-top">
                    <th scope="row" className="border-b border-slate-100 px-3 py-2 text-left">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-medium text-slate-800">{p.name}</span>
                        {data.editor.canEdit ? (
                          <button
                            onClick={() => onPersonNote({ id: p.id, name: p.name })}
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            title="Hinweis zum Wochenplan senden"
                            aria-label={`Hinweis an ${p.name}`}
                          >
                            <MessageSquarePlus className="size-3.5" />
                          </button>
                        ) : null}
                      </div>
                      <div className="text-xs font-normal text-slate-500">{p.role}</div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {p.qualifications.map((q) => (
                          <span key={q} className="rounded bg-slate-100 px-1 text-[10px] font-normal text-slate-600">
                            {q}
                          </span>
                        ))}
                      </div>
                    </th>
                    {days.map((d) => {
                      const list = byPersonDay.get(`${p.id}|${d}`) ?? [];
                      const overlap =
                        list.length > 1 &&
                        list.some((a, i) => list.some((b, j) => i !== j && a.slot.startMin < b.slot.endMin && b.slot.startMin < a.slot.endMin));
                      return (
                        <td key={d} className={`border-b border-slate-100 px-2 py-2 ${d === todayIso ? "bg-brand-50/30" : ""}`}>
                          {list.length === 0 ? (
                            <span className="text-xs text-slate-300">–</span>
                          ) : (
                            <div className="space-y-1">
                              {overlap ? <div className="text-[10px] font-semibold text-amber-700">Überschneidung!</div> : null}
                              {list.map(({ rd, slot }) => (
                                <button
                                  key={slot.id}
                                  id={`slot-${slot.id}`}
                                  onClick={() => onOpenSlot(slotContext(rd, slot))}
                                  className={`plan-slot w-full rounded border border-l-4 border-slate-200 bg-white px-1.5 py-1 text-left text-[11px] hover:shadow-sm ${
                                    GROUP_STYLE[slot.requiredGroup].border
                                  } ${params.gapsOnly ? "opacity-35 hover:opacity-100" : ""} ${
                                    slot.change ? "outline outline-2 outline-offset-1 outline-amber-400" : ""
                                  }`}
                                >
                                  <div className="tabular font-semibold text-slate-800">
                                    {slot.startLabel}–{slot.endLabel}
                                  </div>
                                  <div className="truncate text-slate-500">
                                    {rd.roomName} · {rd.locationName.replace("Standort ", "")}
                                  </div>
                                  {!slot.assignee?.qualMatch ? <div className="font-medium text-red-700">Qualifikation passt nicht</div> : null}
                                  {slot.change?.kind === "changed" ? (
                                    <div className="text-amber-700">
                                      {publishedLabel}: {slot.change.publishedName ?? "Lücke"}
                                    </div>
                                  ) : null}
                                </button>
                              ))}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </GroupRows>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function GroupRows({ label, dot, colSpan, count, children }: { label: string; dot: string; colSpan: number; count: number; children: React.ReactNode }) {
  return (
    <>
      <tr>
        <td colSpan={colSpan} className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <span className="flex items-center gap-2">
            <span className={`size-2 rounded-full ${dot}`} />
            {label} <span className="font-normal normal-case text-slate-400">({count})</span>
          </span>
        </td>
      </tr>
      {children}
    </>
  );
}
