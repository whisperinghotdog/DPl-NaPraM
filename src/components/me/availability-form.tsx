"use client";

import { useState, useTransition } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SelfServiceActions } from "@/lib/action-types";
import type { AvailabilityView } from "@/lib/server/requests";
import { cn } from "@/lib/utils";

const DAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

export interface AvailabilityFormProps {
  initial: AvailabilityView[];
  setAvailability: SelfServiceActions["setAvailability"];
}

/** Allgemeine Verfügbarkeit je Wochentag – ein Tipp schaltet um und speichert sofort. */
export function AvailabilityForm({ initial, setAvailability }: AvailabilityFormProps) {
  const [days, setDays] = useState(initial);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const toggle = (weekday: number) => {
    const current = days.find((d) => d.weekday === weekday);
    if (!current) return;
    const available = !current.available;
    setDays((list) => list.map((d) => (d.weekday === weekday ? { ...d, available } : d)));
    startTransition(async () => {
      const result = await setAvailability({ weekday, available });
      if (result.ok) {
        setError("");
      } else {
        setError(result.error);
        setDays((list) => list.map((d) => (d.weekday === weekday ? { ...d, available: !available } : d)));
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Allgemeine Verfügbarkeit</CardTitle>
        <p className="text-xs text-muted-foreground">Tippe auf einen Wochentag, um ihn als verfügbar oder nicht verfügbar zu melden.</p>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-7 gap-1">
          {days.map((d) => (
            <button
              key={d.weekday}
              type="button"
              aria-pressed={d.available}
              aria-label={`${DAYS[d.weekday - 1]}: ${d.available ? "verfügbar" : "nicht verfügbar"}`}
              disabled={pending}
              onClick={() => toggle(d.weekday)}
              className={cn("h-12 rounded-md border text-sm font-semibold", d.available ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-border bg-muted text-muted-foreground line-through")}
            >
              {DAYS[d.weekday - 1]}
            </button>
          ))}
        </div>
        {error !== "" && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
