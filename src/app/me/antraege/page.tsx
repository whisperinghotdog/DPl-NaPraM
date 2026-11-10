import { createAbsenceRequestAction, createWishRequestAction, setAvailabilityAction } from "@/app/actions";
import { AvailabilityForm } from "@/components/me/availability-form";
import { RequestForms } from "@/components/me/request-forms";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate, todayIso } from "@/lib/domain/time";
import { getAvailability, listMyRequests, REQUEST_STATUS_LABELS, REQUEST_TYPE_LABELS } from "@/lib/server/requests";
import { requirePageCtx } from "@/lib/server/session";

export default async function RequestsPage() {
  const ctx = await requirePageCtx("self:read");
  if (!ctx.employeeId) return null;
  const [requests, availability, locations] = await Promise.all([
    listMyRequests(ctx),
    getAvailability(ctx),
    ctx.db.location.findMany({ where: { kind: { not: "VWT" } }, orderBy: { sortOrder: "asc" }, select: { id: true, code: true, name: true } }),
  ]);
  return (
    <div className="flex flex-col gap-4">
      <RequestForms today={todayIso()} locations={locations} actions={{ createAbsenceRequest: createAbsenceRequestAction, createWishRequest: createWishRequestAction }} />
      <AvailabilityForm initial={availability} setAvailability={setAvailabilityAction} />
      <Card>
        <CardHeader>
          <CardTitle>Meine Anträge</CardTitle>
        </CardHeader>
        <CardContent>
          {requests.own.length === 0 && <p className="text-sm text-muted-foreground">Noch keine Anträge.</p>}
          <ul className="flex flex-col divide-y divide-border">
            {requests.own.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span>
                  <span className="font-semibold">{REQUEST_TYPE_LABELS[r.type]}</span>{" "}
                  {r.dateFrom === r.dateTo ? formatDate(r.dateFrom) : `${formatDate(r.dateFrom)} – ${formatDate(r.dateTo)}`}
                  {r.locationCode ? ` · ${r.locationCode}` : ""}
                  {r.swapWithKuerzel ? ` → ${r.swapWithKuerzel}` : ""}
                </span>
                <Badge variant={r.status === "GENEHMIGT" ? "success" : r.status === "ABGELEHNT" ? "destructive" : "warning"}>{REQUEST_STATUS_LABELS[r.status]}</Badge>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
