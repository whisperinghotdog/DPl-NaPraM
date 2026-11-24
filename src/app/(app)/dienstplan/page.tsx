import { Suspense } from "react";
import { Guarded } from "@/components/access-guard";
import { PageHeader, LoadingBlock } from "@/components/ui";
import { PlanBoard } from "@/components/plan/plan-board";
import { FirstVisitHint } from "@/components/first-visit-hint";
import { getDemoUser } from "@/lib/demo-role";
import { hasPermission } from "@/lib/permissions";
import { checkWeek, versionStatus } from "@/lib/plan/check";
import { loadPlan } from "@/lib/plan/data";
import { parseDay, parsePlanParams, toIsoDay } from "@/lib/plan/params";
import { berlinToday, mondayOf } from "@/lib/time";

export default function DienstplanPage(props: PageProps<"/dienstplan">) {
  return (
    <Suspense fallback={<LoadingBlock rows={5} />}>
      <Guarded path="/dienstplan">
      <PageHeader
        title="Dienstplan"
        description="Wochenplan der OP-Säle: Lücken besetzen, prüfen, veröffentlichen. Änderungen sehen Mitarbeitende erst nach dem Veröffentlichen."
      />
      <div className="mb-4">
        <FirstVisitHint id="plan-welcome" title="So arbeiten Sie mit dem Dienstplan">
          Oben sehen Sie den Ablauf in drei Schritten: <strong>① Bearbeiten</strong> (rote Lücken anklicken oder Personen darauf ziehen),{" "}
          <strong>② Prüfen</strong> (Sperren beheben) und <strong>③ Veröffentlichen</strong>. „Legende“ erklärt Farben und Symbole.
        </FirstVisitHint>
      </div>
      <Suspense fallback={<LoadingBlock rows={5} />}>
        <PlanContent searchParams={props.searchParams} />
      </Suspense>
      </Guarded>
    </Suspense>
  );
}

async function PlanContent({ searchParams }: { searchParams: PageProps<"/dienstplan">["searchParams"] }) {
  const [raw, me] = await Promise.all([searchParams, getDemoUser()]);
  const todayIso = toIsoDay(berlinToday(new Date()));
  const params = parsePlanParams(raw, todayIso);
  const monday = mondayOf(parseDay(params.date));
  const [data, check, status] = await Promise.all([loadPlan(params), checkWeek(monday), versionStatus(monday)]);
  const perms = me?.permissions ?? [];
  data.editor.canEdit = hasPermission(perms, "PLAN_EDIT");

  return (
    <PlanBoard
      params={params}
      todayIso={todayIso}
      data={data}
      actorName={me?.name ?? null}
      check={check}
      status={status}
      canPublish={hasPermission(perms, "PLAN_PUBLISH")}
      canAudit={hasPermission(perms, "AUDIT_VIEW")}
    />
  );
}
