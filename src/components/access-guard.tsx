import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldX } from "lucide-react";
import { canAccess, ruleFor } from "@/lib/access";
import { getCurrentUser } from "@/lib/demo-role";
import { PERMISSIONS } from "@/lib/permissions";

/** Saubere 403-Hinweisseite (kein Crash, keine Daten des Bereichs) */
export function Forbidden({ area, anyOf, who }: { area: string; anyOf: readonly (keyof typeof PERMISSIONS)[]; who: string }) {
  return (
    <div className="mx-auto mt-6 max-w-xl rounded-xl border border-red-200 bg-white p-6 shadow-sm" role="alert" data-testid="forbidden">
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-full bg-red-50">
          <ShieldX className="size-5 text-red-600" aria-hidden />
        </span>
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-red-600">403 · Kein Zugriff</div>
          <h1 className="text-lg font-semibold text-slate-900">{area}</h1>
        </div>
      </div>
      <p className="mt-4 text-sm text-slate-600">
        {who} fehlt das Recht für diesen Bereich. Benötigt wird eines von:
      </p>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {anyOf.map((p) => (
          <li key={p} className="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-700">
            {PERMISSIONS[p]} <span className="font-mono text-slate-400">{p}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-slate-500">Rechte vergeben Personen mit „Rechte & Personal verwalten“ unter Stammdaten → Rechte & Rollen.</p>
      <Link href="/mein-bereich" className="mt-5 inline-flex rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700">
        Zu Mein Bereich
      </Link>
    </div>
  );
}

/**
 * Seiten-Guard (in <Suspense> verwenden): prüft das Recht zur Anfragezeit gegen die DB.
 * Rechteänderungen greifen damit beim nächsten Seitenaufruf sofort.
 */
export async function Guarded({ path, children }: { path: string; children: ReactNode }) {
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=${encodeURIComponent(path)}`);
  if (canAccess(me.permissions, path)) return <>{children}</>;
  const rule = ruleFor(path)!;
  return <Forbidden area={rule.area} anyOf={rule.anyOf ?? []} who={`${me.name} (${me.roleLabel})`} />;
}
