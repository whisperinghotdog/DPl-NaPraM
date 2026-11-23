import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { Building2, DoorOpen, ShieldCheck } from "lucide-react";
import { Forbidden, Guarded } from "@/components/access-guard";
import { HrVault } from "@/components/staff/hr-vault";
import { PermissionMatrix } from "@/components/staff/permission-matrix";
import { Badge, Card, LoadingBlock, PageHeader } from "@/components/ui";
import { hrUnlockedUntil } from "@/lib/auth";
import { demoModeActive } from "@/lib/system-mode";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/demo-role";
import { hasPermission, parsePermissions, PROFESSION_LABELS, ROLE_LABELS } from "@/lib/permissions";

export default function StammdatenPage(props: PageProps<"/stammdaten">) {
  return (
    <Suspense fallback={<LoadingBlock rows={3} />}>
      <Guarded path="/stammdaten">
        <PageHeader
          title="Stammdaten"
          description="Standorte, Säle und Mitarbeitende. Rechteverwaltung und sensible Personaldaten nur mit dem jeweiligen Recht – Letztere zusätzlich hinter einem Zweitpasswort."
        />
        <Tabs searchParams={props.searchParams} />
      </Guarded>
    </Suspense>
  );
}

const TABS = [
  { key: "personal", label: "Säle & Personal", need: null },
  { key: "rechte", label: "Rechte & Rollen", need: "STAFF_MANAGE" },
  { key: "hr", label: "Sensible Personaldaten", need: "HR_SENSITIVE_VIEW" },
] as const;

async function Tabs({ searchParams }: { searchParams: PageProps<"/stammdaten">["searchParams"] }) {
  const [me, sp] = await Promise.all([getCurrentUser(), searchParams]);
  if (!me) return null;
  const requested = typeof sp.tab === "string" ? sp.tab : "personal";
  const tab = TABS.find((t) => t.key === requested) ?? TABS[0];
  const visible = TABS.filter((t) => !t.need || hasPermission(me.permissions, t.need));
  const allowed = !tab.need || hasPermission(me.permissions, tab.need);

  return (
    <div className="space-y-5">
      <nav className="flex gap-1 border-b border-slate-200" aria-label="Stammdaten-Bereiche">
        {visible.map((t) => (
          <Link
            key={t.key}
            href={t.key === "personal" ? "/stammdaten" : `/stammdaten?tab=${t.key}`}
            aria-current={t.key === tab.key ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${t.key === tab.key ? "border-brand-600 font-medium text-brand-700" : "border-transparent text-slate-600 hover:text-slate-900"}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {!allowed ? (
        <Forbidden area={tab.label} anyOf={[tab.need!]} who={`${me.name} (${me.roleLabel})`} />
      ) : tab.key === "rechte" ? (
        <RightsTab meId={me.id} />
      ) : tab.key === "hr" ? (
        <HrTab meId={me.id} />
      ) : (
        <MasterData />
      )}
    </div>
  );
}

async function RightsTab({ meId }: { meId: string }) {
  const users = await db.user.findMany({
    orderBy: [{ isActive: "desc" }, { role: "asc" }, { name: "asc" }],
    // Hash nur, um „Zweitpasswort hinterlegt?“ als Ja/Nein anzuzeigen – verlässt den Server nicht
    select: { id: true, name: true, email: true, role: true, isActive: true, permissions: true, hrSecondPasswordHash: true },
  });
  return (
    <PermissionMatrix
      meId={meId}
      users={users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        roleLabel: ROLE_LABELS[u.role],
        isActive: u.isActive,
        permissions: parsePermissions(u.permissions),
        hasSecondPassword: Boolean(u.hrSecondPasswordHash),
      }))}
    />
  );
}

async function HrTab({ meId }: { meId: string }) {
  const [until, u, demo] = await Promise.all([hrUnlockedUntil(meId), db.user.findUnique({ where: { id: meId }, select: { hrSecondPasswordHash: true } }), demoModeActive()]);
  // Keine sensiblen Daten im Server-Rendering – nur der Sperrstatus. Inhalte lädt der Tresor nach Entsperrung über die geschützte API.
  return <HrVault initiallyUnlocked={until !== null} demoHint={demo} hasSecondPassword={Boolean(u?.hrSecondPasswordHash)} />;
}

const GROUP_DOT = { PFLEGE: "bg-sky-500", ARZT: "bg-indigo-500", VERWALTUNG: "bg-slate-400" } as const;

async function MasterData() {
  await connection();
  // Nur planungsrelevante Felder – SensitiveEmployeeData wird nicht geladen, Passwort-Hashes sind global ausgeblendet
  const [locations, users] = await Promise.all([
    db.location.findMany({
      orderBy: { name: "desc" },
      select: {
        id: true,
        name: true,
        code: true,
        isActive: true,
        rooms: {
          orderBy: { sortOrder: "asc" },
          select: { id: true, name: true, code: true, isActive: true, _count: { select: { templates: true } } },
        },
      },
    }),
    db.user.findMany({
      orderBy: [{ professionGroup: "desc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        professionGroup: true,
        isActive: true,
        primaryLocation: { select: { name: true } },
        qualifications: { select: { validUntil: true, qualification: { select: { name: true } } } },
      },
    }),
  ]);

  const order = ["PFLEGE", "ARZT", "VERWALTUNG"] as const;

  return (
    <div className="space-y-6">
      <section>
        <h2 className="mb-3 text-sm font-semibold text-slate-800">Standorte & Säle</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {locations.map((l) => (
            <Card key={l.id}>
              <div className="flex items-center gap-2">
                <Building2 className="size-4 text-brand-600" aria-hidden />
                <span className="font-semibold text-slate-900">{l.name}</span>
                <span className="text-xs text-slate-400">{l.code}</span>
                {!l.isActive ? <Badge>inaktiv</Badge> : null}
              </div>
              <ul className="mt-3 divide-y divide-slate-100">
                {l.rooms.map((r) => (
                  <li key={r.id} className="flex items-center justify-between py-2 text-sm">
                    <span className="flex items-center gap-2 text-slate-700">
                      <DoorOpen className="size-4 text-slate-400" aria-hidden />
                      {r.name}
                      <span className="text-xs text-slate-400">{r.code}</span>
                    </span>
                    <span className="text-xs text-slate-500">
                      {r._count.templates} Wochenvorlage{r._count.templates === 1 ? "" : "n"}
                      {!r.isActive ? " · inaktiv" : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-slate-800">Mitarbeitende ({users.length})</h2>
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Rolle</th>
                <th className="px-4 py-2.5">Stammstandort</th>
                <th className="px-4 py-2.5">Qualifikationen</th>
              </tr>
            </thead>
            {order.map((g) => {
              const list = users.filter((u) => u.professionGroup === g);
              if (!list.length) return null;
              return (
                <tbody key={g}>
                  <tr className="border-b border-slate-200 bg-slate-50/60">
                    <td colSpan={4} className="px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <span className="flex items-center gap-2">
                        <span className={`size-2 rounded-full ${GROUP_DOT[g]}`} />
                        {PROFESSION_LABELS[g]} ({list.length})
                      </span>
                    </td>
                  </tr>
                  {list.map((u) => (
                    <tr key={u.id} className="border-b border-slate-100 last:border-0">
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-800">{u.name}</div>
                        <div className="text-xs text-slate-500">{u.email}</div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {ROLE_LABELS[u.role]}
                        {!u.isActive ? <span className="ml-2 text-xs text-slate-400">inaktiv</span> : null}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{u.primaryLocation?.name ?? "–"}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {u.qualifications.length === 0 ? <span className="text-xs text-slate-400">keine</span> : null}
                          {u.qualifications.map((q) => (
                            <Badge key={q.qualification.name} tone="brand">
                              {q.qualification.name}
                            </Badge>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              );
            })}
          </table>
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
          <ShieldCheck className="size-3.5" aria-hidden />
          Vertragsdaten, Notizen und Abwesenheitsgründe liegen getrennt und werden auf dieser Seite nicht geladen.
        </p>
      </section>
    </div>
  );
}
