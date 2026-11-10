import { LogOut } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { logoutAction } from "@/app/actions";
import { MobileNav } from "@/components/me/mobile-nav";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/domain/rbac";
import { requirePageCtx } from "@/lib/server/session";

export default async function MeLayout({ children }: { children: ReactNode }) {
  const ctx = await requirePageCtx("self:read");
  const employee = ctx.employeeId ? await ctx.db.employee.findFirst({ where: { id: ctx.employeeId } }) : null;
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-card px-4 py-3">
        <div>
          <p className="text-base font-bold text-primary">DPl NaPraM</p>
          <p className="text-xs text-muted-foreground">{employee ? `${employee.name} · ${employee.kuerzel}` : "Kein Mitarbeiterprofil"}</p>
        </div>
        <div className="flex items-center gap-1">
          {can(ctx.role, "plan:read") && (
            <Button asChild variant="ghost" size="sm">
              <Link href="/plan">Matrix</Link>
            </Button>
          )}
          <form action={logoutAction}>
            <Button type="submit" variant="ghost" size="icon" aria-label="Abmelden">
              <LogOut />
            </Button>
          </form>
        </div>
      </header>
      <main className="flex-1 p-4 pb-24">
        {employee ? children : <p className="text-sm text-muted-foreground">Diesem Benutzerkonto ist kein Mitarbeiter zugeordnet. Bitte wende dich an die Verwaltung.</p>}
      </main>
      <MobileNav />
    </div>
  );
}
