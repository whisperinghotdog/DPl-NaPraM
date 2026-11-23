import Link from "next/link";
import type { ReactNode } from "react";

export function PageHeader({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-sm text-slate-500">{description}</p> : null}
      </div>
      {children}
    </div>
  );
}

export function Card({ title, action, children, className = "" }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-slate-200 bg-white ${className}`}>
      {title ? (
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
          {action}
        </div>
      ) : null}
      <div className="p-4">{children}</div>
    </section>
  );
}

const TONES = {
  neutral: "bg-slate-100 text-slate-700 ring-slate-200",
  brand: "bg-brand-50 text-brand-700 ring-brand-100",
  success: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  warn: "bg-amber-50 text-amber-800 ring-amber-200",
  danger: "bg-red-50 text-red-700 ring-red-200",
  open: "bg-violet-50 text-violet-700 ring-violet-200",
} as const;

export type Tone = keyof typeof TONES;

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone]}`}>{children}</span>
  );
}

export function Stat({ label, value, hint, tone = "neutral", href, linkLabel }: { label: string; value: ReactNode; hint?: string; tone?: Tone; href?: string | null; linkLabel?: string }) {
  const accent: Record<Tone, string> = {
    neutral: "text-slate-900",
    brand: "text-brand-700",
    success: "text-emerald-700",
    warn: "text-amber-700",
    danger: "text-red-700",
    open: "text-violet-700",
  };
  const body = (
    <>
      <div className="text-sm text-slate-500">{label}</div>
      <div className={`tabular mt-1 text-3xl font-semibold ${accent[tone]}`}>{value}</div>
      {hint ? <div className="mt-1 text-xs text-slate-500">{hint}</div> : null}
      {href ? <div className="mt-2 text-xs font-medium text-brand-700 group-hover:underline">{linkLabel ?? "Öffnen"} →</div> : null}
    </>
  );
  // Sprung-Link nur, wenn die aktive Rolle den Zielbereich öffnen darf (href wird sonst nicht übergeben)
  return href ? (
    <Link href={href} className="group block rounded-lg border border-slate-200 bg-white p-4 transition hover:border-brand-300 hover:shadow-sm" data-testid="kpi">
      {body}
    </Link>
  ) : (
    <div className="rounded-lg border border-slate-200 bg-white p-4" data-testid="kpi">
      {body}
    </div>
  );
}

export function LoadingBlock({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Lädt">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-20 animate-pulse rounded-lg bg-slate-100" />
      ))}
    </div>
  );
}

export function EmptyHint({ children }: { children: ReactNode }) {
  return <p className="text-sm text-slate-500">{children}</p>;
}
