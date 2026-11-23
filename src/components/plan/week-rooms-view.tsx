"use client";

import Link from "next/link";
import { BookmarkPlus, Plus } from "lucide-react";
import { addDaysIso, formatIsoDay, mondayIso, planHref } from "@/lib/plan/params";
import { SlotCard } from "./slot-card";
import { groupRoomsByLocation, slotContext, type ViewProps } from "./shared";

export function weekDays(data: ViewProps["data"], dateIso: string): string[] {
  const monday = mondayIso(dateIso);
  const days = [0, 1, 2, 3, 4].map((i) => addDaysIso(monday, i));
  const saturday = addDaysIso(monday, 5);
  if (data.roomDays.some((rd) => rd.date === saturday)) days.push(saturday);
  return days;
}

/** Saal-Matrix: Zeilen = Standorte & Säle, Spalten = Mo–Fr (Sa nur bei Betrieb) */
export function WeekRoomsView({ data, params, todayIso, publishedLabel, onOpenSlot, onNewProgram, onSuggest, onSaveTemplate, dnd }: ViewProps) {
  const days = weekDays(data, params.date);
  const byCell = new Map(data.roomDays.map((rd) => [`${rd.roomId}|${rd.date}`, rd]));
  const groups = groupRoomsByLocation(data.rooms);
  const canEdit = data.editor.canEdit;

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full min-w-[980px] table-fixed border-collapse text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <th className="w-36 px-3 py-2.5">Saal</th>
            {days.map((d) => {
              const gaps = data.roomDays.filter((rd) => rd.date === d).flatMap((rd) => rd.slots).filter((s) => !s.assignee).length;
              return (
                <th key={d} className={`px-2 py-2.5 ${d === todayIso ? "bg-brand-50 text-brand-700" : ""}`}>
                  <Link href={planHref(params, { view: "tag", date: d })} className="flex items-center justify-between gap-1 hover:text-slate-800">
                    <span>{formatIsoDay(d, { weekday: "short", day: "2-digit", month: "2-digit" })}</span>
                    {gaps ? <span className="rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white normal-case">{gaps}</span> : null}
                  </Link>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <LocationRows key={g.locationId} name={g.locationName} colSpan={days.length + 1}>
              {g.rooms.map((room) => (
                <tr key={room.id} className="border-b border-slate-100 align-top last:border-0">
                  <th scope="row" className="px-3 py-3 text-left">
                    <div className="font-medium text-slate-800">{room.name}</div>
                    <div className="text-xs font-normal text-slate-500">{room.locationName}</div>
                  </th>
                  {days.map((d) => {
                    const rd = byCell.get(`${room.id}|${d}`);
                    if (!rd) {
                      return (
                        <td key={d} className={`px-2 py-3 ${d === todayIso ? "bg-brand-50/30" : ""}`}>
                          <div className="flex items-center justify-between text-xs text-slate-300">
                            kein Saalbetrieb
                            {canEdit ? (
                              <button
                                onClick={() => onNewProgram({ roomId: room.id, date: d })}
                                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                aria-label={`Saal-Programm ${room.name} anlegen`}
                              >
                                <Plus className="size-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </td>
                      );
                    }
                    return (
                      <td key={d} className={`px-2 py-2 ${d === todayIso ? "bg-brand-50/30" : ""}`}>
                        <div className="tabular mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-brand-700">
                          <span className="rounded bg-brand-600 px-1 text-[10px] font-semibold text-white">OP</span>
                          {rd.opStartLabel}–{rd.opEndLabel}
                          {canEdit ? (
                            <button
                              onClick={() => onSaveTemplate(rd)}
                              className="ml-auto rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              title="Als Vorlage speichern"
                              aria-label={`${rd.roomName} am ${d} als Vorlage speichern`}
                            >
                              <BookmarkPlus className="size-3.5" />
                            </button>
                          ) : null}
                        </div>
                        <div className="space-y-1.5">
                          {rd.slots.map((slot) => (
                            <SlotCard
                              key={slot.id}
                              slot={slot}
                              publishedLabel={publishedLabel}
                              dimAssigned={params.gapsOnly}
                              onOpen={() => onOpenSlot(slotContext(rd, slot))}
                              onSuggest={canEdit && !slot.assignee ? () => onSuggest(slotContext(rd, slot)) : undefined}
                              dnd={dnd}
                            />
                          ))}
                          {rd.slots.length === 0 ? <div className="text-xs text-slate-400">keine Bedarfe (Filter)</div> : null}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </LocationRows>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LocationRows({ name, colSpan, children }: { name: string; colSpan: number; children: React.ReactNode }) {
  return (
    <>
      <tr className="border-b border-slate-200 bg-slate-50/70">
        <td colSpan={colSpan} className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
          {name}
        </td>
      </tr>
      {children}
    </>
  );
}
