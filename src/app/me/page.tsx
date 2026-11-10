import { DashboardView } from "@/components/me/dashboard-view";
import { todayIso } from "@/lib/domain/time";
import { getDashboard } from "@/lib/server/me";
import { requirePageCtx } from "@/lib/server/session";

export default async function MePage() {
  const ctx = await requirePageCtx("self:read");
  if (!ctx.employeeId) return null;
  const today = todayIso();
  return <DashboardView dashboard={await getDashboard(ctx, today)} today={today} />;
}
