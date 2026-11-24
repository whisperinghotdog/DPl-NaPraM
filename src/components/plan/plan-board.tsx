"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Ban,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  History,
  Info,
  Loader2,
  Lock,
  PanelRightOpen,
  Plus,
  Send,
  ShieldCheck,
  TriangleAlert,
  Wand2,
} from "lucide-react";
import type { PlanData } from "@/lib/plan/data";
import { addDaysIso, formatIsoDay, mondayIso, parseDay, planHref, shiftDate, VIEW_LABELS } from "@/lib/plan/params";
import type { GroupFilter, PlanCheck, PlanParams, PlanRoomDay, PlanSlot, PlanView, VersionStatus } from "@/lib/plan/types";
import { AssignDialog } from "./assign-dialog";
import { CheckDrawer } from "./check-drawer";
import { DayView } from "./day-view";
import { HistoryDrawer } from "./history-drawer";
import { MonthView } from "./month-view";
import { ProgramDrawer } from "./program-drawer";
import { PublishDialog } from "./publish-dialog";
import type { ProgramPrefill, SlotContext, ViewProps } from "./shared";
import { ConfirmWarnings, PersonNoteDialog, SaveTemplateDialog } from "./small-dialogs";
import type { DragPayload } from "./slot-card";
import { StaffSidebar } from "./staff-sidebar";
import { TemplateDrawer } from "./template-drawer";
import { WeekPeopleView } from "./week-people-view";
import { WeekRoomsView } from "./week-rooms-view";

type Props = {
  params: PlanParams;
  todayIso: string;
  data: PlanData;
  actorName: string | null;
  check: PlanCheck;
  status: VersionStatus;
  canPublish: boolean;
  canAudit: boolean;
};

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

type Toast = { text: string; tone: "info" | "error" };
type Confirm = { title: string; warnings: string[]; run: () => void };

export function PlanBoard({ params, todayIso, data, actorName, check, status, canPublish, canAudit }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [slotCtx, setSlotCtx] = useState<{ ctx: SlotContext; suggest: boolean } | null>(null);
  const [program, setProgram] = useState<ProgramPrefill | null>(null);
  const [saveTpl, setSaveTpl] = useState<PlanRoomDay | null>(null);
  const [panel, setPanel] = useState<"check" | "publish" | "history" | "template" | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [sidebar, setSidebar] = useState(true);
  const [personNote, setPersonNote] = useState<{ id: string; name: string } | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [legend, setLegend] = useState(false);
  const canEdit = data.editor.canEdit;

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.tone === "error" ? 7000 : 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const go = (patch: Partial<PlanParams>) => startTransition(() => router.push(planHref(params, patch), { scroll: false }));
  const refresh = useCallback(
    (text: string) => {
      setToast({ text, tone: "info" });
      startTransition(() => router.refresh());
    },
    [router],
  );

  /** Drag & Drop: gleiche Regelprüfung wie der Dialog (Sperre → Abbruch, Warnung → Bestätigung, OK → zuweisen) */
  async function dropOnSlot(slot: PlanSlot, payload: DragPayload, accept = false): Promise<void> {
    {
      const isMove = payload.kind === "move";
      if (isMove && payload.fromSlotId === slot.id) return;
      const res = await fetch(isMove ? "/api/assignments/move" : "/api/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isMove
            ? { assignmentId: payload.assignmentId, toSlotId: slot.id, acceptWarnings: accept }
            : { demandSlotId: slot.id, userId: payload.userId, acceptWarnings: accept, source: "DRAG_DROP" },
        ),
      });
      const target = `${slot.qualificationName ?? slot.label} ${slot.startLabel}–${slot.endLabel}`;
      if (res.ok) return refresh(isMove ? `${payload.name} umbesetzt → ${target} (alter Slot ist jetzt Lücke)` : `${payload.name} → ${target}`);
      const body = (await res.json().catch(() => ({}))) as { error?: string; blocks?: string[]; warnings?: string[]; needsConfirmation?: boolean };
      if (body.needsConfirmation && body.warnings) {
        return setConfirm({
          title: `${payload.name} trotz Warnung ${isMove ? "umbesetzen" : "einteilen"}?`,
          warnings: body.warnings,
          run: () => void dropOnSlot(slot, payload, true),
        });
      }
      setToast({ tone: "error", text: `Gesperrt: ${payload.name} – ${(body.blocks ?? [body.error ?? "Fehler"]).join("; ")}` });
    }
  }

  const publishedLabel = data.focusVersions.published?.label ?? null;
  const filtered = params.loc !== "ALLE" || params.group !== "ALLE";
  const counterScope = params.view === "monat" ? "in diesem Monat" : "in dieser Woche";
  const showSidebar = (params.view === "tag" || params.view === "woche-saele") && data.roomDays.length > 0;
  const weekLabel = `KW ${isoWeek(params.date)}`;
  const publishBlockedReason = !status.hasDraft
    ? "Kein offener Entwurf"
    : check.blocks.length
      ? `${check.blocks.length} Sperre(n) – erst beheben`
      : null;

  const viewProps: ViewProps = {
    data,
    params,
    todayIso,
    publishedLabel,
    onOpenSlot: (ctx) => setSlotCtx({ ctx, suggest: false }),
    onNewProgram: setProgram,
    onSuggest: (ctx) => setSlotCtx({ ctx, suggest: true }),
    onSaveTemplate: setSaveTpl,
    dnd: { enabled: canEdit, onDrop: (slot, p) => void dropOnSlot(slot, p) },
    onPersonNote: setPersonNote,
  };

  return (
    <div className="space-y-4">
      <div className="sticky top-0 z-30 -mx-4 space-y-3 border-b border-slate-200 bg-[#f6f7f9]/95 px-4 pb-3 pt-1 backdrop-blur md:-mx-8 md:px-8">
        {/* ── Ablauf: ① Bearbeiten → ② Prüfen → ③ Veröffentlichen ── */}
        <div className="flex flex-wrap items-stretch gap-x-1 gap-y-2 rounded-lg border border-slate-200 bg-white p-2 shadow-sm" data-testid="plan-workflow">
          {/* ① Bearbeiten */}
          <div className="flex min-w-[200px] flex-1 items-start gap-2.5 rounded-md px-2 py-1.5">
            <StepNo n={1} state={status.hasDraft ? "active" : "idle"} />
            <div className="min-w-0 text-xs">
              <div className="font-semibold text-slate-800">
                Bearbeiten <span className="font-normal text-slate-500">· {weekLabel}</span>
              </div>
              {status.hasDraft ? (
                <div className="mt-0.5 text-slate-600">
                  <span className="inline-flex items-center gap-1 font-medium text-amber-800" title={status.changes.text}>
                    <Lock className="size-3" /> Entwurf · {status.changes.total} Änderung{status.changes.total === 1 ? "" : "en"}
                  </span>
                  <span className="block text-slate-500">Nur für Planende sichtbar</span>
                </div>
              ) : (
                <div className="mt-0.5 text-slate-500">{canEdit ? "Kein Entwurf – die erste Änderung legt ihn an." : "Kein offener Entwurf"}</div>
              )}
            </div>
          </div>
          <StepArrow />

          {/* ② Prüfen */}
          <button
            onClick={() => setPanel("check")}
            className="flex min-w-[260px] flex-1 items-start gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-slate-50"
            aria-label="Prüfbericht öffnen"
            title="Prüfbericht öffnen"
          >
            <StepNo n={2} state={check.blocks.length ? "error" : check.warnings.length ? "warn" : "done"} />
            <div className="min-w-0 text-xs">
              <div className="font-semibold text-slate-800">
                Prüfen <span className="font-normal text-brand-700 underline-offset-2 hover:underline">· Bericht öffnen</span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1">
                <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold ${check.blocks.length ? "bg-red-600 text-white" : "bg-slate-100 text-slate-500"}`}>
                  <Ban className="size-3" /> {check.blocks.length} Sperre{check.blocks.length === 1 ? "" : "n"}
                </span>
                <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold ${check.warnings.length ? "bg-amber-400 text-amber-950" : "bg-slate-100 text-slate-500"}`}>
                  <TriangleAlert className="size-3" /> {check.warnings.length} Warnung{check.warnings.length === 1 ? "" : "en"}
                </span>
                {check.unresolved.length ? (
                  <span
                    className="inline-flex items-center gap-1 rounded bg-violet-100 px-1.5 py-0.5 text-violet-800"
                    title={`Nicht geprüft, weil kein Grenzwert festgelegt ist: ${check.unresolved.map((r) => r.name).join(", ")}`}
                  >
                    <CircleHelp className="size-3" /> {check.unresolved.length} ungeklärt
                  </span>
                ) : null}
                {!check.blocks.length && !check.warnings.length ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                    <ShieldCheck className="size-3.5" /> OK
                  </span>
                ) : null}
              </div>
            </div>
          </button>
          <StepArrow />

          {/* ③ Veröffentlichen */}
          <div className="flex min-w-[200px] flex-1 items-start gap-2.5 rounded-md px-2 py-1.5">
            <StepNo n={3} state={!status.hasDraft || !status.changes.total ? "done" : publishBlockedReason ? "idle" : "active"} />
            <div className="min-w-0 text-xs">
              <div className="font-semibold text-slate-800">Veröffentlichen</div>
              <div className="mt-0.5 text-slate-600">
                {status.published ? (
                  <>
                    Mitarbeitende sehen{" "}
                    <span className="rounded bg-emerald-50 px-1 py-0.5 font-semibold text-emerald-700 ring-1 ring-emerald-200">{status.published.label}</span>
                  </>
                ) : (
                  "Noch nie veröffentlicht"
                )}
                {publishBlockedReason && status.hasDraft ? <span className="block text-red-700">{publishBlockedReason}</span> : null}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 px-1">
            {canPublish ? (
              <button
                onClick={() => setPanel("publish")}
                disabled={Boolean(publishBlockedReason)}
                title={publishBlockedReason ?? `Als ${status.nextLabel} veröffentlichen`}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <Send className="size-4" /> {status.nextLabel ? `Als ${status.nextLabel} veröffentlichen` : "Veröffentlichen"}
              </button>
            ) : null}
            <button
              onClick={() => setPanel("history")}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <History className="size-3.5" /> Versionen
            </button>
          </div>
        </div>

        {/* ── Ansicht & Zeitraum ── */}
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
            <Link href={planHref(params, { date: todayIso })} scroll={false} className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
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

        {/* ── Filter & Aktionen ── */}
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

          <button role="switch" aria-checked={params.gapsOnly} onClick={() => go({ gapsOnly: !params.gapsOnly })} className="flex items-center gap-2 text-sm text-slate-700">
            <span className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${params.gapsOnly ? "bg-red-600" : "bg-slate-300"}`}>
              <span className={`inline-block size-4 rounded-full bg-white shadow transition ${params.gapsOnly ? "translate-x-4.5" : "translate-x-0.5"}`} />
            </span>
            Nur Lücken hervorheben
          </button>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <button
              onClick={() => setLegend((v) => !v)}
              aria-expanded={legend}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
            >
              <Info className="size-4" /> Legende
            </button>
            {showSidebar && !sidebar ? (
              <button onClick={() => setSidebar(true)} className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                <PanelRightOpen className="size-4" /> Personal
              </button>
            ) : null}
            {canEdit ? (
              <>
                <button
                  onClick={() => setPanel("template")}
                  className="inline-flex items-center gap-1.5 rounded-md border border-brand-600 bg-white px-3 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-50"
                >
                  <Wand2 className="size-4" /> Vorlage anwenden
                </button>
                <button
                  onClick={() => setProgram({ date: params.view === "monat" ? todayIso : params.date })}
                  className="inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-brand-700"
                >
                  <Plus className="size-4" /> Saal-Programm / Bedarf
                </button>
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 text-xs text-slate-600" title={actorName ?? undefined}>
                <Lock className="size-3.5" /> Nur Ansicht (Recht „Entwurf bearbeiten“ fehlt)
              </span>
            )}
          </div>
        </div>

        {legend ? (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600" data-testid="plan-legend">
            <span className="font-semibold text-slate-800">Legende</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="rounded bg-brand-700 px-1 text-[10px] font-bold text-white">OP</span> OP-Zeit des Saals
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-4 w-6 rounded border-l-4 border-l-brand-500 bg-white ring-1 ring-slate-200" /> Besetzter Dienst (Dienstzeit)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="rounded bg-red-600 px-1 text-[10px] font-bold text-white">LÜCKE</span>
              <span className="h-4 w-6 rounded border-2 border-dashed border-red-400 bg-red-50" /> Niemand eingeteilt
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-4 w-6 rounded border-2 border-amber-400 bg-white" /> Geändert seit letzter Veröffentlichung
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-sky-500" /> Pflege <span className="ml-1 size-2 rounded-full bg-indigo-500" /> Arzt
            </span>
            <span className="text-slate-500">Lücke anklicken = Person wählen · Person aus der Seitenleiste auf eine Lücke ziehen = zuweisen</span>
          </div>
        ) : null}
      </div>

      {/* ── Ansicht + Personal-Seitenleiste ── */}
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          {params.view !== "monat" && data.roomDays.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
              <p className="text-sm text-slate-600">In diesem Zeitraum gibt es noch keine Saal-Programme{filtered ? " (mit diesen Filtern)" : ""}.</p>
              {canEdit ? (
                <div className="mt-3 flex justify-center gap-2">
                  <button
                    onClick={() => setPanel("template")}
                    className="inline-flex items-center gap-1.5 rounded-md border border-brand-600 px-3 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-50"
                  >
                    <Wand2 className="size-4" /> Vorlage anwenden
                  </button>
                  <button
                    onClick={() => setProgram({ date: params.date })}
                    className="inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700"
                  >
                    <Plus className="size-4" /> Saal-Programm anlegen
                  </button>
                </div>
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
        </div>
        {showSidebar && sidebar ? (
          <div className="hidden lg:block">
            <StaffSidebar persons={data.persons} weekDays={data.weekProgramDays} canEdit={canEdit} onCollapse={() => setSidebar(false)} />
          </div>
        ) : null}
      </div>

      {/* ── Dialoge & Drawer ── */}
      {slotCtx ? (
        <AssignDialog
          key={slotCtx.ctx.slot.id + (slotCtx.ctx.slot.assignee?.assignmentId ?? "") + slotCtx.suggest}
          ctx={slotCtx.ctx}
          initialSuggest={slotCtx.suggest}
          canEdit={canEdit}
          publishedLabel={publishedLabel}
          onClose={() => setSlotCtx(null)}
          onDone={(m) => {
            setSlotCtx(null);
            refresh(m);
          }}
          onNoteSent={() => startTransition(() => router.refresh())}
        />
      ) : null}

      {program ? (
        <ProgramDrawer
          data={data}
          prefill={program}
          onClose={() => setProgram(null)}
          onDone={(m, date) => {
            setProgram(null);
            setToast({ text: m, tone: "info" });
            startTransition(() => {
              if (params.view === "tag" && date === params.date) router.refresh();
              else router.push(planHref(params, { view: "tag", date }), { scroll: false });
            });
          }}
        />
      ) : null}

      {saveTpl ? (
        <SaveTemplateDialog
          rd={saveTpl}
          onClose={() => setSaveTpl(null)}
          onDone={(m) => {
            setSaveTpl(null);
            refresh(m);
          }}
        />
      ) : null}

      {panel === "template" ? (
        <TemplateDrawer
          data={data}
          dateIso={params.view === "monat" ? todayIso : params.date}
          onClose={() => setPanel(null)}
          onDone={(m) => {
            setPanel(null);
            refresh(m);
          }}
        />
      ) : null}
      {panel === "check" ? <CheckDrawer check={check} params={params} onClose={() => setPanel(null)} /> : null}
      {panel === "publish" ? (
        <PublishDialog
          status={status}
          check={check}
          onClose={() => setPanel(null)}
          onDone={(m) => {
            setPanel(null);
            refresh(m);
          }}
        />
      ) : null}
      {panel === "history" ? <HistoryDrawer canAudit={canAudit} onClose={() => setPanel(null)} /> : null}

      {personNote ? (
        <PersonNoteDialog
          person={personNote}
          weekStart={mondayIso(params.date)}
          onClose={() => setPersonNote(null)}
          onDone={(m) => {
            setPersonNote(null);
            refresh(m);
          }}
        />
      ) : null}

      {confirm ? (
        <ConfirmWarnings
          title={confirm.title}
          warnings={confirm.warnings}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            const run = confirm.run;
            setConfirm(null);
            run();
          }}
        />
      ) : null}

      {toast ? (
        <div
          role="status"
          className={`pointer-events-none fixed right-6 bottom-6 z-[60] max-w-md rounded-lg px-4 py-2.5 text-sm text-white shadow-lg ${toast.tone === "error" ? "bg-red-700" : "bg-slate-900"}`}
        >
          {toast.text}
        </div>
      ) : null}
    </div>
  );
}

function StepNo({ n, state }: { n: number; state: "idle" | "active" | "done" | "warn" | "error" }) {
  const cls = {
    idle: "bg-slate-100 text-slate-500 ring-slate-200",
    active: "bg-brand-600 text-white ring-brand-600",
    done: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    warn: "bg-amber-100 text-amber-800 ring-amber-300",
    error: "bg-red-600 text-white ring-red-600",
  }[state];
  return <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ring-1 ${cls}`}>{n}</span>;
}

function StepArrow() {
  return (
    <div className="hidden items-center text-slate-300 md:flex" aria-hidden>
      <ChevronRight className="size-4" />
    </div>
  );
}
