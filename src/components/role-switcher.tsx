"use client";

import { useTransition } from "react";
import { Check, ChevronDown, KeyRound, LogOut, X } from "lucide-react";
import { logout, switchUser } from "@/app/actions";
import { PERMISSIONS, type Permission } from "@/lib/permissions";

type Props = {
  current: { id: string; name: string; roleLabel: string };
  permissions: Permission[];
  people: { id: string; name: string; roleLabel: string }[];
  demo: boolean;
};

/** Angemeldete Person, Demo-Wechsler (meldet echt als andere Person an), Rechte und Abmelden */
export function RoleSwitcher({ current, permissions, people, demo }: Props) {
  const [pending, startTransition] = useTransition();
  const all = Object.keys(PERMISSIONS) as Permission[];
  const roles = [...new Set(people.map((p) => p.roleLabel))];

  return (
    <div className="flex items-center gap-2">
      {demo ? (
        <>
          <span className="hidden rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-amber-700 ring-1 ring-amber-200 sm:inline">
            Demo
          </span>
          <label className="sr-only" htmlFor="demo-user">
            Als andere Person anmelden (Demo)
          </label>
          <div className="relative">
            <select
              id="demo-user"
              value={current.id}
              disabled={pending}
              onChange={(e) => {
                const id = e.target.value;
                startTransition(() => switchUser(id));
              }}
              title="Demo: Ansicht als andere Person ausprobieren (ohne Passwort)"
              className="max-w-44 appearance-none rounded-md border border-slate-300 bg-white py-1.5 pl-3 pr-8 text-sm font-medium text-slate-800 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:opacity-60 sm:max-w-none"
            >
              {roles.map((r) => (
                <optgroup key={r} label={r}>
                  {people
                    .filter((p) => p.roleLabel === r)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {r}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          </div>
        </>
      ) : (
        <span className="text-sm font-medium text-slate-800">
          {current.name} <span className="font-normal text-slate-500">· {current.roleLabel}</span>
        </span>
      )}

      <details className="group relative hidden sm:block">
        <summary
          className="flex cursor-pointer list-none items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-50 [&::-webkit-details-marker]:hidden"
          aria-label="Rechte der angemeldeten Person"
        >
          <KeyRound className="size-4 text-slate-400" aria-hidden />
          <span className="hidden xl:inline">Meine Rechte</span>
          <span className="tabular rounded bg-slate-100 px-1.5 text-xs text-slate-600">
            {permissions.length}/{all.length}
          </span>
        </summary>
        <div className="absolute right-0 z-40 mt-2 w-80 rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
          <div className="mb-2 text-xs text-slate-500">
            Angemeldet: <span className="font-medium text-slate-800">{current.name}</span> · {current.roleLabel}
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
          {demo ? <p className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-400">Demo-Wechsel meldet ohne Passwort an – nur für Präsentationen.</p> : null}
        </div>
      </details>

      <form action={logout}>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          aria-label="Abmelden"
        >
          <LogOut className="size-4" />
          <span className="hidden lg:inline">Abmelden</span>
        </button>
      </form>
    </div>
  );
}
