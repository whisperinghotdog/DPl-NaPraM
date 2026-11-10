"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SelfServiceActions } from "@/lib/action-types";
import { formatDayLabel, formatTime } from "@/lib/domain/time";
import type { MyShift } from "@/lib/server/me";
import type { RequestView, SwapCandidate } from "@/lib/server/requests";
import { cn } from "@/lib/utils";

export interface SwapPanelProps {
  shifts: MyShift[];
  incoming: RequestView[];
  actions: Pick<SelfServiceActions, "listSwapCandidates" | "createSwapRequest" | "respondToSwap">;
}

const shiftKey = (s: Pick<MyShift, "date" | "locationId">) => `${s.date}|${s.locationId}`;

/** Digitaler Schichttausch: eigene Schicht wählen, qualifizierten Kollegen antippen – der Planer gibt frei. */
export function SwapPanel({ shifts, incoming, actions }: SwapPanelProps) {
  const router = useRouter();
  const [selected, setSelected] = useState<MyShift | null>(null);
  const [candidates, setCandidates] = useState<SwapCandidate[] | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const choose = (shift: MyShift) => {
    setSelected(shift);
    setCandidates(null);
    setMessage(null);
    startTransition(async () => {
      const result = await actions.listSwapCandidates(shift.date, shift.locationId);
      if (result.ok) setCandidates(result.data);
      else setMessage({ ok: false, text: result.error });
    });
  };

  const request = (candidate: SwapCandidate) => {
    if (!selected) return;
    startTransition(async () => {
      const result = await actions.createSwapRequest({ date: selected.date, locationId: selected.locationId, swapWithId: candidate.id });
      if (result.ok) {
        setMessage({ ok: true, text: `Tauschanfrage an ${candidate.kuerzel} gesendet.` });
        setSelected(null);
        setCandidates(null);
        router.refresh();
      } else {
        setMessage({ ok: false, text: result.error });
      }
    });
  };

  const respond = (requestId: string, accept: boolean) =>
    startTransition(async () => {
      const result = await actions.respondToSwap(requestId, accept);
      setMessage(result.ok ? { ok: true, text: accept ? "Zugesagt – der Planer gibt den Tausch noch frei." : "Anfrage abgelehnt." } : { ok: false, text: result.error });
      if (result.ok) router.refresh();
    });

  return (
    <div className="flex flex-col gap-4">
      {incoming.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Anfragen an mich</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {incoming.map((r) => (
              <div key={r.id} className="rounded-lg border border-border p-2 text-sm">
                <p>
                  <span className="font-semibold">{r.kuerzel}</span> möchte die Schicht am {formatDayLabel(r.dateFrom)} in {r.locationCode} an dich abgeben.
                </p>
                <div className="mt-2 flex gap-2">
                  <Button className="flex-1" disabled={pending} onClick={() => respond(r.id, true)}>
                    Übernehmen
                  </Button>
                  <Button className="flex-1" variant="outline" disabled={pending} onClick={() => respond(r.id, false)}>
                    Ablehnen
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Schicht tauschen</CardTitle>
          <p className="text-xs text-muted-foreground">1. Schicht wählen · 2. Kollegen antippen</p>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {shifts.length === 0 && <p className="text-sm text-muted-foreground">Keine anstehenden Schichten.</p>}
          {shifts.map((shift) => {
            const active = selected !== null && shiftKey(selected) === shiftKey(shift);
            return (
              <div key={shiftKey(shift)}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => choose(shift)}
                  className={cn("flex w-full items-center justify-between rounded-lg border border-border p-3 text-left text-sm", active && "border-primary bg-accent/40")}
                >
                  <span className="font-semibold">{formatDayLabel(shift.date)}</span>
                  <span>
                    {shift.locationCode} · {formatTime(shift.startMinutes)}–{formatTime(shift.endMinutes)}
                  </span>
                </button>
                {active && candidates !== null && (
                  <div className="mt-1 flex flex-wrap gap-2 pl-2">
                    {candidates.length === 0 && <p className="text-xs text-muted-foreground">Kein qualifizierter Kollege ist an diesem Tag frei.</p>}
                    {candidates.map((c) => (
                      <Button key={c.id} size="sm" variant="secondary" disabled={pending} onClick={() => request(c)} aria-label={`Tausch mit ${c.kuerzel} anfragen`}>
                        {c.kuerzel} · {c.name}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {message && (
            <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-sm text-emerald-700" : "text-sm text-destructive"}>
              {message.text}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
