"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Sparkles, X } from "lucide-react";
import { OPEN_HELP_EVENT } from "./help-panel";

const KEY = (id: string) => `napram:hint:${id}`;

/**
 * Einmaliger Einstiegshinweis je Bereich. „Verstanden“ blendet ihn für diesen Browser dauerhaft aus.
 * Ohne Browser-Speicher (privates Fenster) wird er einfach wieder angezeigt – nie ein Fehler.
 */
export function FirstVisitHint({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    let seen = false;
    try {
      seen = window.localStorage.getItem(KEY(id)) === "1";
    } catch {
      // Speicher nicht verfügbar → Hinweis zeigen
    }
    // Erst nach dem Mount entscheiden (kein Hydrations-Unterschied zum Server)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShow(!seen);
  }, [id]);

  if (!show) return null;
  const dismiss = () => {
    try {
      window.localStorage.setItem(KEY(id), "1");
    } catch {
      // ignorieren
    }
    setShow(false);
  };

  return (
    <div className="relative flex gap-3 rounded-lg border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-900" role="note" data-testid="first-visit-hint">
      <Sparkles className="mt-0.5 size-5 shrink-0 text-brand-600" aria-hidden />
      <div className="min-w-0 flex-1 pr-6">
        <div className="font-semibold">{title}</div>
        <div className="mt-0.5 text-brand-800">{children}</div>
        <div className="mt-2 flex flex-wrap gap-2">
          <button onClick={dismiss} className="rounded-md bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700">
            Verstanden
          </button>
          <button
            onClick={() => window.dispatchEvent(new CustomEvent(OPEN_HELP_EVENT))}
            className="rounded-md border border-brand-200 bg-white px-3 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-50"
          >
            Hilfe zu dieser Seite
          </button>
        </div>
      </div>
      <button onClick={dismiss} className="absolute right-2 top-2 rounded p-1 text-brand-500 hover:bg-brand-100" aria-label="Hinweis ausblenden">
        <X className="size-4" />
      </button>
    </div>
  );
}
