"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, RotateCcw } from "lucide-react";
import { BADGES_EVENT } from "@/components/sidebar";
import { PERMISSION_GROUPS, PERMISSION_SPEC_NAMES, PERMISSIONS, ROLE_DEFAULT_PERMISSIONS, type Permission, type RoleKey } from "@/lib/permissions";

export type MatrixUser = {
  id: string;
  name: string;
  email: string;
  role: RoleKey;
  roleLabel: string;
  isActive: boolean;
  permissions: string[];
  hasSecondPassword: boolean;
};

const ALL: Permission[] = PERMISSION_GROUPS.flatMap((g) => g.items);

function Toggle({ on, busy, label, onClick, deviates }: { on: boolean; busy: boolean; label: string; onClick: () => void; deviates: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      title={`${label}${deviates ? " – weicht von der Rollenvorlage ab" : ""}`}
      disabled={busy}
      onClick={onClick}
      className={`relative inline-flex h-5 w-9 items-center rounded-full transition disabled:opacity-50 ${on ? "bg-brand-600" : "bg-slate-300"} ${deviates ? "ring-2 ring-amber-400 ring-offset-1" : ""}`}
    >
      <span className={`inline-block size-4 rounded-full bg-white shadow transition ${on ? "translate-x-4.5" : "translate-x-0.5"}`} />
    </button>
  );
}

export function PermissionMatrix({ users: initial, meId }: { users: MatrixUser[]; meId: string }) {
  const [users, setUsers] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const router = useRouter();
  const [, startTransition] = useTransition();

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  async function send(u: MatrixUser, body: { permission?: Permission; enabled?: boolean; reset?: boolean }) {
    setBusy(u.id);
    try {
      const res = await fetch("/api/permissions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: u.id, ...body }) });
      const j = (await res.json()) as { permissions?: string[]; error?: string };
      if (!res.ok || !j.permissions) {
        setToast({ text: j.error ?? "Speichern fehlgeschlagen", tone: "err" });
        return;
      }
      setUsers((list) => list.map((x) => (x.id === u.id ? { ...x, permissions: j.permissions! } : x)));
      const what = body.reset
        ? `Rechte von ${u.name} auf Rollenvorlage „${u.roleLabel}“ zurückgesetzt`
        : `${PERMISSIONS[body.permission!]} (${body.permission}) für ${u.name} ${body.enabled ? "vergeben" : "entzogen"}`;
      setToast({ text: `${what} – gilt sofort, im Protokoll vermerkt.`, tone: "ok" });
      // Eigene Rechte geändert → Navigation & Seite sofort neu
      window.dispatchEvent(new Event(BADGES_EVENT));
      if (u.id === meId) startTransition(() => router.refresh());
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
        <span>Änderungen werden sofort gespeichert und wirken beim nächsten Seitenaufruf der Person.</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-5 rounded-full bg-slate-300 ring-2 ring-amber-400 ring-offset-1" /> weicht von Rollenvorlage ab
        </span>
        <span className="inline-flex items-center gap-1">
          <KeyRound className="size-3.5 text-amber-600" aria-hidden /> HR-Recht ohne hinterlegtes Zweitpasswort
        </span>
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[1180px] text-sm" data-testid="permission-matrix">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <th rowSpan={2} className="sticky left-0 z-10 bg-slate-50 px-3 py-2 text-left align-bottom">
                Person
              </th>
              {PERMISSION_GROUPS.map((g) => (
                <th key={g.label} colSpan={g.items.length} className="border-l border-slate-200 px-2 py-1.5 text-center">
                  {g.label}
                </th>
              ))}
              <th rowSpan={2} className="border-l border-slate-200 px-2 py-2 align-bottom" />
            </tr>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
              {PERMISSION_GROUPS.flatMap((g) =>
                g.items.map((p, i) => (
                  <th key={p} className={`w-[74px] px-1.5 py-1.5 text-center align-bottom font-medium ${i === 0 ? "border-l border-slate-200" : ""}`}>
                    <div className="leading-tight">{PERMISSIONS[p]}</div>
                    <div className="mt-0.5 font-mono text-[9px] text-slate-400">{PERMISSION_SPEC_NAMES[p] ?? p}</div>
                  </th>
                )),
              )}
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const defaults = new Set<string>(ROLE_DEFAULT_PERMISSIONS[u.role]);
              const deviating = ALL.some((p) => defaults.has(p) !== u.permissions.includes(p));
              return (
                <tr key={u.id} className="border-b border-slate-100 last:border-0" data-user={u.email}>
                  <td className="sticky left-0 z-10 bg-white px-3 py-2">
                    <div className="font-medium text-slate-800">
                      {u.name}
                      {u.id === meId ? <span className="ml-1.5 text-xs font-normal text-brand-600">(Sie)</span> : null}
                    </div>
                    <div className="text-xs text-slate-500">
                      {u.roleLabel}
                      {!u.isActive ? " · inaktiv" : ""}
                    </div>
                  </td>
                  {ALL.map((p, i) => {
                    const on = u.permissions.includes(p);
                    const firstOfGroup = PERMISSION_GROUPS.some((g) => g.items[0] === p);
                    return (
                      <td key={p} className={`px-1.5 py-2 text-center ${firstOfGroup && i > 0 ? "border-l border-slate-100" : firstOfGroup ? "border-l border-slate-100" : ""}`}>
                        <div className="flex items-center justify-center gap-1">
                          <Toggle
                            on={on}
                            busy={busy === u.id}
                            deviates={defaults.has(p) !== on}
                            label={`${PERMISSIONS[p]} (${p}) für ${u.name}`}
                            onClick={() => send(u, { permission: p, enabled: !on })}
                          />
                          {p === "HR_SENSITIVE_VIEW" && on && !u.hasSecondPassword ? (
                            <KeyRound className="size-3.5 text-amber-600" aria-label="kein Zweitpasswort hinterlegt" />
                          ) : null}
                        </div>
                      </td>
                    );
                  })}
                  <td className="border-l border-slate-100 px-2 py-2 text-right">
                    {deviating ? (
                      <button
                        type="button"
                        disabled={busy === u.id}
                        onClick={() => send(u, { reset: true })}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                        title="Auf Rollenvorlage zurücksetzen"
                      >
                        <RotateCcw className="size-3.5" aria-hidden /> Vorlage
                      </button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Schutzregel: „Rechte & Personal verwalten“ bleibt immer bei mindestens einer aktiven Person – auch sich selbst kann man es nur entziehen, wenn es eine weitere
        Person mit diesem Recht gibt.
      </p>
      {toast ? (
        <div
          role="status"
          className={`pointer-events-none fixed inset-x-4 bottom-4 z-[60] mx-auto max-w-lg rounded-xl px-4 py-3 text-sm text-white shadow-lg ${toast.tone === "ok" ? "bg-slate-900" : "bg-red-700"}`}
        >
          {toast.text}
        </div>
      ) : null}
    </div>
  );
}
