import {
  decideRequestAction,
  deleteTemplateAction,
  publishWeekAction,
  rolloutTemplateAction,
  saveCellsAction,
  saveTemplateAction,
} from "@/app/actions";
import { AppHeader } from "@/components/app-header";
import { PlanBoard } from "@/components/plan/plan-board";
import { isIsoDate, todayIso } from "@/lib/domain/time";
import { getWeekPlan } from "@/lib/server/plan";
import { listOpenRequests } from "@/lib/server/requests";
import { requirePageCtx } from "@/lib/server/session";
import { listTemplates } from "@/lib/server/templates";

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ week?: string | string[] }> }) {
  const ctx = await requirePageCtx("plan:read");
  const { week } = await searchParams;
  const date = typeof week === "string" && isIsoDate(week) ? week : todayIso();
  const [plan, requests, templates] = await Promise.all([getWeekPlan(ctx, date), listOpenRequests(ctx), listTemplates(ctx)]);
  return (
    <div className="flex h-screen flex-col">
      <AppHeader ctx={ctx} />
      <main className="min-h-0 flex-1 p-3">
        <PlanBoard
          key={plan.weekStart}
          initialPlan={plan}
          initialRequests={requests}
          initialTemplates={templates}
          actions={{
            saveCells: saveCellsAction,
            publishWeek: publishWeekAction,
            decideRequest: decideRequestAction,
            saveTemplate: saveTemplateAction,
            deleteTemplate: deleteTemplateAction,
            rolloutTemplate: rolloutTemplateAction,
          }}
        />
      </main>
    </div>
  );
}
