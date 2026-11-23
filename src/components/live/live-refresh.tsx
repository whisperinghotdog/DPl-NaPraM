"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

/** „Jetzt aktualisieren“ + optionales automatisches Neuladen; zeigt den Zeitpunkt der letzten Abfrage */
export function LiveRefresh({ at }: { at: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [auto, setAuto] = useState(false);
  const refresh = () => startTransition(() => router.refresh());

  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => startTransition(() => router.refresh()), 60_000);
    return () => clearInterval(t);
  }, [auto, router]);

  const time = new Date(at).toLocaleTimeString("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="text-xs text-slate-500" data-testid="live-stand">
        Stand der Abfrage: <span className="tabular font-medium text-slate-700">{time}</span>
      </span>
      <label className="flex items-center gap-1.5 text-xs text-slate-600">
        <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="size-3.5" />
        alle 60 s automatisch
      </label>
      <button
        onClick={refresh}
        disabled={pending}
        className="inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
      >
        <RefreshCw className={`size-4 ${pending ? "animate-spin" : ""}`} aria-hidden />
        Jetzt aktualisieren
      </button>
    </div>
  );
}
