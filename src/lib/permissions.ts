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
  REPORT_VIEW: "Live & Auswertung",
  SETUP_MANAGE: "Einrichtung & Import",
  AUDIT_VIEW: "Protokoll einsehen",
} as const;

export type Permission = keyof typeof PERMISSIONS;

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
    "AUDIT_VIEW",
  ],
  DISPONENT: [
    "PLAN_VIEW",
    "PLAN_EDIT",
    "REQUEST_CREATE",
    "REQUEST_DECIDE",
    "TIME_CLOCK_SELF",
    "TIME_VIEW_ALL",
    "REPORT_VIEW",
    "SETUP_MANAGE",
  ],
  PFLEGEKRAFT: ["PLAN_VIEW", "REQUEST_CREATE", "TIME_CLOCK_SELF"],
  ARZT: ["PLAN_VIEW", "REQUEST_CREATE", "TIME_CLOCK_SELF"],
  VERWALTUNG: [
    "PLAN_VIEW",
    "TIME_CORRECTION_REVIEW",
    "TIME_VIEW_ALL",
    "HR_SENSITIVE_VIEW",
    "REPORT_VIEW",
    "SETUP_MANAGE",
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
