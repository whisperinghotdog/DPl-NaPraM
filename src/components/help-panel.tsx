"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { BookOpen, CircleHelp, Lightbulb, Search, X } from "lucide-react";
import { GLOSSARY, helpFor } from "@/lib/help";

export const OPEN_HELP_EVENT = "napram:help";

/**
 * Kontexthilfe: „So funktioniert diese Seite“ + Begriffserklärung.
 * Öffnen über den Hilfe-Knopf in der Kopfzeile, „Hilfe & Begriffe“ in der Navigation oder die Taste „?“.
 */
export function HelpPanel() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"seite" | "begriffe">("seite");
  const [q, setQ] = useState("");
  const help = helpFor(pathname);

  useEffect(() => {
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent<{ tab?: "seite" | "begriffe"; term?: string }>).detail;
      setTab(detail?.tab ?? "seite");
      setQ(detail?.term ?? "");
      setOpen(true);
    };
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if (e.key === "Escape") setOpen(false);
      else if (e.key === "?" && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setTab("seite");
        setOpen((o) => !o);
      }
    };
    window.addEventListener(OPEN_HELP_EVENT, onOpen);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(OPEN_HELP_EVENT, onOpen);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const terms = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = needle ? GLOSSARY.filter((g) => g.term.toLowerCase().includes(needle) || g.text.toLowerCase().includes(needle)) : GLOSSARY;
    return [...list].sort((a, b) => a.term.localeCompare(b.term, "de"));
  }, [q]);

  const pageTerms = GLOSSARY.filter((g) => help.terms?.includes(g.term));

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setTab("seite");
          setOpen(true);
        }}
        className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-900"
        aria-label="Hilfe zu dieser Seite"
        title="Hilfe zu dieser Seite (Taste ?)"
      >
        <CircleHelp className="size-4" aria-hidden />
        <span className="hidden lg:inline">Hilfe</span>
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="help-title">
          <button className="absolute inset-0 bg-slate-900/30" aria-label="Hilfe schließen" onClick={() => setOpen(false)} />
          <aside className="relative flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-brand-600">Hilfe</div>
                <h2 id="help-title" className="text-lg font-semibold text-slate-900">
                  {tab === "seite" ? help.title : "Begriffe"}
                </h2>
              </div>
              <button onClick={() => setOpen(false)} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Schließen">
                <X className="size-5" />
              </button>
            </div>

            <div className="flex gap-1 border-b border-slate-200 px-5 pt-2" role="tablist">
              {(
                [
                  { key: "seite", label: "Diese Seite", Icon: Lightbulb },
                  { key: "begriffe", label: "Begriffe A–Z", Icon: BookOpen },
                ] as const
              ).map(({ key, label, Icon }) => (
                <button
                  key={key}
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm ${
                    tab === key ? "border-brand-600 font-medium text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <Icon className="size-4" aria-hidden /> {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-5">
              {tab === "seite" ? (
                <div className="space-y-6 text-sm">
                  <p className="rounded-lg bg-brand-50 px-4 py-3 text-brand-800">{help.purpose}</p>

                  <section>
                    <h3 className="mb-3 font-semibold text-slate-900">So geht&apos;s</h3>
                    <ol className="space-y-3">
                      {help.steps.map((s, i) => (
                        <li key={i} className="flex gap-3">
                          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white">{i + 1}</span>
                          <span className="pt-0.5 text-slate-700">{s}</span>
                        </li>
                      ))}
                    </ol>
                  </section>

                  {help.tips?.length ? (
                    <section>
                      <h3 className="mb-2 font-semibold text-slate-900">Gut zu wissen</h3>
                      <ul className="space-y-2">
                        {help.tips.map((t, i) => (
                          <li key={i} className="flex gap-2 text-slate-600">
                            <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden />
                            {t}
                          </li>
                        ))}
                      </ul>
                    </section>
                  ) : null}

                  {pageTerms.length ? (
                    <section>
                      <h3 className="mb-2 font-semibold text-slate-900">Wichtige Begriffe hier</h3>
                      <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                        {pageTerms.map((g) => (
                          <div key={g.term} className="px-3 py-2">
                            <dt className="font-medium text-slate-800">{g.term}</dt>
                            <dd className="text-slate-600">{g.text}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-4 text-sm">
                  <label className="relative block">
                    <span className="sr-only">Begriff suchen</span>
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
                    <input
                      autoFocus
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Begriff suchen, z. B. Lücke"
                      className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
                    />
                  </label>
                  {terms.length ? (
                    <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                      {terms.map((g) => (
                        <div key={g.term} className="px-3 py-2.5">
                          <dt className="font-medium text-slate-800">{g.term}</dt>
                          <dd className="text-slate-600">{g.text}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p className="text-slate-500">Kein passender Begriff gefunden.</p>
                  )}
                </div>
              )}
            </div>

            <div className="border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
              Tipp: Taste <kbd className="rounded border border-slate-200 bg-slate-50 px-1">?</kbd> öffnet diese Hilfe überall,{" "}
              <kbd className="rounded border border-slate-200 bg-slate-50 px-1">Esc</kbd> schließt sie.
            </div>
          </aside>
        </div>
      ) : null}
    </>
  );
}
