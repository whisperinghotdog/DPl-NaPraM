import { saveEmployeeAction } from "@/app/actions";
import { AppHeader } from "@/components/app-header";
import { EmployeeAdmin } from "@/components/employee-admin";
import { can } from "@/lib/domain/rbac";
import { todayIso } from "@/lib/domain/time";
import { listEmployees } from "@/lib/server/employees";
import { requirePageCtx } from "@/lib/server/session";

export default async function EmployeesPage() {
  const ctx = await requirePageCtx("employees:read");
  const employees = await listEmployees(ctx);
  return (
    <div className="min-h-screen">
      <AppHeader ctx={ctx} />
      <main className="p-4">
        <EmployeeAdmin initialEmployees={employees} canEdit={can(ctx.role, "employees:manage")} today={todayIso()} saveEmployee={saveEmployeeAction} />
      </main>
    </div>
  );
}
