"use client";

import { useMemo, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import type { PlanData } from "@/lib/plan/data";
import { PROFESSION_LABELS } from "@/lib/permissions";
import { Modal } from "./modal";
import type { ProgramPrefill } from "./shared";

type Group = "PFLEGE" | "ARZT";
type Row = { key: number; group: Group; qualificationId: string; shiftStart: string; shiftEnd: string; label: string; count: number };

type Props = {
  data: PlanData;
  prefill: ProgramPrefill;
  onClose: () => void;
  onDone: (message: string, date: string) => void;
};

const field = "w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100";
const lbl = "mb-1 block text-xs font-medium text-slate-600";

/** Drawer: Saal-Programm (OP-Zeit) + ein oder mehrere Bedarfe mit eigener Dienstzeit anlegen */
export function ProgramDrawer({ data, prefill, onClose, onDone }: Props) {
  const rooms = data.editor.rooms;
  const quals = data.editor.qualifications;
  const initialRoom = rooms.find((r) => r.id === prefill.roomId) ?? rooms[0];
  const qualFor = (g: Group, code?: string) => quals.find((q) => q.group === g && (!code || q.name === code))?.id ?? "";

  const [locationId, setLocationId] = useState(initialRoom?.locationId ?? "");
  const [roomId, setRoomId] = useState(initialRoom?.id ?? "");
  const [date, setDate] = useState(prefill.date);
  const [opStart, setOpStart] = useState("07:30");
  const [opEnd, setOpEnd] = useState("15:30");
  const [rows, setRows] = useState<Row[]>([
    { key: 1, group: "PFLEGE", qualificationId: qualFor("PFLEGE", "Anästhesiepflege"), shiftStart: "06:40", shiftEnd: "16:00", label: "", count: 1 },
    { key: 2, group: "ARZT", qualificationId: qualFor("ARZT", "Facharzt Anästhesie"), shiftStart: "07:15", shiftEnd: "15:45", label: "", count: 1 },
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const locations = useMemo(() => {
    const m = new Map<string, string>();
    rooms.forEach((r) => m.set(r.locationId, r.locationName));
    return [...m.entries()];
  }, [rooms]);
  const roomsOfLocation = rooms.filter((r) => r.locationId === locationId);
  const existing = data.roomDays.find((rd) => rd.roomId === roomId && rd.date === date);

  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const totalSlots = rows.reduce((n, r) => n + r.count, 0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!roomId) return setError("Bitte einen Saal wählen.");
    if (opEnd <= opStart) return setError("OP-Ende muss nach OP-Beginn liegen.");
    for (const [i, r] of rows.entries()) {
      if (r.shiftEnd <= r.shiftStart) return setError(`Bedarf ${i + 1}: Dienstende muss nach Dienstbeginn liegen.`);
    }
    setBusy(true);
    const slots = rows.flatMap((r) =>
      Array.from({ length: r.count }, () => ({
        group: r.group,
        qualificationId: r.qualificationId || null,
        shiftStart: r.shiftStart,
        shiftEnd: r.shiftEnd,
        label: r.label,
      })),
    );
    const res = await fetch("/api/room-schedules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomId, date, opStart, opEnd, slots }),
    });
    setBusy(false);
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      return setError(body.error ?? `Fehler ${res.status}`);
    }
    const out = (await res.json()) as { slotIds: string[]; updatedExisting: boolean };
    const room = rooms.find((r) => r.id === roomId)?.name ?? "Saal";
    onDone(
      out.updatedExisting
        ? `${room}: ${out.slotIds.length} Bedarf(e) ergänzt`
        : `${room}: Saal-Programm mit ${out.slotIds.length} Bedarf(en) angelegt`,
      date,
    );
  }

  return (
    <Modal
      variant="drawer"
      title="Saal-Programm / Bedarf"
      subtitle="OP-Zeit des Saals und Bedarfe mit eigener Dienstzeit"
      onClose={onClose}
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500">{totalSlots} Bedarf{totalSlots === 1 ? "" : "e"} werden als offene Lücken angelegt.</span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100">
              Abbrechen
            </button>
            <button
              type="submit"
              form="program-form"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : null}
              Speichern
            </button>
          </div>
        </div>
      }
    >
      <form id="program-form" onSubmit={submit} className="space-y-6">
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-semibold text-slate-800">Saal & Tag</legend>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={lbl} htmlFor="pd-loc">Standort</label>
              <select
                id="pd-loc"
                className={field}
                value={locationId}
                onChange={(e) => {
                  setLocationId(e.target.value);
                  setRoomId(rooms.find((r) => r.locationId === e.target.value)?.id ?? "");
                }}
              >
                {locations.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={lbl} htmlFor="pd-room">Saal</label>
              <select id="pd-room" className={field} value={roomId} onChange={(e) => setRoomId(e.target.value)}>
                {roomsOfLocation.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2">
              <label className={lbl} htmlFor="pd-date">Datum</label>
              <input id="pd-date" type="date" required className={field} value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>
          {existing ? (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Für diesen Saal besteht an dem Tag schon ein Programm (OP {existing.opStartLabel}–{existing.opEndLabel}, {existing.slots.length} Bedarfe).
              Neue Bedarfe werden ergänzt; eine geänderte OP-Zeit wird übernommen.
            </p>
          ) : null}
        </fieldset>

        <fieldset>
          <legend className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
            <span className="rounded bg-brand-600 px-1.5 text-[11px] font-semibold text-white">OP</span> Reine OP-Zeit des Saals
          </legend>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={lbl} htmlFor="pd-ops">OP-Beginn</label>
              <input id="pd-ops" type="time" required className={field} value={opStart} onChange={(e) => setOpStart(e.target.value)} />
            </div>
            <div>
              <label className={lbl} htmlFor="pd-ope">OP-Ende</label>
              <input id="pd-ope" type="time" required className={field} value={opEnd} onChange={(e) => setOpEnd(e.target.value)} />
            </div>
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-slate-800">Bedarfe (eigene Dienstzeit)</legend>
          <div className="space-y-3">
            {rows.map((r, i) => (
              <div key={r.key} className={`rounded-lg border border-l-4 border-slate-200 p-3 ${r.group === "PFLEGE" ? "border-l-sky-500" : "border-l-indigo-500"}`}>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500">Bedarf {i + 1}</span>
                  <button
                    type="button"
                    onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                    aria-label={`Bedarf ${i + 1} entfernen`}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="col-span-2 sm:col-span-1">
                    <label className={lbl}>Berufsgruppe</label>
                    <select
                      className={field}
                      value={r.group}
                      onChange={(e) => {
                        const g = e.target.value as Group;
                        update(r.key, { group: g, qualificationId: qualFor(g) });
                      }}
                    >
                      <option value="PFLEGE">{PROFESSION_LABELS.PFLEGE}</option>
                      <option value="ARZT">Arzt / Ärztin</option>
                    </select>
                  </div>
                  <div className="col-span-2 sm:col-span-3">
                    <label className={lbl}>Erforderliche Qualifikation</label>
                    <select className={field} value={r.qualificationId} onChange={(e) => update(r.key, { qualificationId: e.target.value })}>
                      <option value="">– keine Vorgabe –</option>
                      {quals
                        .filter((q) => !q.group || q.group === r.group)
                        .map((q) => (
                          <option key={q.id} value={q.id}>
                            {q.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className={lbl}>Dienstbeginn</label>
                    <input type="time" required className={field} value={r.shiftStart} onChange={(e) => update(r.key, { shiftStart: e.target.value })} />
                  </div>
                  <div>
                    <label className={lbl}>Dienstende</label>
                    <input type="time" required className={field} value={r.shiftEnd} onChange={(e) => update(r.key, { shiftEnd: e.target.value })} />
                  </div>
                  <div>
                    <label className={lbl}>Anzahl</label>
                    <input
                      type="number"
                      min={1}
                      max={4}
                      className={field}
                      value={r.count}
                      onChange={(e) => update(r.key, { count: Math.min(4, Math.max(1, Number(e.target.value) || 1)) })}
                    />
                  </div>
                  <div>
                    <label className={lbl}>Bezeichnung (optional)</label>
                    <input className={field} value={r.label} placeholder="z. B. Einleitung" onChange={(e) => update(r.key, { label: e.target.value })} />
                  </div>
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setRows((rs) => [
                  ...rs,
                  { key: Math.max(0, ...rs.map((x) => x.key)) + 1, group: "PFLEGE", qualificationId: qualFor("PFLEGE"), shiftStart: "06:40", shiftEnd: "16:00", label: "", count: 1 },
                ])
              }
              className="inline-flex items-center gap-1 rounded-md border border-dashed border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
            >
              <Plus className="size-4" /> Weiteren Bedarf
            </button>
          </div>
        </fieldset>

        {error ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div> : null}
      </form>
    </Modal>
  );
}
