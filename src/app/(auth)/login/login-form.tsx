"use client";

import { useActionState, useRef } from "react";
import { ChevronDown, Loader2, LogIn, MousePointerClick } from "lucide-react";
import { login, type LoginState } from "@/app/actions";

type Props = {
  next: string;
  demoAccounts: { name: string; email: string; role: string }[];
  demoPassword: string | null;
};

const field =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100";

export function LoginForm({ next, demoAccounts, demoPassword }: Props) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, { error: null, email: "" });
  const emailRef = useRef<HTMLInputElement>(null);
  const pwRef = useRef<HTMLInputElement>(null);

  function fill(email: string) {
    if (emailRef.current) emailRef.current.value = email;
    if (pwRef.current && demoPassword) pwRef.current.value = demoPassword;
    pwRef.current?.focus();
  }

  return (
    <div className="space-y-4">
      <form action={action} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold text-slate-900">Anmelden</h1>
        <input type="hidden" name="next" value={next} />
        <div>
          <label htmlFor="email" className="mb-1 block text-sm font-medium text-slate-700">
            E-Mail
          </label>
          <input ref={emailRef} id="email" name="email" type="email" autoComplete="username" required defaultValue={state.email} className={field} />
        </div>
        <div>
          <label htmlFor="password" className="mb-1 block text-sm font-medium text-slate-700">
            Passwort
          </label>
          <input ref={pwRef} id="password" name="password" type="password" autoComplete="current-password" required className={field} />
        </div>
        {state.error ? (
          <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {state.error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={pending}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-3 text-base font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
        >
          {pending ? <Loader2 className="size-5 animate-spin" /> : <LogIn className="size-5" />}
          Anmelden
        </button>
      </form>

      {demoPassword && demoAccounts.length ? (
        <details className="group rounded-xl border border-amber-200 bg-amber-50/60">
          <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium text-amber-900 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-2">
              <MousePointerClick className="size-4" /> Demo-Konten (Ausfüllhilfe für Präsentation)
            </span>
            <ChevronDown className="size-4 transition group-open:rotate-180" />
          </summary>
          <div className="border-t border-amber-200 px-2 py-2">
            <p className="px-2 pb-2 text-xs text-amber-800">
              Passwort für alle Konten: <code className="rounded bg-white px-1 font-semibold">{demoPassword}</code> – Klick füllt das Formular aus.
            </p>
            <ul className="space-y-1">
              {demoAccounts.map((a) => (
                <li key={a.email}>
                  <button
                    type="button"
                    onClick={() => fill(a.email)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-white"
                  >
                    <span>
                      <span className="block text-sm font-medium text-slate-900">{a.name}</span>
                      <span className="block text-xs text-slate-500">{a.email}</span>
                    </span>
                    <span className="shrink-0 rounded bg-white px-2 py-0.5 text-xs text-slate-600 ring-1 ring-slate-200">{a.role}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </details>
      ) : null}
    </div>
  );
}
