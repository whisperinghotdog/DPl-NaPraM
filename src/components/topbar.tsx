import { Suspense } from "react";
import { getDemoUser } from "@/lib/demo-role";
import { RoleSwitcher } from "./role-switcher";

async function ActiveRole() {
  const user = await getDemoUser();
  if (!user) return <span className="text-sm text-red-600">Keine Demo-Daten – bitte npm run db:setup ausführen</span>;
  return <RoleSwitcher role={user.role} userName={user.name} permissions={user.permissions} />;
}

export function Topbar() {
  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 md:px-6">
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold text-slate-900 md:hidden">NaPraM</div>
        <div className="hidden text-sm text-slate-500 md:block">Ambulante OP- & Anästhesiepraxis</div>
      </div>
      <Suspense fallback={<div className="h-8 w-64 animate-pulse rounded-md bg-slate-100" />}>
        <ActiveRole />
      </Suspense>
    </header>
  );
}
