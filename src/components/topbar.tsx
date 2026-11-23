import { Suspense } from "react";
import Link from "next/link";
import { db } from "@/lib/db";
import { demoModeActive } from "@/lib/system-mode";
import { getCurrentUser } from "@/lib/demo-role";
import { ROLE_LABELS } from "@/lib/permissions";
import { RoleSwitcher } from "./role-switcher";

async function ActiveUser() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <Link href="/login" className="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">
        Anmelden
      </Link>
    );
  }
  const demo = await demoModeActive();
  const people = demo
    ? await db.user.findMany({ where: { isActive: true }, orderBy: [{ role: "asc" }, { name: "asc" }], select: { id: true, name: true, role: true } })
    : [];
  return (
    <RoleSwitcher
      current={{ id: user.id, name: user.name, roleLabel: user.roleLabel }}
      permissions={user.permissions}
      people={people.map((p) => ({ id: p.id, name: p.name, roleLabel: ROLE_LABELS[p.role] }))}
      demo={demo}
    />
  );
}

export function Topbar() {
  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 md:px-6">
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold text-slate-900 md:hidden">NaPraM</div>
        <div className="hidden text-sm text-slate-500 md:block">Ambulante OP- & Anästhesiepraxis</div>
      </div>
      <Suspense fallback={<div className="h-8 w-64 animate-pulse rounded-md bg-slate-100" />}>
        <ActiveUser />
      </Suspense>
    </header>
  );
}
