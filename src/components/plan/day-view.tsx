"use client";

import { BookmarkPlus, Plus } from "lucide-react";
import { formatIsoDay } from "@/lib/plan/params";
import { PROFESSION_LABELS } from "@/lib/permissions";
import { GapBadge, GROUP_STYLE, SlotCard } from "./slot-card";
import { groupRoomsByLocation, slotContext, type ViewProps } from "./shared";

const LABEL_COL = "w-60 shrink-0";

function hhmm(min: number) {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/** Tagesansicht: je Saal zuerst die reine OP-Zeit, darunter die Bedarfe mit eigener Dienstzeit auf gemeinsamer Zeitachse */
export function DayView({ data, params, publishedLabel, onOpenSlot, onNewProgram, onSuggest, onSaveTemplate, dnd }: ViewProps) {
  const dayRoomDays = data.roomDays.filter((rd) => rd.date === params.date);
  const canEdit = data.editor.canEdit;

  // Zeitachse aus allen OP- und Dienstzeiten des Tages, volle Stunden, Standard 06–17 Uhr
  let min = 6 * 60;
  let max = 17 * 60;
  for (const rd of dayRoomDays) {
    min = Math.min(min, rd.opStartMin, ...rd.slots.map((s) => s.startMin));
    max = Math.max(max, rd.opEndMin, ...rd.slots.map((s) => s.endMin));
  }
  min = Math.floor(min / 60) * 60;
  max = Math.ceil(max / 60) * 60;
  const span = max - min;
  const pct = (m: number) => `${((m - min) / span) * 100}%`;
  const width = (a: number, b: number) => `${((b - a) / span) * 100}%`;
  const hours: number[] = [];
  for (let h = min; h <= max; h += 60) hours.push(h);

  const grid = (
    <div className="pointer-events-none absolute inset-0">
      {hours.map((h) => (
        <div key={h} className="absolute inset-y-0 border-l border-slate-100" style={{ left: pct(h) }} />
      ))}
    </div>
  );

  const groups = groupRoomsByLocation(data.rooms);
  const dayGaps = dayRoomDays.flatMap((rd) => rd.slots).filter((s) => !s.assignee).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600">
        <span className="font-medium text-slate-800">
          {formatIsoDay(params.date, { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}
        </span>
        <span className={dayGaps ? "font-semibold text-red-700" : "text-emerald-700"}>
          {dayGaps ? `${dayGaps} Lücke${dayGaps === 1 ? "" : "n"} an diesem Tag` : "Tag vollständig besetzt"}
        </span>
        <span className="ml-auto flex flex-wrap items-center gap-4">
          <Legend swatch="h-2.5 w-6 rounded-sm bg-brand-600" label="OP-Zeit (Saal)" />
          <Legend swatch={`h-2.5 w-6 rounded-sm border ${GROUP_STYLE.PFLEGE.bar}`} label="Dienst Pflege" />
          <Legend swatch={`h-2.5 w-6 rounded-sm border ${GROUP_STYLE.ARZT.bar}`} label="Dienst Arzt" />
          <Legend swatch="h-2.5 w-6 rounded-sm border-2 border-dashed border-red-400 bg-red-50" label="Lücke" />
        </span>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <div className="min-w-[820px]">
          {/* Stundenleiste */}
          <div className="sticky top-0 z-10 flex border-b border-slate-200 bg-slate-50">
            <div className={`${LABEL_COL} px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500`}>Saal / Bedarf</div>
            <div className="relative h-8 flex-1">
              {hours.map((h) => (
                <span key={h} className="tabular absolute top-2 -translate-x-1/2 text-[11px] text-slate-500" style={{ left: pct(h) }}>
                  {hhmm(h)}
                </span>
              ))}
            </div>
            <div className="w-3 shrink-0" />
          </div>

          {groups.map((g) => (
            <div key={g.locationId}>
              <div className="border-b border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                {g.locationName}
              </div>
              {g.rooms.map((room) => {
                const rd = dayRoomDays.find((x) => x.roomId === room.id);
                if (!rd) {
                  return (
                    <div key={room.id} className="flex items-center border-b border-slate-100">
                      <div className={`${LABEL_COL} px-3 py-3`}>
                        <div className="text-sm font-medium text-slate-700">{room.name}</div>
                      </div>
                      <div className="flex flex-1 items-center gap-3 py-3 text-xs text-slate-400">
                        kein Saal-Programm
                        {canEdit ? (
                          <button
                            onClick={() => onNewProgram({ roomId: room.id, date: params.date })}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-slate-600 hover:bg-slate-50"
                          >
                            <Plus className="size-3" /> Programm anlegen
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                }
                return (
                  <div key={room.id} className="border-b border-slate-200 last:border-0">
                    {/* OP-Zeit des Saals */}
                    <div className="flex items-center bg-brand-50/40">
                      <div className={`${LABEL_COL} flex items-center justify-between gap-2 px-3 py-2.5`}>
                        <div>
                          <div className="text-sm font-semibold text-slate-900">{rd.roomName}</div>
                          <div className="text-[11px] text-slate-500">{rd.slots.length} Bedarf{rd.slots.length === 1 ? "" : "e"}</div>
                        </div>
                        {canEdit ? (
                          <div className="flex flex-col gap-1">
                            <button
                              onClick={() => onNewProgram({ roomId: room.id, date: params.date })}
                              className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"
                              title="Bedarf ergänzen oder OP-Zeit ändern"
                            >
                              <Plus className="size-3" /> Bedarf
                            </button>
                            <button
                              onClick={() => onSaveTemplate(rd)}
                              className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"
                              title="Diese Saal-Konfiguration als Vorlage speichern"
                            >
                              <BookmarkPlus className="size-3" /> Vorlage
                            </button>
                          </div>
                        ) : null}
                      </div>
                      <div className="relative h-10 flex-1">
                        {grid}
                        <div
                          className="absolute top-2 flex h-6 items-center overflow-hidden rounded bg-brand-600 px-2 text-[11px] font-semibold whitespace-nowrap text-white shadow-sm"
                          style={{ left: pct(rd.opStartMin), width: width(rd.opStartMin, rd.opEndMin) }}
                          title={`OP-Zeit ${rd.opStartLabel}–${rd.opEndLabel}`}
                        >
                          OP {rd.opStartLabel}–{rd.opEndLabel}
                        </div>
                      </div>
                      <div className="w-3 shrink-0" />
                    </div>

                    {/* Bedarfe mit eigener Dienstzeit */}
                    {rd.slots.length === 0 ? (
                      <div className="flex border-t border-slate-100">
                        <div className={`${LABEL_COL} px-3 py-2 text-xs text-slate-400`}>keine Bedarfe (Filter?)</div>
                      </div>
                    ) : null}
                    {rd.slots.map((slot) => {
                      const ctx = slotContext(rd, slot);
                      const gap = !slot.assignee;
                      const dim = params.gapsOnly && !gap;
                      return (
                        <div key={slot.id} className="flex items-stretch border-t border-slate-100">
                          <div className={`${LABEL_COL} px-2 py-1.5`}>
                            <SlotCard
                              slot={slot}
                              publishedLabel={publishedLabel}
                              dimAssigned={params.gapsOnly}
                              onOpen={() => onOpenSlot(ctx)}
                              onSuggest={canEdit && gap ? () => onSuggest(ctx) : undefined}
                              dnd={dnd}
                              showTime={false}
                            />
                          </div>
                          <div className="relative min-h-14 flex-1">
                            {grid}
                            {/* OP-Zeit als Hintergrundband zum Vergleich */}
                            <div
                              className="absolute inset-y-0 bg-brand-100/40"
                              style={{ left: pct(rd.opStartMin), width: width(rd.opStartMin, rd.opEndMin) }}
                            />
                            <button
                              type="button"
                              onClick={() => onOpenSlot(ctx)}
                              className={`absolute top-1/2 flex h-7 -translate-y-1/2 items-center gap-1.5 overflow-hidden rounded px-2 text-[11px] whitespace-nowrap transition ${
                                gap
                                  ? "border-2 border-dashed border-red-500 bg-red-50 font-semibold text-red-800 hover:bg-red-100"
                                  : `border ${GROUP_STYLE[slot.requiredGroup].bar} ${GROUP_STYLE[slot.requiredGroup].text} hover:brightness-95`
                              } ${dim ? "opacity-35" : ""} ${slot.change ? "outline outline-2 outline-offset-1 outline-amber-400" : ""}`}
                              style={{ left: pct(slot.startMin), width: width(slot.startMin, slot.endMin) }}
                              title={`${PROFESSION_LABELS[slot.requiredGroup]} · Dienst ${slot.startLabel}–${slot.endLabel}`}
                            >
                              {gap ? <GapBadge /> : null}
                              <span className="tabular">
                                {slot.startLabel}–{slot.endLabel}
                              </span>
                              <span className="truncate">{gap ? slot.qualificationName ?? PROFESSION_LABELS[slot.requiredGroup] : slot.assignee!.name}</span>
                            </button>
                          </div>
                          <div className="w-3 shrink-0" />
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Legend({ swatch, label }: { swatch: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={swatch} />
      {label}
    </span>
  );
}
