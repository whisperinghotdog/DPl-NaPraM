"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Activity, Building2, CalendarDays, Crosshair, DoorOpen, Eye, MapPin, Minus, Move3d, Plus, RotateCcw, Users, X } from "lucide-react";

export type MapLocation = {
  id: string;
  code: string;
  name: string;
  address: string | null;
  mapX: number | null;
  mapY: number | null;
  rooms: string[];
  staff: number;
  today: { plannedSlots: number; openGaps: number; onDuty: number; openRequests: number } | null;
};

type Props = { locations: MapLocation[]; canPlan: boolean; canLive: boolean; canEdit: boolean; versionLabel: string | null };

/** Kartengrafik: mit Higgsfield (GPT Image 2.6) erzeugte, fiktive Draufsicht – liegt lokal unter /public */
const MAP_IMAGE = "/karte/standorte-karte.jpg";
const MAP_RATIO = 1344 / 752;

type View = { tilt: number; rot: number; zoom: number };
const VIEW_3D: View = { tilt: 52, rot: -18, zoom: 1 };
const VIEW_TOP: View = { tilt: 0, rot: 0, zoom: 1 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Standorte ohne festgelegte Position: gleichmäßig auf einem Kreis um die Kartenmitte */
function positionOf(l: MapLocation, i: number, total: number): { x: number; y: number; auto: boolean } {
  if (l.mapX !== null && l.mapY !== null) return { x: l.mapX, y: l.mapY, auto: false };
  const a = (i / Math.max(total, 1)) * Math.PI * 2;
  return { x: 50 + Math.cos(a) * 22, y: 50 + Math.sin(a) * 22, auto: true };
}

export function LocationMap3D({ locations, canPlan, canLive, canEdit, versionLabel }: Props) {
  const router = useRouter();
  const [view, setView] = useState<View>(VIEW_3D);
  const [selected, setSelected] = useState<string | null>(locations[0]?.id ?? null);
  const [placing, setPlacing] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const [imgOk, setImgOk] = useState(true);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean } | null>(null);
  const planeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 4500);
    return () => clearTimeout(t);
  }, [message]);

  // Bild vorab prüfen → bei Fehler neutraler Kartenhintergrund statt leerer Fläche
  useEffect(() => {
    const img = new Image();
    img.onerror = () => setImgOk(false);
    img.src = MAP_IMAGE;
  }, []);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (placing) return;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, view, moved: false };
    setDragging(true);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    setView({ ...d.view, rot: d.view.rot + dx * 0.3, tilt: clamp(d.view.tilt - dy * 0.3, 0, 68) });
  };
  const onPointerUp = () => {
    drag.current = null;
    setDragging(false);
  };

  const zoomBy = (f: number) => setView((v) => ({ ...v, zoom: clamp(Math.round(v.zoom * f * 100) / 100, 0.6, 2.2) }));

  const startPlacing = (id: string) => {
    setPlacing(id);
    setSelected(id);
    setView(VIEW_TOP);
    setMessage({ tone: "info", text: "Draufsicht aktiv – klicken Sie auf die Stelle der Karte, an der der Standort liegt." });
  };

  const place = useCallback(
    async (e: React.MouseEvent<HTMLDivElement>) => {
      if (!placing || !planeRef.current) return;
      const r = planeRef.current.getBoundingClientRect();
      const mapX = clamp(((e.clientX - r.left) / r.width) * 100, 0, 100);
      const mapY = clamp(((e.clientY - r.top) / r.height) * 100, 0, 100);
      const id = placing;
      setPlacing(null);
      const res = await fetch("/api/setup/locations/position", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, mapX, mapY }),
      });
      if (res.ok) {
        setMessage({ tone: "info", text: "Position gespeichert." });
        setView(VIEW_3D);
        router.refresh();
      } else {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        setMessage({ tone: "error", text: b.error ?? "Position konnte nicht gespeichert werden." });
      }
    },
    [placing, router],
  );

  const sel = locations.find((l) => l.id === selected) ?? null;
  const counterRotate = `rotateZ(${-view.rot}deg) rotateX(${-view.tilt}deg)`;

  if (!locations.length) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
        Noch keine Standorte angelegt.{" "}
        {canEdit ? (
          <Link href="/einrichtung" className="font-medium text-brand-700 hover:underline">
            Jetzt in der Einrichtung anlegen →
          </Link>
        ) : null}
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      {/* ── Karte ── */}
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-gradient-to-b from-slate-100 to-slate-200 shadow-sm">
        <div
          className={`relative h-[420px] select-none sm:h-[560px] ${placing ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"}`}
          style={{ perspective: "1400px", touchAction: "none" }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          role="application"
          aria-label="3D-Standortkarte. Ziehen zum Drehen und Kippen, Plus und Minus zum Zoomen."
        >
          <div className="absolute inset-0 flex items-center justify-center" style={{ transformStyle: "preserve-3d" }}>
            <div
              ref={planeRef}
              onClick={place}
              className="relative rounded-lg shadow-[0_40px_80px_-20px_rgba(15,23,42,0.45)] transition-transform duration-300 ease-out"
              style={{
                width: "min(92%, 960px)",
                aspectRatio: `${MAP_RATIO}`,
                transformStyle: "preserve-3d",
                transform: `scale(${view.zoom}) rotateX(${view.tilt}deg) rotateZ(${view.rot}deg)`,
                transitionDuration: dragging ? "0ms" : undefined,
                backgroundImage: imgOk
                  ? `url(${MAP_IMAGE})`
                  : "linear-gradient(135deg,#eef2f0 25%,#e6ece9 25%,#e6ece9 50%,#eef2f0 50%,#eef2f0 75%,#e6ece9 75%)",
                backgroundSize: imgOk ? "cover" : "40px 40px",
              }}
            >
              {/* Kartenrand als „Tischplatte“ für den 3D-Eindruck */}
              <div className="pointer-events-none absolute inset-0 rounded-lg ring-1 ring-black/10" />
              <div
                className="pointer-events-none absolute inset-x-0 top-full h-3 origin-top rounded-b-lg bg-slate-400/70"
                style={{ transform: "rotateX(-90deg)" }}
                aria-hidden
              />

              {locations.map((l, i) => {
                const pos = positionOf(l, i, locations.length);
                const active = l.id === selected;
                const gaps = l.today?.openGaps ?? 0;
                return (
                  <div key={l.id} className="absolute" style={{ left: `${pos.x}%`, top: `${pos.y}%`, transformStyle: "preserve-3d" }}>
                    {/* Schatten auf der Kartenebene */}
                    <div className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-900/30 blur-[2px]" style={{ width: 26, height: 10 }} />
                    {/* Aufrecht stehender Pin (dreht sich zur Kamera) */}
                    <div className="absolute" style={{ transform: counterRotate, transformOrigin: "0 0", transformStyle: "preserve-3d" }}>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!placing) setSelected(l.id);
                        }}
                        className="group absolute bottom-0 left-0 flex -translate-x-1/2 flex-col items-center focus:outline-none"
                        aria-label={`${l.name}${gaps ? `, ${gaps} offene Lücken heute` : ""}`}
                        aria-pressed={active}
                      >
                        <span
                          className={`mb-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-semibold shadow-md ring-1 transition ${
                            active ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-800 ring-slate-200 group-hover:ring-brand-300"
                          }`}
                        >
                          {l.name}
                          {gaps ? <span className="ml-1.5 rounded bg-red-600 px-1 text-[10px] text-white">{gaps} Lücke{gaps === 1 ? "" : "n"}</span> : null}
                          {pos.auto ? <span className="ml-1.5 font-normal text-amber-600">(Position offen)</span> : null}
                        </span>
                        <MapPin
                          className={`drop-shadow-md transition group-hover:-translate-y-0.5 group-focus-visible:-translate-y-0.5 ${active ? "size-11" : "size-9"} ${
                            gaps ? "fill-red-500 text-red-800" : "fill-brand-500 text-brand-800"
                          }`}
                          strokeWidth={1.5}
                          aria-hidden
                        />
                        {/* Stiel bis zur Kartenebene */}
                        <span className="-mt-1 h-3 w-0.5 rounded-full bg-slate-700/60" aria-hidden />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* ── Kartensteuerung ── */}
        <div className="absolute left-3 top-3 flex flex-col gap-1 rounded-lg border border-slate-200 bg-white/95 p-1 shadow-sm backdrop-blur">
          <CtrlButton label="Vergrößern" onClick={() => zoomBy(1.15)}>
            <Plus className="size-4" />
          </CtrlButton>
          <CtrlButton label="Verkleinern" onClick={() => zoomBy(1 / 1.15)}>
            <Minus className="size-4" />
          </CtrlButton>
          <div className="my-0.5 h-px bg-slate-200" />
          <CtrlButton label="3D-Ansicht" active={view.tilt > 0} onClick={() => setView(VIEW_3D)}>
            <Move3d className="size-4" />
          </CtrlButton>
          <CtrlButton label="Draufsicht" active={view.tilt === 0} onClick={() => setView({ ...VIEW_TOP, zoom: view.zoom })}>
            <Eye className="size-4" />
          </CtrlButton>
          <CtrlButton label="Ansicht zurücksetzen" onClick={() => setView(VIEW_3D)}>
            <RotateCcw className="size-4" />
          </CtrlButton>
        </div>

        <div className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-white/90 px-2.5 py-1.5 text-[11px] text-slate-600 shadow-sm">
          Ziehen = drehen &amp; kippen · +/− = zoomen · Kartengrafik: Higgsfield (fiktiv, nicht maßstabsgetreu)
        </div>

        {placing ? (
          <div className="absolute inset-x-3 top-3 ml-14 flex items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 shadow ring-1 ring-amber-200">
            <span className="inline-flex items-center gap-2">
              <Crosshair className="size-4" /> Klicken Sie auf die Karte, um den Pin zu setzen.
            </span>
            <button onClick={() => setPlacing(null)} className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium hover:bg-amber-100">
              <X className="size-3.5" /> Abbrechen
            </button>
          </div>
        ) : null}

        {message ? (
          <div
            className={`absolute bottom-3 right-3 max-w-sm rounded-lg px-3 py-2 text-sm shadow-lg ${message.tone === "error" ? "bg-red-600 text-white" : "bg-slate-900 text-white"}`}
            role="status"
          >
            {message.text}
          </div>
        ) : null}
      </div>

      {/* ── Liste & Details ── */}
      <aside className="space-y-3">
        <div className="rounded-xl border border-slate-200 bg-white p-2">
          <div className="px-2 pb-1 pt-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Standorte ({locations.length})</div>
          <ul>
            {locations.map((l) => (
              <li key={l.id}>
                <button
                  onClick={() => setSelected(l.id)}
                  aria-current={l.id === selected ? "true" : undefined}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm ${l.id === selected ? "bg-brand-50 font-medium text-brand-800" : "text-slate-700 hover:bg-slate-50"}`}
                >
                  <MapPin className={`size-4 shrink-0 ${l.today?.openGaps ? "text-red-600" : "text-brand-600"}`} aria-hidden />
                  <span className="truncate">{l.name}</span>
                  {l.today?.openGaps ? (
                    <span className="ml-auto rounded-full bg-red-50 px-1.5 text-[11px] font-semibold text-red-700 ring-1 ring-red-200">{l.today.openGaps}</span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </div>

        {sel ? (
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="location-detail">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-50">
                <Building2 className="size-5 text-brand-700" aria-hidden />
              </span>
              <div className="min-w-0">
                <h2 className="font-semibold text-slate-900">{sel.name}</h2>
                <div className="text-xs text-slate-500">
                  Kürzel {sel.code}
                  {sel.address ? ` · ${sel.address}` : ""}
                </div>
              </div>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
              <Fact icon={<DoorOpen className="size-4" />} label="OP-Säle" value={sel.rooms.length} />
              <Fact icon={<Users className="size-4" />} label="Stammpersonal" value={sel.staff} />
              {sel.today ? (
                <>
                  <Fact icon={<Activity className="size-4" />} label="Jetzt im Dienst" value={sel.today.onDuty} />
                  <Fact
                    icon={<CalendarDays className="size-4" />}
                    label="Lücken heute"
                    value={sel.today.openGaps}
                    tone={sel.today.openGaps ? "danger" : "success"}
                  />
                </>
              ) : null}
            </dl>

            {sel.rooms.length ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {sel.rooms.map((r) => (
                  <span key={r} className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">
                    {r}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-xs text-amber-700">Noch kein Saal angelegt.</p>
            )}

            {sel.today ? (
              <p className="mt-3 text-[11px] text-slate-500">
                Heute laut veröffentlichtem Plan {versionLabel ?? "–"}: {sel.today.plannedSlots} Dienste geplant
                {sel.today.openRequests ? ` · ${sel.today.openRequests} offene${sel.today.openRequests === 1 ? "r Antrag" : " Anträge"}` : ""}.
              </p>
            ) : null}

            <div className="mt-4 flex flex-col gap-2">
              {canPlan ? (
                <Link
                  href={`/dienstplan?loc=${encodeURIComponent(sel.code)}`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700"
                >
                  <CalendarDays className="size-4" /> Dienstplan dieses Standorts
                </Link>
              ) : null}
              {canLive ? (
                <Link
                  href="/live-auswertung?tab=live"
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Activity className="size-4" /> Live-Übersicht heute
                </Link>
              ) : null}
              {canEdit ? (
                <button
                  onClick={() => startPlacing(sel.id)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-dashed border-slate-300 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
                >
                  <Crosshair className="size-4" /> Position auf der Karte festlegen
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </aside>
    </div>
  );
}

function CtrlButton({ label, onClick, active, children }: { label: string; onClick: () => void; active?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`flex size-8 items-center justify-center rounded-md ${active ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}
    >
      {children}
    </button>
  );
}

function Fact({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: number; tone?: "danger" | "success" }) {
  const color = tone === "danger" ? "text-red-700" : tone === "success" ? "text-emerald-700" : "text-slate-900";
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <dt className="flex items-center gap-1.5 text-xs text-slate-500">
        <span className="text-slate-400" aria-hidden>
          {icon}
        </span>
        {label}
      </dt>
      <dd className={`tabular text-lg font-semibold ${color}`}>{value}</dd>
    </div>
  );
}
