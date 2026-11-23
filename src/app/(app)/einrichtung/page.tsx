import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { Guarded } from "@/components/access-guard";
import { ExcelImport } from "@/components/setup/excel-import";
import { SetupWizard, type WizardData } from "@/components/setup/setup-wizard";
import { LoadingBlock, PageHeader } from "@/components/ui";
import { demoModeActive } from "@/lib/system-mode";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/demo-role";
import { hasPermission, parsePermissions, ROLE_LABELS } from "@/lib/permissions";

export default function EinrichtungPage(props: PageProps<"/einrichtung">) {
  return (
    <Suspense fallback={<LoadingBlock rows={3} />}>
      <Guarded path="/einrichtung">
        <PageHeader
          title="Einrichtung & Import"
          description="Geführte Ersteinrichtung in fünf Schritten und Bestandsdaten-Import aus Excel mit Prüfbericht. Es werden nur neue Datensätze angelegt – Vorhandenes bleibt unverändert."
        />
        <Content searchParams={props.searchParams} />
      </Guarded>
    </Suspense>
  );
}

const TABS = [
  { key: "ersteinrichtung", label: "Ersteinrichtung" },
  { key: "import", label: "Excel-Import" },
] as const;

async function Content({ searchParams }: { searchParams: PageProps<"/einrichtung">["searchParams"] }) {
  await connection();
  const [me, sp] = await Promise.all([getCurrentUser(), searchParams]);
  if (!me) return null;
  const tab = sp.tab === "import" ? "import" : "ersteinrichtung";
  return (
    <div className="space-y-5">
      <nav className="flex gap-1 border-b border-slate-200" aria-label="Einrichtung">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === "ersteinrichtung" ? "/einrichtung" : "/einrichtung?tab=import"}
            aria-current={t.key === tab ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${t.key === tab ? "border-brand-600 font-medium text-brand-700" : "border-transparent text-slate-600 hover:text-slate-900"}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {tab === "import" ? (
        <ExcelImport canPlan={hasPermission(me.permissions, "PLAN_EDIT")} canStaff={hasPermission(me.permissions, "STAFF_MANAGE")} demo={await demoModeActive()} />
      ) : (
        <WizardLoader me={me} step={typeof sp.step === "string" ? Number(sp.step) : null} />
      )}
    </div>
  );
}

async function WizardLoader({ me, step }: { me: { permissions: string[] }; step: number | null }) {
  const [locations, quals, users, templates] = await Promise.all([
    db.location.findMany({
      where: { isActive: true },
      orderBy: { name: "desc" },
      select: { id: true, code: true, name: true, address: true, rooms: { where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { id: true, code: true, name: true } } },
    }),
    db.qualification.findMany({ orderBy: { name: "asc" }, select: { id: true, code: true, name: true, professionGroup: true } }),
    db.user.findMany({
      where: { isActive: true },
      orderBy: [{ role: "asc" }, { name: "asc" }],
      // Hash nur für „Zweitpasswort hinterlegt?“ (Ja/Nein) – verlässt den Server nicht
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        professionGroup: true,
        permissions: true,
        hrSecondPasswordHash: true,
        primaryLocation: { select: { name: true } },
        qualifications: { select: { qualification: { select: { name: true } } } },
      },
    }),
    db.shiftTemplate.findMany({
      where: { isActive: true },
      orderBy: [{ operatingRoom: { sortOrder: "asc" } }, { weekday: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        weekday: true,
        opStartTime: true,
        opEndTime: true,
        operatingRoom: { select: { name: true } },
        demands: { select: { requiredProfessionGroup: true, count: true, shiftStartTime: true, shiftEndTime: true, requiredQualification: { select: { name: true } } } },
      },
    }),
  ]);
  const data: WizardData = {
    canStaff: hasPermission(me.permissions, "STAFF_MANAGE"),
    locations,
    quals,
    users: users.map((u) => {
      const perms = parsePermissions(u.permissions);
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        roleLabel: ROLE_LABELS[u.role],
        group: u.professionGroup,
        location: u.primaryLocation?.name ?? null,
        qualifications: u.qualifications.map((q) => q.qualification.name),
        permissionCount: perms.length,
        isAdmin: perms.includes("STAFF_MANAGE"),
        hasHr: perms.includes("HR_SENSITIVE_VIEW"),
        hasSecondPassword: Boolean(u.hrSecondPasswordHash),
      };
    }),
    templates: templates.map((t) => ({
      id: t.id,
      name: t.name,
      weekday: t.weekday,
      room: t.operatingRoom.name,
      op: `${t.opStartTime}–${t.opEndTime}`,
      demands: t.demands.map((d) => `${d.count}× ${d.requiredQualification?.name ?? d.requiredProfessionGroup} ${d.shiftStartTime}–${d.shiftEndTime}`),
    })),
  };
  return <SetupWizard data={data} initialStep={step && step >= 1 && step <= 5 ? step : null} />;
}
