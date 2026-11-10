"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import type { SelfServiceActions } from "@/lib/action-types";
import { addDays } from "@/lib/domain/time";

type Kind = "URLAUB" | "FZA" | "WUNSCH";
const KINDS: { kind: Kind; label: string }[] = [
  { kind: "URLAUB", label: "Urlaub" },
  { kind: "FZA", label: "Freizeitausgleich" },
  { kind: "WUNSCH", label: "Wunschdienst" },
];

export interface RequestFormsProps {
  today: string;
  locations: { id: string; code: string; name: string }[];
  actions: Pick<SelfServiceActions, "createAbsenceRequest" | "createWishRequest">;
}

/** 2-Klick-Anträge: 1. Antragsart wählen (Datum ist vorbelegt), 2. „Antrag senden“. */
export function RequestForms({ today, locations, actions }: RequestFormsProps) {
  const router = useRouter();
  const [kind, setKind] = useState<Kind | null>(null);
  const [dateFrom, setDateFrom] = useState(addDays(today, 1));
  const [dateTo, setDateTo] = useState(addDays(today, 1));
  const [locationId, setLocationId] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = () => {
    if (!kind) return;
    startTransition(async () => {
      const result =
        kind === "WUNSCH"
          ? await actions.createWishRequest({ date: dateFrom, locationId: locationId || null, note })
          : await actions.createAbsenceRequest({ type: kind, dateFrom, dateTo, note });
      if (result.ok) {
        setMessage({ ok: true, text: "Antrag gesendet – der Planer wurde informiert." });
        setKind(null);
        setNote("");
        router.refresh();
      } else {
        setMessage({ ok: false, text: result.error });
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Neuer Antrag</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="grid grid-cols-3 gap-2">
          {KINDS.map((k) => (
            <Button key={k.kind} variant={kind === k.kind ? "default" : "outline"} className="h-14 whitespace-normal text-xs" aria-pressed={kind === k.kind} onClick={() => setKind(k.kind)}>
              {k.label}
            </Button>
          ))}
        </div>
        {kind && (
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1">
                <Label htmlFor="req-from">{kind === "WUNSCH" ? "Tag" : "Von"}</Label>
                <Input id="req-from" type="date" min={today} value={dateFrom} onChange={(e) => {
                    setDateFrom(e.target.value);
                    if (dateTo < e.target.value) setDateTo(e.target.value);
                  }}
                  required
                />
              </div>
              {kind === "WUNSCH" ? (
                <div className="flex flex-col gap-1">
                  <Label htmlFor="req-location">Standort</Label>
                  <Select id="req-location" value={locationId} onChange={(e) => setLocationId(e.target.value)}>
                    <option value="">egal</option>
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.code}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : (
                <div className="flex flex-col gap-1">
                  <Label htmlFor="req-to">Bis</Label>
                  <Input id="req-to" type="date" min={dateFrom} value={dateTo} onChange={(e) => setDateTo(e.target.value)} required />
                </div>
              )}
            </div>
            <Input aria-label="Bemerkung" placeholder="Bemerkung (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
            <Button type="submit" size="lg" disabled={pending}>
              Antrag senden
            </Button>
          </form>
        )}
        {message && (
          <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-sm text-emerald-700" : "text-sm text-destructive"}>
            {message.text}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
