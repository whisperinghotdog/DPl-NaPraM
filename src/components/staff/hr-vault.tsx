"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Lock, LockOpen, ShieldAlert } from "lucide-react";
import { ROLE_LABELS, type RoleKey } from "@/lib/permissions";
import { REQUEST_STATUS_LABELS, REQUEST_TYPE_LABELS } from "@/lib/staff";

type Employee = {
  userId: string;
  name: string;
  role: RoleKey;
  contractType: string | null;
  weeklyHoursContract: number | null;
  contractStart: string | null;
  contractEnd: string | null;
  notes: string | null;
  absenceReasonNotes: string | null;
};
type Reason = { id: string; person: string; type: keyof typeof REQUEST_TYPE_LABELS; status: keyof typeof REQUEST_STATUS_LABELS; dateFrom: string; dateTo: string; reasonSensitive: string | null };
type VaultData = { until: string; employees: Employee[]; reasons: Reason[] };

const fmtDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("de-DE", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });

/**
 * HR-Tresor: Daten werden ausschließlich nach Entsperrung per Zweitpasswort vom Server geladen
 * und beim Sperren / Ablauf sofort aus dem Speicher der Seite entfernt.
 */
export function HrVault({ initiallyUnlocked, demoHint, hasSecondPassword }: { initiallyUnlocked: boolean; demoHint: boolean; hasSecondPassword: boolean }) {
  const [data, setData] = useState<VaultData | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/hr/sensitive", { cache: "no-store" });
    if (!res.ok) {
      setData(null);
      return false;
    }
    setData((await res.json()) as VaultData);
    return true;
  }, []);

  // Bereits entsperrt (Cookie gültig, z. B. nach Neuladen) → Daten holen
  useEffect(() => {
    if (!initiallyUnlocked) return;
    let alive = true;
    fetch("/api/hr/sensitive", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<VaultData>) : null))
      .then((d) => alive && d && setData(d))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [initiallyUnlocked]);

  // Countdown + automatisches Sperren bei Ablauf
  useEffect(() => {
    if (!data) return;
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= Date.parse(data.until)) {
        setData(null);
        setError("Entsperrung abgelaufen – Tresor wieder gesperrt.");
      }
    }, 1000);
    return () => clearInterval(t);
  }, [data]);

  async function unlock(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/hr/unlock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
      setPassword("");
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        setError(j.error ?? "Entsperren fehlgeschlagen");
        inputRef.current?.focus();
        return;
      }
      setNow(Date.now());
      if (!(await load())) setError("Daten konnten nicht geladen werden");
    } finally {
      setBusy(false);
    }
  }

  async function lock() {
    setData(null);
    await fetch("/api/hr/lock", { method: "POST" });
    setError(null);
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm" data-testid="hr-locked">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-full bg-slate-100">
            <Lock className="size-5 text-slate-700" aria-hidden />
          </span>
          <div>
            <h2 className="font-semibold text-slate-900">HR-Tresor gesperrt</h2>
            <p className="text-xs text-slate-500">Auch nach normaler Anmeldung – Zweitpasswort erforderlich.</p>
          </div>
        </div>
        <form onSubmit={unlock} className="mt-5 space-y-3">
          <label className="block text-sm font-medium text-slate-700" htmlFor="hr-password">
            Zweitpasswort
          </label>
          <input
            ref={inputRef}
            id="hr-password"
            type="password"
            autoComplete="off"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={!hasSecondPassword}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
          />
          {error ? (
            <p className="text-sm text-red-700" role="alert">
              {error}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={busy || !password || !hasSecondPassword}
            className="w-full rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
          >
            Entsperren (10 Minuten)
          </button>
        </form>
        {!hasSecondPassword ? <p className="mt-3 text-xs text-amber-700">Für Sie ist kein Zweitpasswort hinterlegt – Entsperren nicht möglich.</p> : null}
        {demoHint ? (
          <p className="mt-4 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
            Demo-Hinweis: Zweitpasswort für Pflegeleitung & Verwaltung ist <code className="font-mono font-semibold">hr-tresor-2026</code>.
          </p>
        ) : null}
        <p className="mt-3 text-xs text-slate-500">Entsperren und Fehlversuche werden protokolliert – ohne Passwort und ohne Inhalte. Nach 5 Fehlversuchen 10 Minuten Sperre.</p>
      </div>
    );
  }

  const left = Math.max(0, Math.round((Date.parse(data.until) - now) / 1000));
  return (
    <div className="space-y-5" data-testid="hr-unlocked">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
        <div className="flex items-center gap-2 text-sm text-amber-900">
          <LockOpen className="size-4" aria-hidden />
          Tresor entsperrt – sperrt automatisch in{" "}
          <span className="tabular font-semibold" data-testid="hr-countdown">
            {String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}
          </span>
        </div>
        <button onClick={lock} className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800">
          <Lock className="size-4" aria-hidden /> Sofort wieder sperren
        </button>
      </div>

      <section>
        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
          <ShieldAlert className="size-4 text-amber-600" aria-hidden /> Vertrauliche Abwesenheitsgründe ({data.reasons.length})
        </h2>
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[640px] text-sm" data-testid="hr-reasons">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2">Person</th>
                <th className="px-4 py-2">Antrag</th>
                <th className="px-4 py-2">Zeitraum</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2">Vertraulicher Grund</th>
              </tr>
            </thead>
            <tbody>
              {data.reasons.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-3 text-slate-500">
                    Keine vertraulichen Gründe hinterlegt.
                  </td>
                </tr>
              ) : null}
              {data.reasons.map((r) => (
                <tr key={r.id} className="border-b border-slate-100 last:border-0">
                  <td className="px-4 py-2 font-medium text-slate-800">{r.person}</td>
                  <td className="px-4 py-2 text-slate-600">{REQUEST_TYPE_LABELS[r.type]}</td>
                  <td className="px-4 py-2 text-slate-600">
                    {fmtDay(r.dateFrom)}
                    {r.dateTo !== r.dateFrom ? ` – ${fmtDay(r.dateTo)}` : ""}
                  </td>
                  <td className="px-4 py-2 text-slate-600">{REQUEST_STATUS_LABELS[r.status]}</td>
                  <td className="px-4 py-2 text-slate-800">{r.reasonSensitive}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-slate-800">Vertrags- & Personaldaten ({data.employees.length})</h2>
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2">Person</th>
                <th className="px-4 py-2">Vertragsart</th>
                <th className="px-4 py-2">Vertragl. Wochenstunden</th>
                <th className="px-4 py-2">Vertragslaufzeit</th>
                <th className="px-4 py-2">Notizen</th>
              </tr>
            </thead>
            <tbody>
              {data.employees.map((e) => (
                <tr key={e.userId} className="border-b border-slate-100 last:border-0">
                  <td className="px-4 py-2">
                    <div className="font-medium text-slate-800">{e.name}</div>
                    <div className="text-xs text-slate-500">{ROLE_LABELS[e.role]}</div>
                  </td>
                  <td className="px-4 py-2 text-slate-600">{e.contractType ?? "–"}</td>
                  <td className="px-4 py-2 text-slate-600">{e.weeklyHoursContract ?? <span className="text-slate-400">nicht hinterlegt</span>}</td>
                  <td className="px-4 py-2 text-slate-600">
                    {e.contractStart ? fmtDay(e.contractStart) : "–"} {e.contractEnd ? `bis ${fmtDay(e.contractEnd)}` : ""}
                  </td>
                  <td className="px-4 py-2 text-slate-600">
                    {e.notes ?? "–"}
                    {e.absenceReasonNotes ? <div className="text-xs text-slate-500">{e.absenceReasonNotes}</div> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
