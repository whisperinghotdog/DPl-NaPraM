"use client";

import { useTransition } from "react";
import { Check, ChevronDown, KeyRound, X } from "lucide-react";
import { setDemoRole } from "@/app/actions";
import { PERMISSIONS, ROLE_LABELS, type Permission, type RoleKey } from "@/lib/permissions";

type Props = {
  role: RoleKey;
  userName: string;
  permissions: Permission[];
};

export function RoleSwitcher({ role, userName, permissions }: Props) {
  const [pending, startTransition] = useTransition();
  const all = Object.keys(PERMISSIONS) as Permission[];

  return (
    <div className="flex items-center gap-2">
      <span className="hidden rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-amber-700 ring-1 ring-amber-200 sm:inline">
        Demo
      </span>
      <label className="sr-only" htmlFor="demo-role">
        Demo-Rolle wählen
      </label>
      <div className="relative">
        <select
          id="demo-role"
          value={role}
          disabled={pending}
          onChange={(e) => {
            const next = e.target.value;
            startTransition(() => setDemoRole(next));
          }}
          className="appearance-none rounded-md border border-slate-300 bg-white py-1.5 pl-3 pr-8 text-sm font-medium text-slate-800 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:opacity-60"
        >
          {(Object.keys(ROLE_LABELS) as RoleKey[]).map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
      </div>

      <details className="group relative">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
          <KeyRound className="size-4 text-slate-400" aria-hidden />
          <span className="hidden sm:inline">{userName}</span>
          <span className="tabular rounded bg-slate-100 px-1.5 text-xs text-slate-600">
            {permissions.length}/{all.length}
          </span>
        </summary>
        <div className="absolute right-0 z-20 mt-2 w-80 rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
          <div className="mb-2 text-xs text-slate-500">
            Aktiv: <span className="font-medium text-slate-800">{userName}</span> · {ROLE_LABELS[role]}
          </div>
          <ul className="space-y-1">
            {all.map((p) => {
              const on = permissions.includes(p);
              return (
                <li key={p} className={`flex items-center gap-2 text-sm ${on ? "text-slate-800" : "text-slate-400"}`}>
                  {on ? <Check className="size-3.5 text-emerald-600" aria-hidden /> : <X className="size-3.5" aria-hidden />}
                  {PERMISSIONS[p]}
                </li>
              );
            })}
          </ul>
          <p className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-400">
            Demo-Rollenwechsel ersetzt keine Anmeldung.
          </p>
        </div>
      </details>
    </div>
  );
}
