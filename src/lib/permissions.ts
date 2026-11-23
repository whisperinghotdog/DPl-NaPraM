/**
 * Katalog granularer Rechte. User.permissions speichert ein JSON-Array dieser Schlüssel.
 * Keine Alias-Imports (wird auch vom Seed genutzt).
 */

export const PERMISSIONS = {
  PLAN_VIEW: "Dienstplan ansehen",
  PLAN_EDIT: "Entwurf bearbeiten",
  PLAN_PUBLISH: "Version veröffentlichen",
  REQUEST_CREATE: "Eigene Anträge stellen",
  REQUEST_DECIDE: "Anträge entscheiden",
  TIME_CLOCK_SELF: "Selbst stempeln",
  TIME_CORRECTION_REVIEW: "Zeitkorrekturen prüfen",
  TIME_VIEW_ALL: "Zeiten aller einsehen",
  HR_SENSITIVE_VIEW: "Sensible HR-Daten (mit Zweitpasswort)",
  DIRECTIVE_MANAGE: "Dienstanweisungen verwalten",
  REPORT_VIEW: "Auswertungen (Stunden & Herkunft)",
  LIVE_VIEW: "Live-Übersicht Standorte",
  SETUP_MANAGE: "Einrichtung & Import",
  STAFF_MANAGE: "Rechte & Personal verwalten",
  AUDIT_VIEW: "Protokoll einsehen",
} as const;

export type Permission = keyof typeof PERMISSIONS;

/** Bezeichnungen aus der Sprint-6-Vorgabe → bestehende Schlüssel (Schlüssel bleiben stabil, keine Datenmigration nötig) */
export const PERMISSION_SPEC_NAMES: Partial<Record<Permission, string>> = {
  TIME_CORRECTION_REVIEW: "TIME_REVIEW",
  HR_SENSITIVE_VIEW: "HR_SENSITIVE_READ",
  DIRECTIVE_MANAGE: "DIRECTIVE_CREATE",
  REPORT_VIEW: "REPORTS_VIEW",
};

/** Gruppierung für die Berechtigungs-Matrix */
export const PERMISSION_GROUPS: { label: string; items: Permission[] }[] = [
  { label: "Dienstplan", items: ["PLAN_VIEW", "PLAN_EDIT", "PLAN_PUBLISH"] },
  { label: "Anträge & Anweisungen", items: ["REQUEST_CREATE", "REQUEST_DECIDE", "DIRECTIVE_MANAGE"] },
  { label: "Zeiterfassung", items: ["TIME_CLOCK_SELF", "TIME_CORRECTION_REVIEW", "TIME_VIEW_ALL"] },
  { label: "Live & Auswertung", items: ["LIVE_VIEW", "REPORT_VIEW"] },
  { label: "Verwaltung", items: ["STAFF_MANAGE", "HR_SENSITIVE_VIEW", "SETUP_MANAGE", "AUDIT_VIEW"] },
];

/** Verwaltungsrecht, das nie dem letzten Inhaber entzogen werden darf */
export const ADMIN_PERMISSION: Permission = "STAFF_MANAGE";

export const ROLE_LABELS = {
  PFLEGELEITUNG: "Pflegeleitung",
  DISPONENT: "Disponent",
  PFLEGEKRAFT: "Pflegekraft",
  ARZT: "Arzt / Ärztin",
  VERWALTUNG: "Verwaltung",
} as const;

export type RoleKey = keyof typeof ROLE_LABELS;

export const PROFESSION_LABELS = {
  PFLEGE: "Pflege",
  ARZT: "Ärztlicher Dienst",
  VERWALTUNG: "Verwaltung",
} as const;

/** Standard-Rechte je Rolle (Vorlage – pro Person in der DB anpassbar) */
export const ROLE_DEFAULT_PERMISSIONS: Record<RoleKey, Permission[]> = {
  PFLEGELEITUNG: [
    "PLAN_VIEW",
    "PLAN_EDIT",
    "PLAN_PUBLISH",
    "REQUEST_CREATE",
    "REQUEST_DECIDE",
    "TIME_CLOCK_SELF",
    "TIME_CORRECTION_REVIEW",
    "TIME_VIEW_ALL",
    "HR_SENSITIVE_VIEW",
    "DIRECTIVE_MANAGE",
    "REPORT_VIEW",
    "LIVE_VIEW",
    "SETUP_MANAGE",
    "STAFF_MANAGE",
    "AUDIT_VIEW",
  ],
  DISPONENT: [
    "PLAN_VIEW",
    "PLAN_EDIT",
    "REQUEST_CREATE",
    "REQUEST_DECIDE",
    "TIME_CLOCK_SELF",
    "TIME_VIEW_ALL",
    "LIVE_VIEW",
    "SETUP_MANAGE",
  ],
  // Mitarbeitende sehen nur veröffentlichte Pläne in „Mein Bereich“ – keinen Entwurf, keine Planungsansicht
  PFLEGEKRAFT: ["REQUEST_CREATE", "TIME_CLOCK_SELF"],
  ARZT: ["REQUEST_CREATE", "TIME_CLOCK_SELF"],
  // Verwaltung: Plan nur lesen (kein Bearbeitungsmodus), Zeitprüfung, Auswertung, Personal/Rechte
  VERWALTUNG: [
    "PLAN_VIEW",
    "TIME_CORRECTION_REVIEW",
    "TIME_VIEW_ALL",
    "HR_SENSITIVE_VIEW",
    "REPORT_VIEW",
    "SETUP_MANAGE",
    "STAFF_MANAGE",
    "AUDIT_VIEW",
  ],
};

export function parsePermissions(value: unknown): Permission[] {
  if (!Array.isArray(value)) return [];
  return value.filter((p): p is Permission => typeof p === "string" && p in PERMISSIONS);
}

export function hasPermission(perms: readonly string[], p: Permission): boolean {
  return perms.includes(p);
}

export function hasAny(perms: readonly string[], list: readonly Permission[]): boolean {
  return list.some((p) => perms.includes(p));
}

/** Kanonische Reihenfolge (für gespeicherte Arrays und Audit-Diffs) */
export function sortPermissions(list: Iterable<string>): Permission[] {
  const set = new Set(list);
  return (Object.keys(PERMISSIONS) as Permission[]).filter((p) => set.has(p));
}
