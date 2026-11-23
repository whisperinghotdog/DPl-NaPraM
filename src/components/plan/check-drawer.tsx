"use client";

import Link from "next/link";
import { Ban, CircleHelp, CircleCheck, TriangleAlert, ArrowRight } from "lucide-react";
import { formatIsoDay, planHref } from "@/lib/plan/params";
import type { CheckIssue, PlanCheck, PlanParams } from "@/lib/plan/types";
import { GapBadge } from "./slot-card";
import { Modal } from "./modal";

type Props = { check: PlanCheck; params: PlanParams; onClose: () => void };

/** Prüfbericht: jede Sperre, Warnung, ungeklärte Regel und Lücke mit Sprung zum Slot */
export function CheckDrawer({ check, params, onClose }: Props) {
  const jump = (date: string, slotId: string) => `${planHref(params, { view: "tag", date })}#slot-${slotId}`;
  const weekLabel = formatIsoDay(check.weekStart, { day: "2-digit", month: "2-digit", year: "numeric" });

  return (
    <Modal variant="drawer" title="Prüfbericht" subtitle={`Woche ab ${weekLabel} · aktueller Stand`} onClose={onClose}>
      <div className="space-y-6">
        <div className="grid grid-cols-4 gap-2 text-center">
          <Tile tone="red" n={check.blocks.length} label="Sperren" />
          <Tile tone="amber" n={check.warnings.length} label="Warnungen" />
          <Tile tone="violet" n={check.unresolved.length} label="Ungeklärt" />
          <Tile tone="emerald" n={check.okAssignments} label={`OK von ${check.totalAssignments}`} />
        </div>

        <Section icon={<Ban className="size-4 text-red-600" />} title="Sperren" hint="Blockieren die Veröffentlichung.">
          <IssueList items={check.blocks} jump={jump} onNavigate={onClose} tone="red" />
        </Section>

        <Section icon={<TriangleAlert className="size-4 text-amber-600" />} title="Warnungen" hint="Veröffentlichung mit Hinweis möglich.">
          <IssueList items={check.warnings} jump={jump} onNavigate={onClose} tone="amber" />
        </Section>

        <Section
          icon={<CircleHelp className="size-4 text-violet-600" />}
          title="Ungeklärte Regeln"
          hint="Kein Grenzwert hinterlegt – diese Regeln werden nicht geprüft. Es werden keine Werte erfunden."
        >
          {check.unresolved.length === 0 ? (
            <Empty text="Alle Regeln sind geklärt." />
          ) : (
            <ul className="space-y-2">
              {check.unresolved.map((r) => (
                <li key={r.key} className="rounded-md border border-violet-200 bg-violet-50/60 px-3 py-2 text-sm">
                  <div className="font-medium text-violet-900">{r.name}</div>
                  {r.description ? <div className="text-xs text-violet-800/80">{r.description}</div> : null}
                </li>
              ))}
              <li className="text-xs text-slate-500">
                Grenzwerte werden unter{" "}
                <Link href="/systemgrenzen" className="text-brand-600 underline">
                  Systemgrenzen & Offenes
                </Link>{" "}
                geführt.
              </li>
            </ul>
          )}
        </Section>

        <Section icon={<span className="size-2.5 rounded-full bg-red-600" />} title={`Offene Lücken (${check.gaps.length})`} hint="Unbesetzte Bedarfe – zur Information, keine Regelverletzung.">
          {check.gaps.length === 0 ? (
            <Empty text="Alle Bedarfe besetzt." />
          ) : (
            <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
              {check.gaps.map((g) => (
                <li key={g.slotId}>
                  <Link href={jump(g.date, g.slotId)} onClick={onClose} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50">
                    <GapBadge />
                    <span className="w-20 shrink-0 text-xs text-slate-500">{formatIsoDay(g.date, { weekday: "short", day: "2-digit", month: "2-digit" })}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-700">
                      {g.room} · {g.demand} · <span className="tabular">{g.time}</span>
                    </span>
                    <ArrowRight className="size-3.5 shrink-0 text-slate-400" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </Modal>
  );
}

function Tile({ tone, n, label }: { tone: "red" | "amber" | "violet" | "emerald"; n: number; label: string }) {
  const cls = {
    red: n ? "bg-red-50 text-red-700 ring-red-200" : "bg-slate-50 text-slate-500 ring-slate-200",
    amber: n ? "bg-amber-50 text-amber-800 ring-amber-200" : "bg-slate-50 text-slate-500 ring-slate-200",
    violet: n ? "bg-violet-50 text-violet-700 ring-violet-200" : "bg-slate-50 text-slate-500 ring-slate-200",
    emerald: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  }[tone];
  return (
    <div className={`rounded-lg px-2 py-2 ring-1 ${cls}`}>
      <div className="tabular text-xl font-semibold">{n}</div>
      <div className="text-[11px]">{label}</div>
    </div>
  );
}

function Section({ icon, title, hint, children }: { icon: React.ReactNode; title: string; hint: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
        {icon}
        {title}
      </h3>
      <p className="mb-2 text-xs text-slate-500">{hint}</p>
      {children}
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <p className="flex items-center gap-1.5 text-sm text-emerald-700">
      <CircleCheck className="size-4" /> {text}
    </p>
  );
}

function IssueList({
  items,
  jump,
  onNavigate,
  tone,
}: {
  items: CheckIssue[];
  jump: (date: string, slotId: string) => string;
  onNavigate: () => void;
  tone: "red" | "amber";
}) {
  if (items.length === 0) return <Empty text="Keine." />;
  const border = tone === "red" ? "border-red-200 bg-red-50/50" : "border-amber-200 bg-amber-50/50";
  return (
    <ul className="space-y-2">
      {items.map((i) => (
        <li key={i.id} className={`rounded-md border ${border}`}>
          <Link href={jump(i.date, i.slotId)} onClick={onNavigate} className="flex items-start gap-3 px-3 py-2 text-sm hover:bg-white/60">
            <div className="min-w-0 flex-1">
              <div className="font-medium text-slate-900">{i.message}</div>
              <div className="mt-0.5 text-xs text-slate-500">
                {i.rule} · {formatIsoDay(i.date, { weekday: "short", day: "2-digit", month: "2-digit" })} · {i.room} ·{" "}
                <span className="tabular">{i.time}</span>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-0.5 text-xs text-brand-600">
              Zum Slot <ArrowRight className="size-3.5" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
