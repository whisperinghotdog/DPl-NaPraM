"use client";

import { ChevronLeft, ChevronRight, Columns3, Send } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import type { ActionResult, PlanActions } from "@/lib/action-types";
import { addDays, formatDate, formatDuration } from "@/lib/domain/time";
import type { CellInput, WeekPlan } from "@/lib/server/plan";
import type { RequestView } from "@/lib/server/requests";
import type { TemplateView } from "@/lib/server/templates";
import { cn } from "@/lib/utils";
import { Inbox } from "./inbox";
import { Matrix } from "./matrix";

export interface PlanBoardProps {
  initialPlan: WeekPlan;
  initialRequests: RequestView[];
  initialTemplates: TemplateView[];
  actions: PlanActions;
}

/** Arbeitgeber-Ansicht: Matrix, Spalten-Gruppierung, Vorlagen/Rollout, Veröffentlichung und Antrags-Inbox. */
export function PlanBoard({ initialPlan, initialRequests, initialTemplates, actions }: PlanBoardProps) {
  const [plan, setPlan] = useState(initialPlan);
  const [requests, setRequests] = useState(initialRequests);
  const [templates, setTemplates] = useState(initialTemplates);
  const [grouped, setGrouped] = useState(false);
  const [message, setMessage] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const [templateName, setTemplateName] = useState("");
  const [templateId, setTemplateId] = useState(initialTemplates[0]?.id ?? "");
  const [weeks, setWeeks] = useState(4);
  const [pending, startTransition] = useTransition();

  const weekStart = plan.weekStart;
  const selectedTemplateId = templates.some((t) => t.id === templateId) ? templateId : (templates[0]?.id ?? "");

  function perform<T>(call: () => Promise<ActionResult<T>>, onSuccess: (data: T) => string | null) {
    startTransition(async () => {
      const result = await call();
      if (result.ok) {
        const info = onSuccess(result.data);
        setMessage(info ? { kind: "info", text: info } : null);
      } else {
        setMessage({ kind: "error", text: result.error });
      }
    });
  }

  const commit = (inputs: CellInput[]) =>
    perform(
      () => actions.saveCells(weekStart, inputs),
      (data) => {
        setPlan(data);
        return null;
      },
    );

  const decide = (requestId: string, approve: boolean) =>
    perform(
      () => actions.decideRequest(requestId, approve, weekStart),
      (data) => {
        setPlan(data.plan);
        setRequests(data.requests);
        return approve ? "Antrag genehmigt." : "Antrag abgelehnt.";
      },
    );

  const publish = () =>
    perform(
      () => actions.publishWeek(weekStart),
      (data) => {
        setPlan(data.plan);
        return `Woche veröffentlicht – ${data.notified} Mitarbeiter benachrichtigt.`;
      },
    );

  const saveTemplate = () =>
    perform(
      () => actions.saveTemplate(templateName, weekStart),
      (data) => {
        setTemplates(data);
        setTemplateId(data.find((t) => t.name === templateName.trim())?.id ?? "");
        setTemplateName("");
        return "Vorlage gespeichert.";
      },
    );

  const rollout = () =>
    perform(
      () => actions.rolloutTemplate(selectedTemplateId, weekStart, weeks),
      (data) => {
        setPlan(data.plan);
        return `Vorlage auf ${weeks} Woche(n) ab ${formatDate(weekStart)} übertragen.`;
      },
    );

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="icon" aria-label="Vorherige Woche">
          <Link href={`/plan?week=${addDays(weekStart, -7)}`}>
            <ChevronLeft />
          </Link>
        </Button>
        <div className="min-w-48 text-center text-sm font-semibold">
          KW {plan.calendarWeek} · {formatDate(plan.dates[0])} – {formatDate(plan.dates[plan.dates.length - 1])}
        </div>
        <Button asChild variant="outline" size="icon" aria-label="Nächste Woche">
          <Link href={`/plan?week=${addDays(weekStart, 7)}`}>
            <ChevronRight />
          </Link>
        </Button>
        <Badge variant={plan.published ? "success" : "secondary"}>{plan.published ? "veröffentlicht" : "Entwurf"}</Badge>
        <Button variant="outline" size="sm" aria-pressed={grouped} onClick={() => setGrouped((g) => !g)}>
          <Columns3 /> {grouped ? "Einzelstandorte" : "Sammelspalten"}
        </Button>
        <Button size="sm" onClick={publish} disabled={pending}>
          <Send /> Veröffentlichen
        </Button>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Input aria-label="Vorlagenname" placeholder="Vorlagenname" value={templateName} onChange={(e) => setTemplateName(e.target.value)} className="h-8 w-40 text-xs" />
          <Button variant="outline" size="sm" onClick={saveTemplate} disabled={pending || templateName.trim() === ""}>
            Als Vorlage speichern
          </Button>
          <Select aria-label="Vorlage" value={selectedTemplateId} onChange={(e) => setTemplateId(e.target.value)} className="h-8 w-40 text-xs" disabled={templates.length === 0}>
            {templates.length === 0 && <option value="">keine Vorlage</option>}
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
          <Input aria-label="Anzahl Wochen" type="number" min={1} max={52} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} className="h-8 w-16 text-xs" />
          <Button variant="secondary" size="sm" onClick={rollout} disabled={pending || selectedTemplateId === ""}>
            Ausrollen ab dieser Woche
          </Button>
        </div>
      </div>

      {message && (
        <p role={message.kind === "error" ? "alert" : "status"} className={cn("rounded-md px-3 py-1.5 text-sm", message.kind === "error" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800")}>
          {message.text}
        </p>
      )}

      <div className="flex min-h-0 flex-1 gap-3">
        <div className={cn("min-w-0 flex-1", pending && "opacity-80")}>
          <Matrix plan={plan} grouped={grouped} onCommit={commit} />
          <p className="mt-1 text-xs text-muted-foreground">
            Pfeiltasten/Tab/Enter navigieren · Tippen oder F2 bearbeitet · Entf leert · Strg+C/V kopiert · Einträge per Drag-and-Drop verschieben (Strg = kopieren) · Beispiele: „JaGei-13:00“, „RaNus bis 12“, „UlBac ab 06:15“, „SaHei-U“
          </p>
        </div>
        <aside className="flex w-72 shrink-0 flex-col gap-4 overflow-y-auto">
          <Inbox requests={requests} disabled={pending} onDecide={decide} />
          <section aria-label="Stundenkonten">
            <h2 className="mb-1 text-sm font-semibold">Stundenkonten</h2>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="font-medium">Kürzel</th>
                  <th className="font-medium">Woche Ist/Soll</th>
                  <th className="text-right font-medium">Saldo</th>
                  <th className="text-right font-medium">Urlaub</th>
                </tr>
              </thead>
              <tbody>
                {plan.employees.map((e) => (
                  <tr key={e.id} className="border-t border-border">
                    <td className="py-0.5 font-semibold" title={e.name}>
                      {e.kuerzel} <span className="font-normal text-muted-foreground">{e.qualification}</span>
                    </td>
                    <td>
                      {formatDuration(e.weekActualMinutes)} / {formatDuration(e.weekTargetMinutes)}
                    </td>
                    <td className={cn("text-right", e.balanceMinutes < 0 && "text-red-700")}>{formatDuration(e.balanceMinutes)}</td>
                    <td className="text-right">{e.vacationRemaining}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-1 text-[10px] text-muted-foreground">Saldo zum Ende der angezeigten Woche.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
