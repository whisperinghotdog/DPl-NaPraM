import { Suspense } from "react";
import { connection } from "next/server";
import { Ban, CircleHelp, Info, ShieldCheck } from "lucide-react";
import type { SystemTransparencyItem, TransparencyCategory } from "@prisma/client";
import { Badge, Card, EmptyHint, LoadingBlock, PageHeader, type Tone } from "@/components/ui";
import { db } from "@/lib/db";
import { RULE_TYPE_LABELS, ruleStatus, UNRESOLVED_RULE_WHERE } from "@/lib/rules";

export default function SystemgrenzenPage() {
  return (
    <>
      <PageHeader
        title="Systemgrenzen & Offenes"
        description="Was das System bewusst nicht tut, welche Entscheidungen noch ausstehen und welche Regeln deshalb nicht ausgewertet werden. Alle Angaben stammen direkt aus der Datenbank."
      />
      <Suspense fallback={<LoadingBlock rows={4} />}>
        <TransparencyContent />
      </Suspense>
    </>
  );
}

const SECTIONS: { category: TransparencyCategory; title: string; intro: string; icon: typeof Info; tone: Tone }[] = [
  {
    category: "OPEN_DECISION",
    title: "Offene Entscheidungen",
    intro: "Hier fehlt eine fachliche Festlegung der Praxis. Das System trifft diese Entscheidung nicht selbst.",
    icon: CircleHelp,
    tone: "open",
  },
  {
    category: "NOT_INCLUDED",
    title: "Nicht enthaltene Funktionen",
    intro: "Diese Funktionen gehören ausdrücklich nicht zum Leistungsumfang.",
    icon: Ban,
    tone: "neutral",
  },
  {
    category: "KNOWN_LIMITATION",
    title: "Bekannte Grenzen des aktuellen Stands",
    intro: "Technische oder organisatorische Einschränkungen, die bei der Nutzung bekannt sein sollten.",
    icon: Info,
    tone: "warn",
  },
];

async function TransparencyContent() {
  await connection();
  const [unresolved, allRules, items] = await Promise.all([
    db.ruleConfig.findMany({ where: UNRESOLVED_RULE_WHERE, orderBy: { name: "asc" } }),
    db.ruleConfig.findMany({ orderBy: [{ severity: "asc" }, { name: "asc" }] }),
    db.systemTransparencyItem.findMany({ orderBy: [{ sortOrder: "asc" }, { title: "asc" }] }),
  ]);

  const byCategory = (c: TransparencyCategory) => items.filter((i) => i.category === c);

  return (
    <div className="space-y-6">
      {/* Ungeklärte Regeln */}
      <section className="rounded-lg border border-violet-200 bg-violet-50/50">
        <div className="flex items-center gap-2 border-b border-violet-200 px-4 py-3">
          <CircleHelp className="size-4 text-violet-600" aria-hidden />
          <h2 className="text-sm font-semibold text-violet-900">Ungeklärte Regeln ({unresolved.length})</h2>
        </div>
        <div className="p-4">
          {unresolved.length === 0 ? (
            <EmptyHint>Alle Regeln mit Grenzwert sind festgelegt.</EmptyHint>
          ) : (
            <>
              <p className="mb-3 text-sm text-violet-900/80">
                Für diese Regeln ist kein Grenzwert hinterlegt. Sie gelten als <strong>ungeklärt</strong> und werden nicht ausgewertet –
                es werden keine Standardwerte angenommen.
              </p>
              <ul className="grid gap-3 md:grid-cols-2">
                {unresolved.map((r) => (
                  <li key={r.id} className="rounded-md border border-violet-200 bg-white p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-medium text-slate-800">{r.name}</div>
                      <Badge tone="open">Ungeklärt</Badge>
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      {RULE_TYPE_LABELS[r.type]} · Grenzwert: <span className="font-medium text-violet-700">nicht festgelegt</span>
                      {r.thresholdUnit ? ` (Einheit: ${r.thresholdUnit})` : ""}
                    </div>
                    {r.description ? <p className="mt-2 text-sm text-slate-600">{r.description}</p> : null}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>

      {SECTIONS.map((s) => (
        <TransparencySection key={s.category} {...s} items={byCategory(s.category)} />
      ))}

      {/* Regelübersicht */}
      <Card title="Alle Regeln im Überblick">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
                <th className="pb-2 font-medium">Regel</th>
                <th className="pb-2 font-medium">Art</th>
                <th className="pb-2 font-medium">Wirkung</th>
                <th className="pb-2 font-medium">Grenzwert</th>
                <th className="pb-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {allRules.map((r) => {
                const st = ruleStatus(r);
                return (
                  <tr key={r.id}>
                    <td className="py-2 font-medium text-slate-800">{r.name}</td>
                    <td className="py-2 text-slate-600">{RULE_TYPE_LABELS[r.type]}</td>
                    <td className="py-2">
                      <Badge tone={r.severity === "BLOCK" ? "danger" : "warn"}>{r.severity === "BLOCK" ? "Sperrt" : "Warnt"}</Badge>
                    </td>
                    <td className="tabular py-2 text-slate-600">
                      {!r.requiresThreshold ? "–" : r.thresholdValue === null ? "nicht festgelegt" : `${r.thresholdValue} ${r.thresholdUnit ?? ""}`}
                    </td>
                    <td className="py-2">
                      {st === "UNGEKLAERT" ? (
                        <Badge tone="open">Ungeklärt</Badge>
                      ) : st === "AKTIV" ? (
                        <Badge tone="success">Aktiv</Badge>
                      ) : (
                        <Badge>Inaktiv</Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
          <ShieldCheck className="size-3.5" aria-hidden />
          Zusätzlich auf Datenbankebene erzwungen: unveränderliches Protokoll, append-only Rohstempel, Vier-Augen-Prinzip bei
          Zeitkorrekturen, eingefrorene Veröffentlichungen.
        </p>
      </Card>
    </div>
  );
}

function TransparencySection({
  title,
  intro,
  icon: Icon,
  tone,
  items,
}: {
  title: string;
  intro: string;
  icon: typeof Info;
  tone: Tone;
  items: SystemTransparencyItem[];
}) {
  return (
    <Card title={`${title} (${items.length})`}>
      <p className="mb-3 text-sm text-slate-500">{intro}</p>
      {items.length === 0 ? (
        <EmptyHint>Keine Einträge.</EmptyHint>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((i) => (
            <li key={i.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
              <Icon className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-slate-800">{i.title}</span>
                  {i.category === "OPEN_DECISION" ? (
                    <Badge tone={i.status === "OPEN" ? tone : "success"}>{i.status === "OPEN" ? "offen" : "entschieden"}</Badge>
                  ) : null}
                  {i.owner ? <span className="text-xs text-slate-500">Zuständig: {i.owner}</span> : null}
                </div>
                <p className="mt-0.5 text-sm text-slate-600">{i.description}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
