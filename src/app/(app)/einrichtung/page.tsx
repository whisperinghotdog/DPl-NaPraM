import { Suspense } from "react";
import { Guarded } from "@/components/access-guard";
import { connection } from "next/server";
import { Card, LoadingBlock, PageHeader } from "@/components/ui";
import { PlannedFeatures } from "@/components/placeholder";
import { db } from "@/lib/db";

export default function EinrichtungPage() {
  return (
    <Suspense fallback={<LoadingBlock rows={2} />}>
      <Guarded path="/einrichtung">
      <PageHeader title="Einrichtung & Import" description="Stammdaten der Praxis: Standorte, Säle, Personal, Qualifikationen, Vorlagen und Regeln." />
      <div className="space-y-4">
        <Suspense fallback={<LoadingBlock rows={1} />}>
          <Counts />
        </Suspense>
        <PlannedFeatures
          sprint="einen späteren Sprint"
          items={[
            "Stammdaten pflegen (Standorte, Säle, Personal, Qualifikationen)",
            "Saal- und Bedarfsvorlagen bearbeiten",
            "Regel-Grenzwerte festlegen, sobald die Praxis entschieden hat",
            "CSV-Import von Personal und Saalplänen",
          ]}
        />
      </div>
      </Guarded>
    </Suspense>
  );
}

async function Counts() {
  await connection();
  const [locations, rooms, users, quals, templates, rules] = await Promise.all([
    db.location.count(),
    db.operatingRoom.count(),
    db.user.count({ where: { isActive: true } }),
    db.qualification.count(),
    db.shiftTemplate.count({ where: { isActive: true } }),
    db.ruleConfig.count(),
  ]);
  const items = [
    ["Standorte", locations],
    ["OP-Säle", rooms],
    ["Mitarbeitende", users],
    ["Qualifikationen", quals],
    ["Saalvorlagen", templates],
    ["Regeln", rules],
  ] as const;
  return (
    <Card title="Aktueller Datenbestand">
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {items.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="tabular text-2xl font-semibold text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
