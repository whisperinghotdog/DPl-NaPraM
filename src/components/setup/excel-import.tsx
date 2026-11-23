"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Database, Download, FileSpreadsheet, Upload } from "lucide-react";

type RowStatus = "NEU" | "VORHANDEN" | "WARNUNG" | "FEHLER";
type Report = {
  summary: { neu: number; vorhanden: number; warnungen: number; fehler: number; willImport: number };
  sheets: { name: string; title: string; found: boolean; rows: { row: number; status: RowStatus; willImport: boolean; label: string; messages: string[] }[] }[];
  sha256: string;
};
type Result = { created: { locations: number; rooms: number; people: number; demands: number }; credentials: { name: string; email: string; password: string }[] };

const BADGE: Record<RowStatus, string> = {
  NEU: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  VORHANDEN: "bg-slate-100 text-slate-600 ring-slate-200",
  WARNUNG: "bg-amber-50 text-amber-800 ring-amber-200",
  FEHLER: "bg-red-50 text-red-700 ring-red-200",
};
const BADGE_TEXT: Record<RowStatus, string> = { NEU: "Neu", VORHANDEN: "Vorhanden", WARNUNG: "Warnung", FEHLER: "Fehler" };

export function ExcelImport({ canPlan, canStaff, demo }: { canPlan: boolean; canStaff: boolean; demo: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"check" | "commit" | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function send(f: File, mode: "check" | "commit") {
    setBusy(mode);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", f);
      fd.append("mode", mode);
      const res = await fetch("/api/import/excel", { method: "POST", body: fd });
      const j = (await res.json().catch(() => ({}))) as { error?: string; report?: Report; result?: Result };
      if (!res.ok || !j.report) {
        setError(j.error ?? "Import fehlgeschlagen");
        return;
      }
      setReport(j.report);
      setResult(mode === "commit" ? (j.result ?? null) : null);
    } finally {
      setBusy(null);
    }
  }

  function pick(f: File | null) {
    setFile(f);
    setReport(null);
    setResult(null);
    setError(null);
    if (f) void send(f, "check");
  }

  const s = report?.summary;
  return (
    <div className="space-y-5" data-testid="excel-import">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <FileSpreadsheet className="size-5 text-emerald-600" aria-hidden /> Vorlagen
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Tabellenblätter <code className="text-xs">Standorte_Saele</code>, <code className="text-xs">Personal</code>, <code className="text-xs">Bedarfe</code> plus ein Blatt „Hinweise“ mit gültigen Kürzeln.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href="/api/import/template?kind=leer" download className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
            <Download className="size-4" aria-hidden /> Leere Excel-Vorlage (.xlsx) herunterladen
          </a>
          <a href="/api/import/template?kind=beispiel" download className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700">
            <Download className="size-4" aria-hidden /> Beispiel-Excel mit Testfällen (.xlsx) herunterladen
          </a>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Beispiel: 1 neuer Standort + Saal, 2 neue Personen mit Qualifikation, 2 neue Bedarfe (Dienstag nächster Woche) – dazu 1 Duplikat (Warnung), 1 ungültige Uhrzeit (Fehler) und bereits
          vorhandene Datensätze (übersprungen).
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <span className="flex size-6 items-center justify-center rounded-full bg-brand-600 text-xs text-white">1</span> Hochladen & prüfen (Dry-Run)
        </h2>
        <div
          className="mt-3 flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 px-4 py-6 text-center"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            pick(e.dataTransfer.files[0] ?? null);
          }}
        >
          <Upload className="size-6 text-slate-400" aria-hidden />
          <p className="text-sm text-slate-600">.xlsx-Datei hierher ziehen oder</p>
          <label className="cursor-pointer rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">
            Datei auswählen
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              data-testid="import-file"
              onChange={(e) => {
                pick(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
          </label>
          {file ? <p className="text-xs text-slate-500">{file.name}</p> : null}
        </div>
        {!canPlan ? <p className="mt-2 text-xs text-amber-700">Ihnen fehlt „Plan bearbeiten“ – Zeilen im Blatt Bedarfe werden als Fehler ausgewiesen.</p> : null}
        {!canStaff ? <p className="mt-1 text-xs text-amber-700">Ohne „Rechte & Personal verwalten“ lassen sich keine Personen mit Rolle Pflegeleitung/Verwaltung importieren.</p> : null}
        {busy === "check" ? <p className="mt-3 text-sm text-slate-500">Prüfe Datei …</p> : null}
        {error ? (
          <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200" role="alert">
            {error}
          </p>
        ) : null}
      </section>

      {report && s ? (
        <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5" data-testid="import-report">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-slate-900">Prüfbericht</h2>
            {!result ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800 ring-1 ring-sky-200" data-testid="dry-run-hint">
                <Database className="size-3.5" aria-hidden /> Nur geprüft – in der Datenbank wurde nichts geändert
              </span>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="import-tiles">
            {[
              { label: "Neu anzulegen", value: s.neu, cls: "border-emerald-200 bg-emerald-50 text-emerald-900" },
              { label: "Bereits vorhanden / übersprungen", value: s.vorhanden, cls: "border-slate-200 bg-slate-50 text-slate-700" },
              { label: "Warnungen", value: s.warnungen, cls: "border-amber-200 bg-amber-50 text-amber-900" },
              { label: "Fehler / blockiert", value: s.fehler, cls: "border-red-200 bg-red-50 text-red-800" },
            ].map((t) => (
              <div key={t.label} className={`rounded-lg border p-3 ${t.cls}`}>
                <div className="text-xs font-medium">{t.label}</div>
                <div className="tabular text-2xl font-semibold">{t.value}</div>
              </div>
            ))}
          </div>

          {report.sheets.map((sh) => (
            <div key={sh.name}>
              <h3 className="mb-1.5 text-sm font-semibold text-slate-800">
                {sh.title} <span className="font-mono text-xs font-normal text-slate-400">{sh.name}</span>
              </h3>
              {!sh.found ? (
                <p className="text-xs text-slate-500">Tabellenblatt nicht in der Datei enthalten.</p>
              ) : sh.rows.length === 0 ? (
                <p className="text-xs text-slate-500">Keine Datenzeilen.</p>
              ) : (
                <div className="overflow-x-auto rounded-md border border-slate-200">
                  <table className="w-full min-w-[720px] text-sm" data-testid={`report-${sh.name}`}>
                    <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="w-16 px-3 py-1.5">Zeile</th>
                        <th className="w-28 px-3 py-1.5">Status</th>
                        <th className="px-3 py-1.5">Datensatz</th>
                        <th className="px-3 py-1.5">Begründung</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sh.rows.map((r) => (
                        <tr key={r.row} className="border-t border-slate-100 align-top" data-status={r.status}>
                          <td className="tabular px-3 py-1.5 text-slate-500">{r.row}</td>
                          <td className="px-3 py-1.5">
                            <span className={`rounded px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset ${BADGE[r.status]}`}>{BADGE_TEXT[r.status]}</span>
                            {r.status === "WARNUNG" ? <div className="mt-0.5 text-[11px] text-slate-500">{r.willImport ? "wird übernommen" : "wird übersprungen"}</div> : null}
                          </td>
                          <td className="px-3 py-1.5 text-slate-700">{r.label}</td>
                          <td className="px-3 py-1.5 text-slate-600">
                            {r.messages.map((m) => (
                              <div key={m}>{m}</div>
                            ))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}

          {!result ? (
            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
              <span className="flex size-6 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white">2</span>
              <button
                type="button"
                disabled={s.willImport === 0 || busy !== null || !file}
                onClick={() => file && send(file, "commit")}
                className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy === "commit" ? "Übernehme …" : "Gültige Zeilen jetzt übernehmen"}
              </button>
              <span className="text-xs text-slate-500">
                {s.willImport === 0 ? "Keine gültige neue Zeile – nichts zu übernehmen." : `${s.willImport} Zeilen werden in einer Transaktion angelegt; Fehler und Vorhandenes werden übersprungen.`}
              </span>
            </div>
          ) : null}
        </section>
      ) : null}

      {result ? (
        <section className="rounded-lg border border-emerald-300 bg-emerald-50 p-5" role="status" data-testid="import-done">
          <h2 className="flex items-center gap-2 font-semibold text-emerald-900">
            <CheckCircle2 className="size-5" aria-hidden /> Import abgeschlossen
          </h2>
          <p className="mt-1 text-sm text-emerald-900">
            Angelegt: {result.created.locations} Standort(e), {result.created.rooms} Saal/Säle, {result.created.people} Person(en), {result.created.demands} Bedarf(e). Übersprungen:{" "}
            {s?.vorhanden ?? 0} vorhanden, {s?.fehler ?? 0} fehlerhaft. Der Import ist im Protokoll vermerkt.
          </p>
          {result.credentials.length ? (
            <div className="mt-3 text-sm text-emerald-900">
              <div className="font-medium">Initialpasswörter {demo ? "(Demo-Modus)" : "(einmalige Anzeige)"}:</div>
              <ul className="mt-1 space-y-0.5">
                {result.credentials.map((c) => (
                  <li key={c.email}>
                    {c.name} · <span className="font-mono">{c.email}</span> · <span className="font-mono font-semibold">{c.password}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2 text-sm">
            <Link href="/stammdaten" className="rounded-md bg-white px-3 py-1.5 text-emerald-800 ring-1 ring-emerald-300 hover:bg-emerald-100">
              Stammdaten ansehen
            </Link>
            <Link href="/dienstplan" className="rounded-md bg-white px-3 py-1.5 text-emerald-800 ring-1 ring-emerald-300 hover:bg-emerald-100">
              Zum Dienstplan
            </Link>
            <button type="button" onClick={() => pick(null)} className="rounded-md px-3 py-1.5 text-emerald-800 hover:underline">
              Weitere Datei importieren
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
