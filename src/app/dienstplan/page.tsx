import { Suspense } from "react";
import { connection } from "next/server";
import { Badge, Card, LoadingBlock, PageHeader } from "@/components/ui";
import { getWeekPlan } from "@/lib/queries";
import { currentWorkWeek, formatDateTime, formatDay, formatTime } from "@/lib/time";

export default function DienstplanPage() {
  return (
    <>
      <PageHeader
        title="Dienstplan"
        description="Lesesicht des aktuellen Entwurfs: OP-Zeit je Saal und getrennte Dienstzeiten je Bedarf. Bearbeiten folgt im nächsten Sprint."
      />
      <Suspense fallback={<LoadingBlock rows={5} />}>
        <PlanGrid />
      </Suspense>
    </>
  );
}

async function PlanGrid() {
  await connection();
  const week = currentWorkWeek(new Date());
  const { versions, rooms, schedules } = await getWeekPlan(week);

  if (schedules.length === 0) {
    return (
      <Card>
        <p className="text-sm text-slate-500">Für diese Woche gibt es noch keine Saalpläne. Seed ausführen: npm run db:seed</p>
      </Card>
    );
  }

  const byCell = new Map(schedules.map((s) => [`${s.operatingRoomId}|${s.date.toISOString()}`, s]));
  const draftId = versions.draft?.id;
  const pubId = versions.published?.id;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {versions.draft ? <Badge tone="warn">Entwurf</Badge> : null}
        {versions.published ? (
          <span className="text-slate-500">
            Letzte Veröffentlichung: <Badge tone="success">{versions.published.label}</Badge>{" "}
            {versions.published.publishedAt ? formatDateTime(versions.published.publishedAt) : ""}
          </span>
        ) : null}
        <span className="ml-auto flex items-center gap-3 text-xs text-slate-500">
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-red-400" />Lücke</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-amber-400" />geändert ggü. {versions.published?.label ?? "Veröffentlichung"}</span>
        </span>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[960px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <th className="w-40 px-3 py-2.5">Saal</th>
              {week.map((d) => (
                <th key={d.toISOString()} className="px-3 py-2.5">
                  {formatDay(d, { weekday: "short", day: "2-digit", month: "2-digit" })}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rooms.map((room) => (
              <tr key={room.id} className="border-b border-slate-100 align-top last:border-0">
                <th scope="row" className="px-3 py-3 text-left">
                  <div className="font-medium text-slate-800">{room.name}</div>
                  <div className="text-xs font-normal text-slate-500">{room.location.name}</div>
                </th>
                {week.map((d) => {
                  const s = byCell.get(`${room.id}|${d.toISOString()}`);
                  if (!s) {
                    return (
                      <td key={d.toISOString()} className="px-3 py-3 text-xs text-slate-300">
                        kein Saalbetrieb
                      </td>
                    );
                  }
                  return (
                    <td key={d.toISOString()} className="px-2 py-2">
                      <div className="tabular mb-1.5 px-1 text-[11px] text-slate-500">
                        OP {formatTime(s.opStart)}–{formatTime(s.opEnd)}
                      </div>
                      <div className="space-y-1.5">
                        {s.demandSlots.map((slot) => {
                          const draftA = slot.assignments.find((a) => a.planVersionId === draftId);
                          const pubA = slot.assignments.find((a) => a.planVersionId === pubId);
                          const changed = Boolean(pubId && draftId) && pubA?.user.id !== draftA?.user.id;
                          const isGap = !draftA;
                          return (
                            <div
                              key={slot.id}
                              className={`rounded-md border px-2 py-1.5 text-xs ${
                                isGap ? "border-red-200 bg-red-50" : "border-slate-200 bg-white"
                              } ${changed ? "ring-2 ring-amber-300" : ""}`}
                            >
                              <div className={`font-medium ${isGap ? "text-red-700" : "text-slate-800"}`}>
                                {draftA ? draftA.user.name : "Lücke"}
                              </div>
                              <div className="tabular text-slate-500">
                                {slot.label} · {formatTime(slot.shiftStart)}–{formatTime(slot.shiftEnd)}
                              </div>
                              {changed ? (
                                <div className="mt-0.5 text-[11px] text-amber-700">
                                  {versions.published?.label}: {pubA?.user.name ?? "Lücke"}
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
