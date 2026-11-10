"use client";

import { Check, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/domain/time";
import type { RequestType, RequestView } from "@/lib/server/requests";

const TYPE_LABELS: Record<RequestType, string> = { URLAUB: "Urlaub", FZA: "FZA", WUNSCH: "Wunschdienst", TAUSCH: "Schichttausch" };

export interface InboxProps {
  requests: readonly RequestView[];
  disabled?: boolean;
  onDecide: (requestId: string, approve: boolean) => void;
}

function describe(request: RequestView): string {
  const range = request.dateFrom === request.dateTo ? formatDate(request.dateFrom) : `${formatDate(request.dateFrom)} – ${formatDate(request.dateTo)}`;
  if (request.type === "TAUSCH") return `${range} · ${request.locationCode ?? ""} → ${request.swapWithKuerzel ?? "?"}`;
  if (request.type === "WUNSCH") return `${range}${request.locationCode ? ` · ${request.locationCode}` : ""}`;
  return range;
}

/** Antrags-Inbox: offene Urlaubs-, FZA-, Wunschdienst- und Tausch-Anträge mit 1-Klick-Entscheidung. */
export function Inbox({ requests, disabled = false, onDecide }: InboxProps) {
  return (
    <section aria-label="Antrags-Inbox" className="flex flex-col gap-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        Antrags-Inbox <Badge variant={requests.length > 0 ? "warning" : "secondary"}>{requests.length}</Badge>
      </h2>
      {requests.length === 0 && <p className="text-xs text-muted-foreground">Keine offenen Anträge.</p>}
      <ul className="flex flex-col gap-2">
        {requests.map((request) => (
          <li key={request.id} className="rounded-lg border border-border bg-card p-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">
                {request.kuerzel} <span className="font-normal text-muted-foreground">{request.employeeName}</span>
              </span>
              <Badge>{TYPE_LABELS[request.type]}</Badge>
            </div>
            <p className="mt-1">{describe(request)}</p>
            {request.note !== "" && <p className="mt-0.5 text-muted-foreground">„{request.note}“</p>}
            <div className="mt-2 flex gap-2">
              <Button size="sm" className="flex-1" disabled={disabled} onClick={() => onDecide(request.id, true)} aria-label={`Antrag von ${request.kuerzel} genehmigen`}>
                <Check /> Genehmigen
              </Button>
              <Button size="sm" variant="outline" className="flex-1" disabled={disabled} onClick={() => onDecide(request.id, false)} aria-label={`Antrag von ${request.kuerzel} ablehnen`}>
                <X /> Ablehnen
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
