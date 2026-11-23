"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, CalendarRange, Check, DoorOpen, KeyRound, Plus, ShieldCheck, Trash2, Users } from "lucide-react";
import type { ProfessionGroup, UserRole } from "@prisma/client";

export type WizardData = {
  canStaff: boolean;
  locations: { id: string; code: string; name: string; address: string | null; rooms: { id: string; code: string; name: string }[] }[];
  quals: { id: string; code: string; name: string; professionGroup: ProfessionGroup | null }[];
  users: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
    roleLabel: string;
    group: ProfessionGroup;
    location: string | null;
    qualifications: string[];
    permissionCount: number;
    isAdmin: boolean;
    hasHr: boolean;
    hasSecondPassword: boolean;
  }[];
  templates: { id: string; name: string; weekday: number; room: string; op: string; demands: string[] }[];
};

const WEEKDAYS = ["", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
const GROUP_LABEL: Record<ProfessionGroup, string> = { PFLEGE: "Pflege", ARZT: "Ärztlicher Dienst", VERWALTUNG: "Verwaltung" };
const ROLES: { key: UserRole; label: string; group: ProfessionGroup; admin: boolean }[] = [
  { key: "PFLEGEKRAFT", label: "Pflegekraft", group: "PFLEGE", admin: false },
  { key: "ARZT", label: "Arzt / Ärztin", group: "ARZT", admin: false },
  { key: "DISPONENT", label: "Disponent", group: "PFLEGE", admin: false },
  { key: "PFLEGELEITUNG", label: "Pflegeleitung", group: "PFLEGE", admin: true },
  { key: "VERWALTUNG", label: "Verwaltung", group: "VERWALTUNG", admin: true },
];
const suggestCode = (name: string) =>
  name
    .toUpperCase()
    .replace(/Ä/g, "AE")
    .replace(/Ö/g, "OE")
    .replace(/Ü/g, "UE")
    .replace(/ß/g, "SS")
    .replace(/^STANDORT\s+/, "")
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, 12);

const inputCls = "mt-1 block w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100";

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block text-xs font-medium text-slate-600">
      {label}
      {children}
      {hint ? <span className="mt-0.5 block font-normal text-slate-400">{hint}</span> : null}
    </label>
  );
}

function Submit({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60">
      <Plus className="size-4" aria-hidden /> {children}
    </button>
  );
}

type Post = (url: string, body: unknown, ok: (j: Record<string, unknown>) => string) => Promise<boolean>;

export function SetupWizard({ data, initialStep }: { data: WizardData; initialStep: number | null }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "err" } | null>(null);

  const roomless = data.locations.filter((l) => l.rooms.length === 0);
  const hrWithout = data.users.filter((u) => u.hasHr && !u.hasSecondPassword);
  const steps = [
    { n: 1, title: "Standorte", icon: Building2, done: data.locations.length > 0, info: `${data.locations.length} Standorte` },
    { n: 2, title: "Säle", icon: DoorOpen, done: data.locations.length > 0 && roomless.length === 0, info: `${data.locations.reduce((n, l) => n + l.rooms.length, 0)} Säle` },
    { n: 3, title: "Personen & Qualifikationen", icon: Users, done: data.users.some((u) => u.qualifications.length > 0), info: `${data.users.length} aktive Personen` },
    { n: 4, title: "Konten & Rechte", icon: ShieldCheck, done: data.users.some((u) => u.isAdmin) && hrWithout.length === 0, info: `${data.users.filter((u) => u.isAdmin).length} Verwaltungskonten` },
    { n: 5, title: "Vorlagen", icon: CalendarRange, done: data.templates.length > 0, info: `${data.templates.length} Vorlagen` },
  ];
  const [step, setStep] = useState(initialStep ?? steps.find((s) => !s.done)?.n ?? 1);
  const doneCount = steps.filter((s) => s.done).length;

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(t);
  }, [toast]);

  const post: Post = async (url, body, ok) => {
    setBusy(true);
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        setToast({ text: String(j.error ?? "Speichern fehlgeschlagen"), tone: "err" });
        return false;
      }
      setToast({ text: ok(j), tone: "ok" });
      startTransition(() => router.refresh());
      return true;
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5" data-testid="setup-wizard">
      {/* Stepper mit echtem DB-Status */}
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="mb-3 flex items-center justify-between text-sm">
          <span className="font-medium text-slate-800">Fortschritt der Ersteinrichtung</span>
          <span className="tabular text-slate-600" data-testid="wizard-progress">
            {doneCount} von 5 Schritten erledigt
          </span>
        </div>
        <div className="mb-4 h-2 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${doneCount * 20}%` }} />
        </div>
        <ol className="grid gap-2 sm:grid-cols-5">
          {steps.map((s) => (
            <li key={s.n}>
              <button
                type="button"
                onClick={() => setStep(s.n)}
                aria-current={step === s.n ? "step" : undefined}
                data-done={s.done}
                className={`flex w-full items-center gap-2.5 rounded-md border px-3 py-2 text-left transition ${step === s.n ? "border-brand-500 bg-brand-50" : "border-slate-200 hover:bg-slate-50"}`}
              >
                <span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${s.done ? "bg-emerald-500 text-white" : "bg-slate-200 text-slate-700"}`}>
                  {s.done ? <Check className="size-4" aria-label="erledigt" /> : s.n}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-slate-800">{s.title}</span>
                  <span className="block truncate text-xs text-slate-500">{s.info}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-5" data-testid={`wizard-step-${step}`}>
        {step === 1 ? <StepLocations data={data} busy={busy} post={post} /> : null}
        {step === 2 ? <StepRooms data={data} busy={busy} post={post} roomless={roomless.map((l) => l.name)} /> : null}
        {step === 3 ? <StepPeople data={data} busy={busy} post={post} /> : null}
        {step === 4 ? <StepAccounts data={data} hrWithout={hrWithout.map((u) => u.name)} /> : null}
        {step === 5 ? <StepTemplates data={data} busy={busy} post={post} /> : null}
        <div className="mt-6 flex justify-between border-t border-slate-100 pt-4">
          <button type="button" disabled={step === 1} onClick={() => setStep(step - 1)} className="rounded-md border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40">
            Zurück
          </button>
          {step < 5 ? (
            <button type="button" onClick={() => setStep(step + 1)} className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800">
              Weiter zu Schritt {step + 1}
            </button>
          ) : (
            <Link href="/dienstplan" className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800">
              Fertig – zum Dienstplan
            </Link>
          )}
        </div>
      </div>

      {toast ? (
        <div role="status" className={`fixed inset-x-4 bottom-4 z-[60] mx-auto max-w-lg rounded-xl px-4 py-3 text-sm text-white shadow-lg ${toast.tone === "ok" ? "bg-slate-900" : "bg-red-700"}`}>
          {toast.text}
        </div>
      ) : null}
    </div>
  );
}

function StepHead({ n, title, text }: { n: number; title: string; text: string }) {
  return (
    <div className="mb-4">
      <div className="text-xs font-semibold uppercase tracking-wide text-brand-600">Schritt {n} von 5</div>
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      <p className="text-sm text-slate-600">{text}</p>
    </div>
  );
}

function StepLocations({ data, busy, post }: { data: WizardData; busy: boolean; post: Post }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [address, setAddress] = useState("");
  return (
    <div>
      <StepHead n={1} title="Standorte" text="Alle Praxisstandorte. Neue Standorte erscheinen sofort im Dienstplan-Filter, in Stammdaten und in der Live-Übersicht." />
      <ul className="mb-5 grid gap-2 sm:grid-cols-2">
        {data.locations.map((l) => (
          <li key={l.id} className="rounded-md border border-slate-200 px-3 py-2 text-sm">
            <div className="font-medium text-slate-800">
              {l.name} <span className="font-mono text-xs text-slate-400">{l.code}</span>
            </div>
            <div className="text-xs text-slate-500">
              {l.rooms.length} Säle{l.address ? ` · ${l.address}` : ""}
            </div>
          </li>
        ))}
      </ul>
      <form
        className="grid gap-3 rounded-md bg-slate-50 p-4 sm:grid-cols-[2fr_1fr_2fr_auto] sm:items-end"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await post("/api/setup/locations", { name, code, address }, () => `Standort „${name}“ angelegt – sofort im Dienstplan-Filter verfügbar.`)) {
            setName("");
            setCode("");
            setAddress("");
          }
        }}
      >
        <Field label="Name des Standorts">
          <input required value={name} onChange={(e) => (setName(e.target.value), setCode(suggestCode(e.target.value)))} className={inputCls} placeholder="z. B. Standort West" />
        </Field>
        <Field label="Kürzel">
          <input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className={`${inputCls} font-mono`} placeholder="WEST" />
        </Field>
        <Field label="Adresse (optional)">
          <input value={address} onChange={(e) => setAddress(e.target.value)} className={inputCls} />
        </Field>
        <Submit busy={busy}>Neuen Standort anlegen</Submit>
      </form>
    </div>
  );
}

function StepRooms({ data, busy, post, roomless }: { data: WizardData; busy: boolean; post: Post; roomless: string[] }) {
  const [locationId, setLocationId] = useState(data.locations.find((l) => l.rooms.length === 0)?.id ?? data.locations[0]?.id ?? "");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  return (
    <div>
      <StepHead n={2} title="OP-Säle" text="Säle je Standort. Ein Schritt gilt als erledigt, wenn jeder Standort mindestens einen Saal hat." />
      {roomless.length ? <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200">Noch ohne Saal: {roomless.join(", ")}</p> : null}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.locations.map((l) => (
          <div key={l.id} className="rounded-md border border-slate-200 p-3">
            <div className="mb-1.5 text-sm font-medium text-slate-800">{l.name}</div>
            {l.rooms.length ? (
              <ul className="flex flex-wrap gap-1.5">
                {l.rooms.map((r) => (
                  <li key={r.id} className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                    {r.name} <span className="font-mono text-slate-400">{r.code}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-400">noch keine Säle</p>
            )}
          </div>
        ))}
      </div>
      {data.locations.length === 0 ? (
        <p className="text-sm text-slate-500">Bitte zuerst einen Standort anlegen (Schritt 1).</p>
      ) : (
        <form
          className="grid gap-3 rounded-md bg-slate-50 p-4 sm:grid-cols-[2fr_2fr_1fr_auto] sm:items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            const loc = data.locations.find((l) => l.id === locationId)?.name;
            if (await post("/api/setup/rooms", { locationId, name, code }, () => `OP-Saal „${name}“ (${loc}) angelegt.`)) {
              setName("");
              setCode("");
            }
          }}
        >
          <Field label="Standort">
            <select value={locationId} onChange={(e) => setLocationId(e.target.value)} className={inputCls}>
              {data.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Name des Saals">
            <input required value={name} onChange={(e) => (setName(e.target.value), setCode(suggestCode(e.target.value)))} className={inputCls} placeholder="z. B. OP 5" />
          </Field>
          <Field label="Kürzel">
            <input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className={`${inputCls} font-mono`} placeholder="OP5" />
          </Field>
          <Submit busy={busy}>Neuen OP-Saal anlegen</Submit>
        </form>
      )}
    </div>
  );
}

function StepPeople({ data, busy, post }: { data: WizardData; busy: boolean; post: Post }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<UserRole>("PFLEGEKRAFT");
  const [locationId, setLocationId] = useState("");
  const [quals, setQuals] = useState<string[]>([]);
  const [created, setCreated] = useState<{ name: string; email: string; password: string } | null>(null);
  const group = ROLES.find((r) => r.key === role)!.group;
  const fitting = data.quals.filter((q) => !q.professionGroup || q.professionGroup === group);
  return (
    <div>
      <StepHead n={3} title="Personen & Qualifikationen" text="Mitarbeitende mit Rolle, Stammstandort und Qualifikationen. Rechte entstehen aus der Rollenvorlage und sind danach einzeln anpassbar." />
      <div className="mb-3 flex flex-wrap gap-1.5 text-xs">
        <span className="text-slate-500">Qualifikationen:</span>
        {data.quals.map((q) => (
          <span key={q.id} className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
            {q.name}
          </span>
        ))}
      </div>
      <div className="mb-5 max-h-64 overflow-y-auto rounded-md border border-slate-200">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-1.5">Person</th>
              <th className="px-3 py-1.5">Rolle</th>
              <th className="px-3 py-1.5">Stammstandort</th>
              <th className="px-3 py-1.5">Qualifikationen</th>
            </tr>
          </thead>
          <tbody>
            {data.users.map((u) => (
              <tr key={u.id} className="border-t border-slate-100">
                <td className="px-3 py-1.5 font-medium text-slate-800">{u.name}</td>
                <td className="px-3 py-1.5 text-slate-600">{u.roleLabel}</td>
                <td className="px-3 py-1.5 text-slate-600">{u.location ?? "–"}</td>
                <td className="px-3 py-1.5 text-slate-600">{u.qualifications.join(", ") || "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form
        className="space-y-3 rounded-md bg-slate-50 p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          let pw = "";
          const ok = await post("/api/setup/people", { name, email, role, primaryLocationId: locationId || null, qualificationIds: quals }, (j) => {
            pw = String(j.initialPassword ?? "");
            return `${name} angelegt – sofort im Dienstplan als Kandidat verfügbar.`;
          });
          if (ok) {
            setCreated({ name, email: email.trim().toLowerCase(), password: pw });
            setName("");
            setEmail("");
            setQuals([]);
          }
        }}
      >
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Name">
            <input required value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
          </Field>
          <Field label="E-Mail (Anmeldename)">
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Rolle" hint={ROLES.find((r) => r.key === role)!.admin && !data.canStaff ? "benötigt „Rechte & Personal verwalten“" : undefined}>
            <select value={role} onChange={(e) => (setRole(e.target.value as UserRole), setQuals([]))} className={inputCls}>
              {ROLES.map((r) => (
                <option key={r.key} value={r.key} disabled={r.admin && !data.canStaff}>
                  {r.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Stammstandort">
            <select value={locationId} onChange={(e) => setLocationId(e.target.value)} className={inputCls}>
              <option value="">– keiner –</option>
              {data.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <fieldset>
          <legend className="text-xs font-medium text-slate-600">Qualifikationen ({GROUP_LABEL[group]})</legend>
          <div className="mt-1 flex flex-wrap gap-3">
            {fitting.length === 0 ? <span className="text-xs text-slate-400">keine passenden Qualifikationen</span> : null}
            {fitting.map((q) => (
              <label key={q.id} className="flex items-center gap-1.5 text-sm text-slate-700">
                <input type="checkbox" checked={quals.includes(q.id)} onChange={(e) => setQuals(e.target.checked ? [...quals, q.id] : quals.filter((x) => x !== q.id))} />
                {q.name}
              </label>
            ))}
          </div>
        </fieldset>
        <Submit busy={busy}>Neue Person mit Qualifikationen anlegen</Submit>
      </form>
      {created ? (
        <p className="mt-3 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-900 ring-1 ring-emerald-200" data-testid="created-person">
          {created.name} kann sich mit <span className="font-mono">{created.email}</span> und dem Initialpasswort <span className="font-mono font-semibold">{created.password}</span> anmelden
          (einmalige Anzeige; Passwort-Änderung ist nicht enthalten).
        </p>
      ) : null}
    </div>
  );
}

function StepAccounts({ data, hrWithout }: { data: WizardData; hrWithout: string[] }) {
  return (
    <div>
      <StepHead n={4} title="Konten & Rechte" text="Aktive Konten mit Rolle und Rechte-Status. Erledigt, sobald es mindestens ein Verwaltungskonto gibt und jede Person mit HR-Recht ein Zweitpasswort hat." />
      {hrWithout.length ? (
        <p className="mb-3 flex items-center gap-1.5 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200">
          <KeyRound className="size-4" aria-hidden /> HR-Recht ohne Zweitpasswort (Tresor nicht nutzbar): {hrWithout.join(", ")}
        </p>
      ) : null}
      <div className="overflow-x-auto rounded-md border border-slate-200">
        <table className="w-full min-w-[640px] text-sm" data-testid="accounts-table">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-1.5">Konto</th>
              <th className="px-3 py-1.5">Rolle</th>
              <th className="px-3 py-1.5">Rechte</th>
              <th className="px-3 py-1.5">Verwaltung</th>
              <th className="px-3 py-1.5">HR-Tresor</th>
              <th className="px-3 py-1.5">Zweitpasswort</th>
            </tr>
          </thead>
          <tbody>
            {data.users.map((u) => (
              <tr key={u.id} className="border-t border-slate-100">
                <td className="px-3 py-1.5">
                  <div className="font-medium text-slate-800">{u.name}</div>
                  <div className="text-xs text-slate-500">{u.email}</div>
                </td>
                <td className="px-3 py-1.5 text-slate-600">{u.roleLabel}</td>
                <td className="tabular px-3 py-1.5 text-slate-600">{u.permissionCount}</td>
                <td className="px-3 py-1.5">{u.isAdmin ? <Check className="size-4 text-emerald-600" aria-label="ja" /> : <span className="text-slate-300">–</span>}</td>
                <td className="px-3 py-1.5">{u.hasHr ? <Check className="size-4 text-emerald-600" aria-label="ja" /> : <span className="text-slate-300">–</span>}</td>
                <td className="px-3 py-1.5 text-xs">
                  {u.hasSecondPassword ? (
                    <span className="text-emerald-700">hinterlegt</span>
                  ) : u.hasHr ? (
                    <span className="font-medium text-amber-700">fehlt</span>
                  ) : (
                    <span className="text-slate-400">nicht nötig</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4">
        {data.canStaff ? (
          <Link href="/stammdaten?tab=rechte" className="inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700">
            <ShieldCheck className="size-4" aria-hidden /> Zur Rechte-Matrix
          </Link>
        ) : (
          <p className="text-sm text-slate-500">Rechte vergeben Personen mit „Rechte & Personal verwalten“ (Stammdaten → Rechte & Rollen).</p>
        )}
        <p className="mt-2 text-xs text-slate-500">Zweitpasswörter lassen sich in dieser Version nicht in der App setzen (siehe Systemgrenzen).</p>
      </div>
    </div>
  );
}

type SlotDraft = { group: ProfessionGroup; qualificationId: string; shiftStart: string; shiftEnd: string; count: number };

function StepTemplates({ data, busy, post }: { data: WizardData; busy: boolean; post: Post }) {
  const rooms = data.locations.flatMap((l) => l.rooms.map((r) => ({ ...r, location: l.name })));
  const [roomId, setRoomId] = useState(rooms[0]?.id ?? "");
  const [name, setName] = useState("Standard-OP-Tag");
  const [weekday, setWeekday] = useState(1);
  const [opStart, setOpStart] = useState("07:30");
  const [opEnd, setOpEnd] = useState("15:30");
  const [slots, setSlots] = useState<SlotDraft[]>([
    { group: "PFLEGE", qualificationId: "", shiftStart: "07:00", shiftEnd: "15:45", count: 1 },
    { group: "ARZT", qualificationId: "", shiftStart: "07:15", shiftEnd: "15:45", count: 1 },
  ]);
  const upd = (i: number, p: Partial<SlotDraft>) => setSlots(slots.map((s, j) => (j === i ? { ...s, ...p } : s)));
  return (
    <div>
      <StepHead n={5} title="Vorlagen" text="Wiederkehrende Saal-Tage (OP-Zeit + Bedarfs-Slots). Im Dienstplan per „Vorlage anwenden“ auf eine Woche übertragbar." />
      <ul className="mb-5 grid gap-2 sm:grid-cols-2">
        {data.templates.length === 0 ? <li className="text-sm text-slate-400">noch keine Vorlagen</li> : null}
        {data.templates.map((t) => (
          <li key={t.id} className="rounded-md border border-slate-200 px-3 py-2 text-sm">
            <div className="font-medium text-slate-800">
              {t.name} · {t.room} · {WEEKDAYS[t.weekday]}
            </div>
            <div className="text-xs text-slate-500">
              OP {t.op} · {t.demands.join(" · ")}
            </div>
          </li>
        ))}
      </ul>
      {rooms.length === 0 ? (
        <p className="text-sm text-slate-500">Bitte zuerst einen Saal anlegen (Schritt 2).</p>
      ) : (
        <form
          className="space-y-3 rounded-md bg-slate-50 p-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const room = rooms.find((r) => r.id === roomId)?.name;
            await post(
              "/api/setup/templates",
              { name, roomId, weekday, opStart, opEnd, demands: slots.map((s) => ({ ...s, qualificationId: s.qualificationId || null })) },
              () => `Vorlage „${name}“ für ${room} (${WEEKDAYS[weekday]}) angelegt.`,
            );
          }}
        >
          <div className="grid gap-3 sm:grid-cols-5">
            <Field label="Name">
              <input required value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
            </Field>
            <Field label="Saal">
              <select value={roomId} onChange={(e) => setRoomId(e.target.value)} className={inputCls}>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} · {r.location}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Wochentag">
              <select value={weekday} onChange={(e) => setWeekday(Number(e.target.value))} className={inputCls}>
                {WEEKDAYS.slice(1).map((w, i) => (
                  <option key={w} value={i + 1}>
                    {w}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="OP-Beginn">
              <input type="time" required value={opStart} onChange={(e) => setOpStart(e.target.value)} className={inputCls} />
            </Field>
            <Field label="OP-Ende">
              <input type="time" required value={opEnd} onChange={(e) => setOpEnd(e.target.value)} className={inputCls} />
            </Field>
          </div>
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-600">Bedarfs-Slots (Dienstzeit getrennt von der OP-Zeit)</div>
            {slots.map((s, i) => (
              <div key={i} className="grid items-end gap-2 sm:grid-cols-[1.2fr_1.6fr_1fr_1fr_0.6fr_auto]" data-testid="template-slot">
                <Field label="Berufsgruppe">
                  <select value={s.group} onChange={(e) => upd(i, { group: e.target.value as ProfessionGroup, qualificationId: "" })} className={inputCls}>
                    <option value="PFLEGE">Pflege</option>
                    <option value="ARZT">Ärztlicher Dienst</option>
                  </select>
                </Field>
                <Field label="Qualifikation">
                  <select value={s.qualificationId} onChange={(e) => upd(i, { qualificationId: e.target.value })} className={inputCls}>
                    <option value="">– beliebig –</option>
                    {data.quals
                      .filter((q) => !q.professionGroup || q.professionGroup === s.group)
                      .map((q) => (
                        <option key={q.id} value={q.id}>
                          {q.name}
                        </option>
                      ))}
                  </select>
                </Field>
                <Field label="Dienstbeginn">
                  <input type="time" required value={s.shiftStart} onChange={(e) => upd(i, { shiftStart: e.target.value })} className={inputCls} />
                </Field>
                <Field label="Dienstende">
                  <input type="time" required value={s.shiftEnd} onChange={(e) => upd(i, { shiftEnd: e.target.value })} className={inputCls} />
                </Field>
                <Field label="Anzahl">
                  <input type="number" min={1} max={5} value={s.count} onChange={(e) => upd(i, { count: Number(e.target.value) })} className={inputCls} />
                </Field>
                <button type="button" aria-label={`Slot ${i + 1} entfernen`} disabled={slots.length === 1} onClick={() => setSlots(slots.filter((_, j) => j !== i))} className="mb-0.5 rounded-md p-2 text-slate-500 hover:bg-slate-200 disabled:opacity-30">
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </div>
            ))}
            <button
              type="button"
              disabled={slots.length >= 12}
              onClick={() => setSlots([...slots, { group: "PFLEGE", qualificationId: "", shiftStart: "07:00", shiftEnd: "15:00", count: 1 }])}
              className="text-sm text-brand-700 hover:underline"
            >
              + Slot hinzufügen
            </button>
          </div>
          <Submit busy={busy}>Neue Standard-Vorlage anlegen</Submit>
        </form>
      )}
    </div>
  );
}
