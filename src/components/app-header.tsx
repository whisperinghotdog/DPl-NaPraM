import { LogOut } from "lucide-react";
import Link from "next/link";
import { logoutAction } from "@/app/actions";
import { NotificationBell } from "@/components/notification-bell";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/domain/rbac";
import type { Ctx } from "@/lib/server/context";

const ROLE_LABELS = { ADMIN: "Admin", PLANER: "Planer", MITARBEITER: "Mitarbeiter" } as const;

/** Kopfzeile der Desktop-Ansichten mit rollenabhängiger Navigation. */
export function AppHeader({ ctx }: { ctx: Ctx }) {
  return (
    <header className="flex items-center gap-4 border-b border-border bg-card px-4 py-2">
      <span className="text-base font-bold text-primary">DPl NaPraM</span>
      <nav className="flex items-center gap-1 text-sm">
        {can(ctx.role, "plan:read") && (
          <Button asChild variant="ghost" size="sm">
            <Link href="/plan">Planungsmatrix</Link>
          </Button>
        )}
        {can(ctx.role, "employees:read") && (
          <Button asChild variant="ghost" size="sm">
            <Link href="/admin/mitarbeiter">Mitarbeiter</Link>
          </Button>
        )}
        {ctx.employeeId && (
          <Button asChild variant="ghost" size="sm">
            <Link href="/me">Mein Plan</Link>
          </Button>
        )}
      </nav>
      <div className="ml-auto flex items-center gap-2">
        <span className="text-xs text-muted-foreground">{ROLE_LABELS[ctx.role]}</span>
        <NotificationBell />
        <form action={logoutAction}>
          <Button type="submit" variant="ghost" size="icon" aria-label="Abmelden">
            <LogOut />
          </Button>
        </form>
      </div>
    </header>
  );
}
