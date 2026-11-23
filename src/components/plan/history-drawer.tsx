"use client";

import { useEffect, useState } from "react";
import { ArrowRight, History, Loader2, Lock, ScrollText } from "lucide-react";
import { formatIsoDay } from "@/lib/plan/params";
import type { AuditItem, CompareResponse, VersionListItem } from "@/lib/plan/types";
import { Modal } from "./modal";

type Props = { canAudit: boolean; onClose: () => void };

const dt = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(
        new Date(iso),
      )
    : "–";

/** Versionen & Verlauf: veröffentlichte Versionen (Read-only + Diff) und lesbares Änderungsprotokoll */
export function HistoryDrawer({ canAudit, onClose }: Props) {
  const [tab, setTab] = useState<"versions" | "audit">("versions");
  return (
    <Modal variant="drawer" title="Versionen & Verlauf" onClose={onClose}>
      <div className="mb-4 inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5" role="tablist">
        <TabButton active={tab === "versions"} onClick={() => setTab("versions")} icon={<History className="size-4" />} label="Versionen" />
        <TabButton active={tab === "audit"} onClick={() => setTab("audit")} icon={<ScrollText className="size-4" />} label="Änderungsprotokoll" />
      </div>
      {tab === "versions" ? <VersionsTab /> : <AuditTab canAudit={canAudit} />}
    </Modal>
  );
}

function TabButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm ${active ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
    >
      {icon}
      {label}
    </button>
  );
}

// ───────────── Tab 1: Versionen ─────────────

function VersionsTab() {
  const [list, setList] = useState<VersionListItem[] | null>(null);
  const [selected, setSelected] = useState<VersionListItem | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/plan-versions")
      .then((r) => r.json())
      .then((d: VersionListItem[]) => alive && setList(d));
    return () => {
      alive = false;
    };
  }, []);

  if (!list) return <Spinner />;
  if (selected) {
    return <VersionDetail version={selected} siblings={list.filter((v) => v.weekStart === selected.weekStart && v.id !== selected.id)} onBack={() => setSelected(null)} />;
  }
  return (
    <ul className="space-y-2">
      {list.map((v) => (
        <li key={v.id}>
          <button onClick={() => setSelected(v)} className="flex w-full items-start gap-3 rounded-lg border border-slate-200 p-3 text-left hover:border-slate-300 hover:bg-slate-50">
            <span className="rounded bg-emerald-50 px-2 py-0.5 text-sm font-semibold text-emerald-700 ring-1 ring-emerald-200">{v.label}</span>
            <div className="min-w-0 flex-1 text-sm">
              <div className="font-medium text-slate-800">Woche ab {formatIsoDay(v.weekStart, { day: "2-digit", month: "2-digit", year: "numeric" })}</div>
              <div className="text-xs text-slate-500">
                {dt(v.publishedAt)} · {v.publishedBy ?? "–"} · {v.assignments} Besetzungen
              </div>
              {v.comment ? <div className="mt-1 text-xs italic text-slate-600">„{v.comment}“</div> : null}
            </div>
            <Lock className="mt-1 size-3.5 text-slate-300" aria-label="eingefroren" />
          </button>
        </li>
      ))}
      {list.length === 0 ? <p className="text-sm text-slate-500">Noch keine Veröffentlichung.</p> : null}
    </ul>
  );
}

function VersionDetail({ version, siblings, onBack }: { version: VersionListItem; siblings: VersionListItem[]; onBack: () => void }) {
  const [against, setAgainst] = useState<string>("current");
  const [mode, setMode] = useState<"diff" | "readonly">("diff");
  const key = `${version.id}|${against}`;
  const [result, setResult] = useState<{ key: string; data: CompareResponse | null; error: string | null } | null>(null);
  const data = result?.key === key ? result.data : null;
  const error = result?.key === key ? result.error : null;

  useEffect(() => {
    let alive = true;
    fetch(`/api/plan-versions/${version.id}/compare?with=${against}`)
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? "Fehler");
        return body as CompareResponse;
      })
      .then((d) => alive && setResult({ key: `${version.id}|${against}`, data: d, error: null }))
      .catch((e: Error) => alive && setResult({ key: `${version.id}|${against}`, data: null, error: e.message }));
    return () => {
      alive = false;
    };
  }, [version.id, against]);

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="text-sm text-brand-600 hover:underline">
        ← Alle Versionen
      </button>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded bg-emerald-50 px-2 py-0.5 text-sm font-semibold text-emerald-700 ring-1 ring-emerald-200">{version.label}</span>
        <span className="text-sm text-slate-600">
          {dt(version.publishedAt)} · {version.publishedBy}
        </span>
        <span className="inline-flex items-center gap-1 text-xs text-slate-400">
          <Lock className="size-3" /> eingefroren
        </span>
      </div>
      {version.comment ? <p className="text-sm italic text-slate-600">„{version.comment}“</p> : null}

      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-md border border-slate-200 p-0.5 text-sm">
          <button onClick={() => setMode("diff")} className={`rounded px-2.5 py-1 ${mode === "diff" ? "bg-slate-800 text-white" : "text-slate-600"}`}>
            Vergleich
          </button>
          <button onClick={() => setMode("readonly")} className={`rounded px-2.5 py-1 ${mode === "readonly" ? "bg-slate-800 text-white" : "text-slate-600"}`}>
            Inhalt (nur lesen)
          </button>
        </div>
        {mode === "diff" ? (
          <label className="flex items-center gap-2 text-sm text-slate-600">
            mit
            <select value={against} onChange={(e) => setAgainst(e.target.value)} className="rounded-md border border-slate-300 py-1 pl-2 pr-7 text-sm">
              <option value="current">aktuellem Stand</option>
              {siblings.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {!data && !error ? <Spinner /> : null}
      {data && mode === "diff" ? (
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-800">
            {data.base.label} <ArrowRight className="size-4 text-slate-400" /> {data.against.label}:{" "}
            <span className="font-normal text-slate-600">{data.summary}</span>
          </div>
          {data.rows.length === 0 ? (
            <p className="text-sm text-emerald-700">Keine Unterschiede.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="py-1.5 font-medium">Tag / Saal</th>
                  <th className="py-1.5 font-medium">Änderung</th>
                  <th className="py-1.5 font-medium">{data.base.label}</th>
                  <th className="py-1.5 font-medium">{data.against.label}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((r) => (
                  <tr key={r.slotId + r.kind} className="align-top">
                    <td className="py-1.5 pr-2">
                      <div className="text-slate-800">
                        {r.date ? formatIsoDay(r.date, { weekday: "short", day: "2-digit", month: "2-digit" }) : ""} · {r.room}
                      </div>
                      <div className="tabular text-xs text-slate-500">
                        {r.demand} · {r.time}
                      </div>
                    </td>
                    <td className="py-1.5 pr-2">
                      <span className="rounded bg-amber-50 px-1.5 py-px text-xs text-amber-800 ring-1 ring-amber-200">{r.kind}</span>
                    </td>
                    <td className="py-1.5 pr-2 text-slate-500 line-through decoration-slate-300">{r.before ?? <Gap />}</td>
                    <td className="py-1.5 font-medium text-slate-900">{r.after ?? <Gap />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : null}
      {data && mode === "readonly" ? (
        <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 text-sm">
          {data.entries.map((e) => (
            <li key={e.slotId} className="flex items-center gap-3 px-3 py-1.5">
              <span className="w-24 shrink-0 text-xs text-slate-500">{e.date ? formatIsoDay(e.date, { weekday: "short", day: "2-digit", month: "2-digit" }) : ""}</span>
              <span className="w-36 shrink-0 truncate text-slate-700">{e.room}</span>
              <span className="tabular w-24 shrink-0 text-xs text-slate-500">{e.time}</span>
              <span className="min-w-0 flex-1 truncate">{e.person ?? <Gap />}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Gap() {
  return <span className="rounded bg-red-50 px-1 text-xs font-semibold text-red-700 no-underline">Lücke</span>;
}

// ───────────── Tab 2: Änderungsprotokoll ─────────────

function AuditTab({ canAudit }: { canAudit: boolean }) {
  const [days, setDays] = useState("7");
  const [action, setAction] = useState("ALLE");
  const [data, setData] = useState<{ items: AuditItem[]; actions: { value: string; label: string }[] } | null>(null);

  useEffect(() => {
    if (!canAudit) return;
    let alive = true;
    fetch(`/api/audit?days=${days}&action=${action}`)
      .then((r) => r.json())
      .then((d) => alive && setData(d));
    return () => {
      alive = false;
    };
  }, [days, action, canAudit]);

  if (!canAudit) {
    return <p className="rounded-md bg-slate-100 px-3 py-2 text-sm text-slate-600">Der aktiven Demo-Rolle fehlt das Recht „Protokoll einsehen“.</p>;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3 text-sm">
        <label className="flex items-center gap-2 text-slate-600">
          Zeitraum
          <select value={days} onChange={(e) => setDays(e.target.value)} className="rounded-md border border-slate-300 py-1 pl-2 pr-7 text-sm">
            <option value="1">24 Stunden</option>
            <option value="7">7 Tage</option>
            <option value="30">30 Tage</option>
            <option value="">alles</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-slate-600">
          Aktion
          <select value={action} onChange={(e) => setAction(e.target.value)} className="rounded-md border border-slate-300 py-1 pl-2 pr-7 text-sm">
            <option value="ALLE">alle</option>
            {data?.actions.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!data ? <Spinner /> : null}
      {data?.items.length === 0 ? <p className="text-sm text-slate-500">Keine Einträge im gewählten Zeitraum.</p> : null}
      <ol className="space-y-2">
        {data?.items.map((i) => (
          <li key={i.id} className="rounded-md border border-slate-200 p-3 text-sm">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-semibold text-slate-900">{i.actionLabel}</span>
              <span className="text-xs text-slate-500">
                {dt(i.createdAt)} · {i.actor ?? "System"}
              </span>
            </div>
            {i.before.length || i.after.length ? (
              <div className="mt-1.5 grid gap-2 text-xs sm:grid-cols-[1fr_auto_1fr]">
                <KV rows={i.before} empty="–" muted />
                <ArrowRight className="hidden size-3.5 self-center text-slate-400 sm:block" />
                <KV rows={i.after} empty="–" />
              </div>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

function KV({ rows, empty, muted = false }: { rows: [string, string][]; empty: string; muted?: boolean }) {
  if (rows.length === 0) return <div className="text-slate-400">{empty}</div>;
  return (
    <dl className={`space-y-0.5 rounded bg-slate-50 px-2 py-1 ${muted ? "text-slate-500" : "text-slate-800"}`}>
      {rows.map(([k, v]) => (
        <div key={k} className="flex gap-1.5">
          <dt className="shrink-0 text-slate-500">{k}:</dt>
          <dd className="min-w-0 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Spinner() {
  return (
    <div className="flex items-center gap-2 py-6 text-sm text-slate-500">
      <Loader2 className="size-4 animate-spin" /> Lädt …
    </div>
  );
}
