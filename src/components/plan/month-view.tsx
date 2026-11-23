"use client";

import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { addDaysIso, mondayIso, parseDay, planHref, toIsoDay } from "@/lib/plan/params";
import type { ViewProps } from "./shared";

const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

/** Monatskalender mit Besetzung je Tag; Klick führt in die Tagesansicht */
export function MonthView({ data, params, todayIso }: ViewProps) {
  const ref = parseDay(params.date);
  const first = toIsoDay(new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), 1)));
  const last = toIsoDay(new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth() + 1, 0)));
  const start = mondayIso(first);
  const cells: string[] = [];
  for (let d = start; d <= last || cells.length % 7 !== 0; d = addDaysIso(d, 1)) cells.push(d);

  const stats = new Map<string, { total: number; assigned: number; rooms: number }>();
  for (const rd of data.roomDays) {
    const s = stats.get(rd.date) ?? { total: 0, assigned: 0, rooms: 0 };
    s.rooms += 1;
    s.total += rd.slots.length;
    s.assigned += rd.slots.filter((x) => x.assignee).length;
    stats.set(rd.date, s);
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <div className="grid min-w-[760px] grid-cols-7">
        {WEEKDAYS.map((w, i) => (
          <div
            key={w}
            className={`border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide ${i >= 5 ? "text-slate-400" : "text-slate-500"}`}
          >
            {w}
          </div>
        ))}
        {cells.map((d, i) => {
          const inMonth = d >= first && d <= last;
          const weekend = i % 7 >= 5;
          const s = stats.get(d);
          const gaps = s ? s.total - s.assigned : 0;
          const isToday = d === todayIso;
          const content = (
            <>
              <div className="flex items-center justify-between">
                <span
                  className={`tabular inline-flex size-6 items-center justify-center rounded-full text-sm ${
                    isToday ? "bg-brand-600 font-semibold text-white" : inMonth ? "text-slate-800" : "text-slate-300"
                  }`}
                >
                  {Number(d.slice(8))}
                </span>
                {gaps > 0 ? (
                  <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">
                    {gaps} Lücke{gaps === 1 ? "" : "n"}
                  </span>
                ) : s && s.total > 0 ? (
                  <CheckCircle2 className="size-4 text-emerald-600" aria-label="vollständig besetzt" />
                ) : null}
              </div>
              {inMonth && s ? (
                <div className="mt-2 space-y-1">
                  <div className={`tabular text-sm font-semibold ${gaps ? "text-red-700" : "text-emerald-700"}`}>
                    {s.assigned}/{s.total} besetzt
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full ${gaps ? "bg-amber-500" : "bg-emerald-500"}`}
                      style={{ width: `${s.total ? (s.assigned / s.total) * 100 : 0}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {s.rooms} {s.rooms === 1 ? "Saalprogramm" : "Saalprogramme"}
                  </div>
                </div>
              ) : inMonth && !weekend ? (
                <div className="mt-2 text-[11px] text-slate-400">kein Programm</div>
              ) : null}
            </>
          );
          const base = `min-h-28 border-b border-r border-slate-100 p-2 ${weekend ? "bg-slate-50/60" : ""} ${
            gaps ? "bg-red-50/40" : ""
          }`;
          return inMonth ? (
            <Link
              key={d}
              href={planHref(params, { view: "tag", date: d })}
              className={`${base} transition hover:bg-brand-50/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500`}
              aria-label={`Tagesansicht ${d}`}
            >
              {content}
            </Link>
          ) : (
            <div key={d} className={`${base} bg-slate-50/40`}>
              {content}
            </div>
          );
        })}
      </div>
    </div>
  );
}
