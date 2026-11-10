import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ABSENCE_LABELS, TAG_LABELS } from "@/lib/domain/parser";
import { formatDayLabel, formatDuration, formatTime } from "@/lib/domain/time";
import type { Dashboard } from "@/lib/server/me";
import { cn } from "@/lib/utils";

/** Persönliches Dashboard (Mobile-First): Dienstplan, Stundenkonto, Resturlaub. */
export function DashboardView({ dashboard, today }: { dashboard: Dashboard; today: string }) {
  const { account, employee } = dashboard;
  const days = [
    ...dashboard.shifts.map((s) => ({ date: s.date, kind: "shift" as const, shift: s })),
    ...dashboard.absences.map((a) => ({ date: a.date, kind: "absence" as const, absence: a })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Stundenkonto</p>
            <p data-testid="balance" className={cn("text-2xl font-bold", account.balanceMinutes < 0 ? "text-red-700" : "text-emerald-700")}>
              {account.balanceMinutes > 0 ? "+" : ""}
              {formatDuration(account.balanceMinutes)} Std.
            </p>
            <p className="text-[11px] text-muted-foreground">
              Ist {formatDuration(account.workedMinutes + account.creditedMinutes)} / Soll {formatDuration(account.targetMinutes)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Resturlaub</p>
            <p data-testid="vacation" className="text-2xl font-bold">
              {account.vacationRemaining} Tage
            </p>
            <p className="text-[11px] text-muted-foreground">
              {account.vacationTaken} von {employee.vacationDaysPerYear} verplant
            </p>
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Mein Dienstplan</CardTitle>
        </CardHeader>
        <CardContent>
          {days.length === 0 && <p className="text-sm text-muted-foreground">Noch keine veröffentlichten Dienste.</p>}
          <ul className="flex flex-col divide-y divide-border">
            {days.map((day) => (
              <li key={`${day.date}-${day.kind}-${day.kind === "shift" ? day.shift.locationId : day.absence.type}`} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className={cn("w-20 shrink-0 font-semibold", day.date === today && "text-primary")}>{day.date === today ? "Heute" : formatDayLabel(day.date)}</span>
                {day.kind === "shift" ? (
                  <span className={cn("flex flex-1 flex-wrap items-center gap-1.5", day.shift.cancelledOn !== null && "text-muted-foreground line-through")}>
                    <Badge>{day.shift.locationCode}</Badge>
                    {formatTime(day.shift.startMinutes)}–{formatTime(day.shift.endMinutes)}
                    {day.shift.tags.map((tag) => (
                      <Badge key={tag} variant="secondary">
                        {TAG_LABELS[tag]}
                      </Badge>
                    ))}
                  </span>
                ) : (
                  <span className="flex-1">
                    <Badge variant="warning">{ABSENCE_LABELS[day.absence.type]}</Badge>
                  </span>
                )}
                {day.kind === "shift" && day.shift.cancelledOn === null && <span className="text-xs text-muted-foreground">{formatDuration(day.shift.netMinutes)} Std.</span>}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
