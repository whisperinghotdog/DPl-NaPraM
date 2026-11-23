"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, ChevronLeft, ChevronRight, Loader2, Lock, Plus } from "lucide-react";
import type { PlanData } from "@/lib/plan/data";
import { addDaysIso, formatIsoDay, mondayIso, parseDay, planHref, shiftDate, VIEW_LABELS } from "@/lib/plan/params";
import type { GroupFilter, PlanParams, PlanView } from "@/lib/plan/types";
import { AssignDialog } from "./assign-dialog";
import { DayView } from "./day-view";
import { MonthView } from "./month-view";
import { ProgramDrawer } from "./program-drawer";
import type { ProgramPrefill, SlotContext, ViewProps } from "./shared";
import { WeekPeopleView } from "./week-people-view";
import { WeekRoomsView } from "./week-rooms-view";

type Props = { params: PlanParams; todayIso: string; data: PlanData; actorName: string | null };

function isoWeek(iso: string): number {
  const d = parseDay(iso);
  const thursday = new Date(d.getTime() + (3 - ((d.getUTCDay() + 6) % 7)) * 86400000);
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  return Math.ceil(((thursday.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function periodLabel(p: PlanParams): string {
  if (p.view === "tag") return formatIsoDay(p.date, { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
  if (p.view === "monat") return formatIsoDay(p.date, { month: "long", year: "numeric" });
  const mo = mondayIso(p.date);
  return `KW ${isoWeek(p.date)} · ${formatIsoDay(mo, { day: "2-digit", month: "2-digit" })}–${formatIsoDay(addDaysIso(mo, 5), {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })}`;
}

const VIEWS: PlanView[] = ["tag", "woche-saele", "woche-personen", "monat"];
const GROUPS: { key: GroupFilter; label: string }[] = [
  { key: "ALLE", label: "Alle" },
  { key: "PFLEGE", label: "Pflege" },
  { key: "ARZT", label: "Arzt" },
];

export function PlanBoard({ params, todayIso, data, actorName }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [slotCtx, setSlotCtx] = useState<SlotContext | null>(null);
  const [program, setProgram] = useState<ProgramPrefill | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const go = (patch: Partial<PlanParams>) => startTransition(() => router.push(planHref(params, patch), { scroll: false }));
  const refresh = (message: string) => {
    setToast(message);
    startTransition(() => router.refresh());
  };

  const publishedLabel = data.focusVersions.published?.label ?? null;
  const filtered = params.loc !== "ALLE" || params.group !== "ALLE";
  const counterScope = params.view === "monat" ? "in diesem Monat" : "in dieser Woche";
  const viewProps: ViewProps = {
    data,
    params,
    todayIso,
    publishedLabel,
    onOpenSlot: setSlotCtx,
    onNewProgram: setProgram,
  };

  return (
    <div className="space-y-4">
      {/* ── Steuerleiste ── */}
      <div className="sticky top-0 z-30 -mx-4 space-y-3 border-b border-slate-200 bg-[#f6f7f9]/95 px-4 pb-3 pt-1 backdrop-blur md:-mx-8 md:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <nav className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-sm" aria-label="Ansicht">
            {VIEWS.map((v) => (
              <Link
                key={v}
                href={planHref(params, { view: v })}
                scroll={false}
                aria-current={params.view === v ? "page" : undefined}
                className={`rounded-md px-3 py-1.5 text-sm whitespace-nowrap transition ${
                  params.view === v ? "bg-brand-600 font-medium text-white shadow-sm" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                {VIEW_LABELS[v]}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-1">
            <Link
              href={planHref(params, { date: shiftDate(params, -1) })}
              scroll={false}
              className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
              aria-label="Vorheriger Zeitraum"
            >
              <ChevronLeft className="size-4" />
            </Link>
            <Link
              href={planHref(params, { date: todayIso })}
              scroll={false}
              className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
            >
              Heute
            </Link>
            <Link
              href={planHref(params, { date: shiftDate(params, 1) })}
              scroll={false}
              className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
              aria-label="Nächster Zeitraum"
            >
              <ChevronRight className="size-4" />
            </Link>
            <span className="ml-2 text-sm font-medium text-slate-800">{periodLabel(params)}</span>
            {pending ? <Loader2 className="ml-1 size-4 animate-spin text-slate-400" /> : null}
          </div>

          <div
            className={`ml-auto inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold ring-1 ${
              data.gapCount ? "bg-red-50 text-red-700 ring-red-200" : "bg-emerald-50 text-emerald-700 ring-emerald-200"
            }`}
            aria-live="polite"
          >
            <span className="relative flex size-2.5">
              {data.gapCount ? <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-400 opacity-60" /> : null}
              <span className={`relative inline-flex size-2.5 rounded-full ${data.gapCount ? "bg-red-600" : "bg-emerald-500"}`} />
            </span>
            <span className="tabular">{data.gapCount}</span> offene Lücke{data.gapCount === 1 ? "" : "n"} {counterScope}
            {filtered ? <span className="font-normal text-slate-500">(gefiltert)</span> : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-slate-600">
            Standort
            <select
              value={params.loc}
              onChange={(e) => go({ loc: e.target.value })}
              className="rounded-md border border-slate-300 bg-white py-1 pl-2 pr-7 text-sm text-slate-800 focus:border-brand-500 focus:outline-none"
            >
              <option value="ALLE">Alle</option>
              {data.locations.map((l) => (
                <option key={l.id} value={l.code}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-center gap-2 text-sm text-slate-600">
            Berufsgruppe
            <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5">
              {GROUPS.map((g) => (
                <button
                  key={g.key}
                  onClick={() => go({ group: g.key })}
                  aria-pressed={params.group === g.key}
                  className={`rounded px-2.5 py-0.5 text-sm ${params.group === g.key ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-50"}`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          <button
            role="switch"
            aria-checked={params.gapsOnly}
            onClick={() => go({ gapsOnly: !params.gapsOnly })}
            className="flex items-center gap-2 text-sm text-slate-700"
          >
            <span className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${params.gapsOnly ? "bg-red-600" : "bg-slate-300"}`}>
              <span className={`inline-block size-4 rounded-full bg-white shadow transition ${params.gapsOnly ? "translate-x-4.5" : "translate-x-0.5"}`} />
            </span>
            Nur Lücken hervorheben
          </button>

          <div className="ml-auto flex items-center gap-3">
            {data.focusVersions.published ? (
              <span className="hidden items-center gap-1.5 text-xs text-slate-500 lg:flex">
                <CalendarClock className="size-3.5" />
                {data.focusVersions.draft ? "Entwurf · Änderungen ggü." : "Veröffentlicht:"}{" "}
                <span className="rounded bg-emerald-50 px-1 font-medium text-emerald-700 ring-1 ring-emerald-200">{publishedLabel}</span>
                <span className="inline-block size-2.5 rounded-sm outline outline-2 outline-amber-400" /> markiert
              </span>
            ) : null}
            {data.editor.canEdit ? (
              <button
                onClick={() => setProgram({ date: params.view === "monat" ? todayIso : params.date })}
                className="inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-brand-700"
              >
                <Plus className="size-4" /> Saal-Programm / Bedarf
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 text-xs text-slate-600" title={actorName ?? undefined}>
                <Lock className="size-3.5" /> Nur Ansicht (Recht „Entwurf bearbeiten“ fehlt)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ── Ansicht ── */}
      {params.view !== "monat" && data.roomDays.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
          <p className="text-sm text-slate-600">In diesem Zeitraum gibt es noch keine Saal-Programme{filtered ? " (mit diesen Filtern)" : ""}.</p>
          {data.editor.canEdit ? (
            <button
              onClick={() => setProgram({ date: params.date })}
              className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700"
            >
              <Plus className="size-4" /> Saal-Programm anlegen
            </button>
          ) : null}
        </div>
      ) : params.view === "tag" ? (
        <DayView {...viewProps} />
      ) : params.view === "woche-saele" ? (
        <WeekRoomsView {...viewProps} />
      ) : params.view === "woche-personen" ? (
        <WeekPeopleView {...viewProps} />
      ) : (
        <MonthView {...viewProps} />
      )}

      {slotCtx ? (
        <AssignDialog
          key={slotCtx.slot.id + (slotCtx.slot.assignee?.assignmentId ?? "")}
          ctx={slotCtx}
          canEdit={data.editor.canEdit}
          publishedLabel={publishedLabel}
          onClose={() => setSlotCtx(null)}
          onDone={(m) => {
            setSlotCtx(null);
            refresh(m);
          }}
        />
      ) : null}

      {program ? (
        <ProgramDrawer
          data={data}
          prefill={program}
          onClose={() => setProgram(null)}
          onDone={(m, date) => {
            setProgram(null);
            setToast(m);
            startTransition(() => {
              if (params.view === "tag" && date === params.date) router.refresh();
              else router.push(planHref(params, { view: "tag", date }), { scroll: false });
            });
          }}
        />
      ) : null}

      {toast ? (
        <div role="status" className="fixed right-6 bottom-6 z-50 rounded-lg bg-slate-900 px-4 py-2.5 text-sm text-white shadow-lg">
          {toast}
        </div>
      ) : null}
    </div>
  );
}
