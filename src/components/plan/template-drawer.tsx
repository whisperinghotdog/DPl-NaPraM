"use client";

import { useEffect, useState } from "react";
import { Loader2, Wand2 } from "lucide-react";
import type { PlanData } from "@/lib/plan/data";
import { addDaysIso, formatIsoDay, mondayIso } from "@/lib/plan/params";
import { PROFESSION_LABELS } from "@/lib/permissions";
import type { TemplateOption } from "@/lib/plan/types";
import { Modal } from "./modal";

type Props = { data: PlanData; dateIso: string; onClose: () => void; onDone: (message: string) => void };

const field = "w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100";

/** Vorlage anwenden: Saal + Tage der Woche + Vorlage → Saal-Programme mit offenen Bedarfen im Entwurf */
export function TemplateDrawer({ data, dateIso, onClose, onDone }: Props) {
  const rooms = data.editor.rooms;
  const [templates, setTemplates] = useState<TemplateOption[] | null>(null);
  const [templateId, setTemplateId] = useState("");
  const [roomId, setRoomId] = useState(rooms[0]?.id ?? "");
  const monday = mondayIso(dateIso);
  const weekDays = [0, 1, 2, 3, 4, 5].map((i) => addDaysIso(monday, i));
  const [days, setDays] = useState<string[]>(weekDays.slice(0, 5));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/templates")
      .then((r) => r.json())
      .then((t: TemplateOption[]) => {
        if (!alive) return;
        setTemplates(t);
        setTemplateId(t.find((x) => x.name === "Standard-OP-Tag")?.id ?? t[0]?.id ?? "");
      });
    return () => {
      alive = false;
    };
  }, []);

  const tpl = templates?.find((t) => t.id === templateId);
  const existing = new Set(data.roomDays.filter((rd) => rd.roomId === roomId).map((rd) => rd.date));
  const effective = days.filter((d) => !existing.has(d));
  const slotsPerDay = tpl?.demands.reduce((n, d) => n + d.count, 0) ?? 0;

  async function apply() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/templates/apply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ templateId, roomId, dates: days }),
    });
    setBusy(false);
    const body = (await res.json().catch(() => ({}))) as { created?: string[]; skipped?: string[]; slots?: number; error?: string };
    if (!res.ok) return setError(body.error ?? `Fehler ${res.status}`);
    const room = rooms.find((r) => r.id === roomId)?.name ?? "Saal";
    onDone(
      `„${tpl?.name}“ auf ${room}: ${body.created?.length ?? 0} Tag(e), ${body.slots ?? 0} offene Bedarfe angelegt` +
        (body.skipped?.length ? ` · ${body.skipped.length} Tag(e) übersprungen (Programm vorhanden)` : ""),
    );
  }

  return (
    <Modal
      variant="drawer"
      title="Vorlage anwenden"
      subtitle="Legt Saal-Programm und alle Bedarfe als offene Lücken im Entwurf an."
      onClose={onClose}
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            {effective.length} Tag(e) × {slotsPerDay} Bedarfe = <strong>{effective.length * slotsPerDay}</strong> neue Lücken
          </span>
          <button
            onClick={apply}
            disabled={busy || !tpl || effective.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />}
            Anwenden
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600" htmlFor="tpl-select">
            Vorlage
          </label>
          {!templates ? (
            <Loader2 className="size-4 animate-spin text-slate-400" />
          ) : (
            <select id="tpl-select" className={field} value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · OP {t.opStart}–{t.opEnd}
                </option>
              ))}
            </select>
          )}
          {tpl ? (
            <div className="mt-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="mb-1.5 flex items-center gap-1.5 font-medium text-slate-800">
                <span className="rounded bg-brand-600 px-1 text-[10px] font-semibold text-white">OP</span>
                {tpl.opStart}–{tpl.opEnd}
              </div>
              <ul className="space-y-1">
                {tpl.demands.map((d, i) => (
                  <li key={i} className="flex items-center gap-2 text-slate-700">
                    <span className={`size-1.5 rounded-full ${d.group === "PFLEGE" ? "bg-sky-500" : "bg-indigo-500"}`} />
                    {d.count > 1 ? `${d.count}× ` : ""}
                    {PROFESSION_LABELS[d.group]} · {d.qualification ?? "ohne Vorgabe"}
                    <span className="tabular ml-auto text-slate-500">
                      {d.start}–{d.end}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 text-[11px] text-slate-400">
                Herkunft: {tpl.origin}
                {tpl.variants > 1 ? ` (${tpl.variants} gleiche Einträge)` : ""}
              </div>
            </div>
          ) : null}
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600" htmlFor="tpl-room">
            Saal
          </label>
          <select id="tpl-room" className={field} value={roomId} onChange={(e) => setRoomId(e.target.value)}>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.locationName} · {r.name}
              </option>
            ))}
          </select>
        </div>

        <fieldset>
          <legend className="mb-1 text-xs font-medium text-slate-600">
            Tage (Woche ab {formatIsoDay(monday, { day: "2-digit", month: "2-digit" })})
          </legend>
          <div className="mb-2 flex gap-2 text-xs">
            <button type="button" onClick={() => setDays(weekDays.slice(0, 5))} className="rounded border border-slate-200 px-2 py-0.5 hover:bg-slate-50">
              Mo–Fr
            </button>
            <button type="button" onClick={() => setDays([])} className="rounded border border-slate-200 px-2 py-0.5 hover:bg-slate-50">
              keine
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {weekDays.map((d) => {
              const has = existing.has(d);
              const on = days.includes(d);
              return (
                <label
                  key={d}
                  className={`flex cursor-pointer flex-col items-center rounded-md border px-2 py-2 text-xs ${
                    on ? (has ? "border-slate-300 bg-slate-100 text-slate-400" : "border-brand-500 bg-brand-50 text-brand-700") : "border-slate-200 text-slate-600"
                  }`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={on}
                    onChange={(e) => setDays((ds) => (e.target.checked ? [...ds, d] : ds.filter((x) => x !== d)))}
                  />
                  <span className="font-semibold">{formatIsoDay(d, { weekday: "short" })}</span>
                  <span>{formatIsoDay(d, { day: "2-digit", month: "2-digit" })}</span>
                  {has ? <span className="mt-0.5 text-[10px]">belegt</span> : null}
                </label>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">Tage mit vorhandenem Programm in diesem Saal werden übersprungen (keine doppelten Bedarfe).</p>
        </fieldset>
        {error ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div> : null}
      </div>
    </Modal>
  );
}
