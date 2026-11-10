"use client";

import { useState, useTransition } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import type { SaveEmployeeAction } from "@/lib/action-types";
import { QUALIFICATIONS, QUALIFICATION_LABELS } from "@/lib/domain/constants";
import { formatDuration } from "@/lib/domain/time";
import type { EmployeeInput, EmployeeRecord } from "@/lib/server/employees";

export interface EmployeeAdminProps {
  initialEmployees: EmployeeRecord[];
  canEdit: boolean;
  today: string;
  saveEmployee: SaveEmployeeAction;
}

const emptyForm = (today: string): EmployeeInput => ({
  kuerzel: "",
  name: "",
  qualification: "A",
  weeklyTargetHours: 38.5,
  vacationDaysPerYear: 30,
  openingBalanceMinutes: 0,
  accountStart: today,
  active: true,
});

/** Mitarbeiter-Stammdaten: Kürzel, Name, Sollstunden, Urlaubsanspruch, Stundensaldo, Qualifikation. */
export function EmployeeAdmin({ initialEmployees, canEdit, today, saveEmployee }: EmployeeAdminProps) {
  const [employees, setEmployees] = useState(initialEmployees);
  const [form, setForm] = useState<EmployeeInput>(emptyForm(today));
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const set = <K extends keyof EmployeeInput>(key: K, value: EmployeeInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const submit = () =>
    startTransition(async () => {
      const result = await saveEmployee(form);
      if (result.ok) {
        setEmployees(result.data);
        setForm(emptyForm(today));
        setError("");
      } else {
        setError(result.error);
      }
    });

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
      <Card>
        <CardHeader>
          <CardTitle>Mitarbeiter</CardTitle>
        </CardHeader>
        <CardContent>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th>Kürzel</th>
                <th>Name</th>
                <th>Qualifikation</th>
                <th className="text-right">Soll/Woche</th>
                <th className="text-right">Urlaub/Jahr</th>
                <th className="text-right">Saldo-Übertrag</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {employees.map((e) => (
                <tr key={e.id} className="border-t border-border">
                  <td className="py-1 font-semibold">{e.kuerzel}</td>
                  <td>{e.name}</td>
                  <td>
                    {QUALIFICATION_LABELS[e.qualification]} ({e.qualification})
                  </td>
                  <td className="text-right">{e.weeklyTargetHours} Std.</td>
                  <td className="text-right">{e.vacationDaysPerYear} Tage</td>
                  <td className="text-right">{formatDuration(e.openingBalanceMinutes)}</td>
                  <td className="text-right">
                    {!e.active && <Badge variant="secondary">inaktiv</Badge>}
                    {canEdit && (
                      <Button variant="ghost" size="sm" onClick={() => setForm({ ...e })} aria-label={`${e.kuerzel} bearbeiten`}>
                        Bearbeiten
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
      {canEdit && (
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>{form.id ? `${form.kuerzel} bearbeiten` : "Neuer Mitarbeiter"}</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                submit();
              }}
            >
              <div className="flex flex-col gap-1">
                <Label htmlFor="kuerzel">Kürzel (5 Buchstaben)</Label>
                <Input id="kuerzel" value={form.kuerzel} maxLength={5} onChange={(e) => set("kuerzel", e.target.value)} placeholder="JaGei" required />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="name">Name</Label>
                <Input id="name" value={form.name} onChange={(e) => set("name", e.target.value)} required />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="qualification">Qualifikation</Label>
                <Select id="qualification" value={form.qualification} onChange={(e) => set("qualification", e.target.value)}>
                  {QUALIFICATIONS.map((q) => (
                    <option key={q} value={q}>
                      {QUALIFICATION_LABELS[q]} ({q})
                    </option>
                  ))}
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <Label htmlFor="weekly">Sollstunden/Woche</Label>
                  <Input id="weekly" type="number" step="0.5" min={0} max={60} value={form.weeklyTargetHours} onChange={(e) => set("weeklyTargetHours", Number(e.target.value))} />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="vacation">Urlaubstage/Jahr</Label>
                  <Input id="vacation" type="number" min={0} max={60} value={form.vacationDaysPerYear} onChange={(e) => set("vacationDaysPerYear", Number(e.target.value))} />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="balance">Saldo-Übertrag (Min.)</Label>
                  <Input id="balance" type="number" step={1} value={form.openingBalanceMinutes} onChange={(e) => set("openingBalanceMinutes", Number(e.target.value))} />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="start">Kontostart</Label>
                  <Input id="start" type="date" value={form.accountStart} onChange={(e) => set("accountStart", e.target.value)} required />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.active ?? true} onChange={(e) => set("active", e.target.checked)} /> aktiv
              </label>
              {error !== "" && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <div className="flex gap-2">
                <Button type="submit" disabled={pending} className="flex-1">
                  Speichern
                </Button>
                {form.id && (
                  <Button variant="outline" onClick={() => setForm(emptyForm(today))}>
                    Abbrechen
                  </Button>
                )}
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
