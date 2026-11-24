import type { Permission } from "./permissions";

/**
 * Zentrale Zugriffsregeln je Bereich (eine Quelle für Navigation, Seiten-Guards und Proxy).
 * anyOf = null → jede angemeldete Person. Sonst genügt eines der Rechte.
 * Rein (ohne Server-Importe), damit auch Client-Komponenten und der Proxy sie nutzen können.
 */
export type RouteRule = { prefix: string; anyOf: readonly Permission[] | null; area: string };

export const ROUTE_RULES: readonly RouteRule[] = [
  { prefix: "/dienstplan", anyOf: ["PLAN_VIEW"], area: "Dienstplan" },
  { prefix: "/disposition", anyOf: ["REQUEST_DECIDE", "DIRECTIVE_MANAGE"], area: "Anträge & Anweisungen" },
  { prefix: "/zeiterfassung", anyOf: ["TIME_CLOCK_SELF", "TIME_CORRECTION_REVIEW", "TIME_VIEW_ALL"], area: "Zeiterfassung" },
  { prefix: "/live-auswertung", anyOf: ["LIVE_VIEW", "REPORT_VIEW"], area: "Live & Auswertung" },
  { prefix: "/stammdaten", anyOf: ["PLAN_VIEW", "STAFF_MANAGE", "SETUP_MANAGE", "HR_SENSITIVE_VIEW"], area: "Stammdaten" },
  { prefix: "/einrichtung", anyOf: ["SETUP_MANAGE"], area: "Einrichtung & Import" },
  { prefix: "/mein-bereich", anyOf: null, area: "Mein Bereich" },
  { prefix: "/standorte", anyOf: null, area: "Standortkarte" },
  { prefix: "/systemgrenzen", anyOf: null, area: "Systemgrenzen" },
];

/** Übersicht „/“ – ohne Planungsrecht wird nach „Mein Bereich“ umgeleitet (kein 403) */
export const OVERVIEW_RULE: RouteRule = { prefix: "/", anyOf: ["PLAN_VIEW"], area: "Übersicht" };

export function ruleFor(pathname: string): RouteRule | null {
  if (pathname === "/") return OVERVIEW_RULE;
  return ROUTE_RULES.find((r) => pathname === r.prefix || pathname.startsWith(`${r.prefix}/`)) ?? null;
}

export function canAccess(perms: readonly string[], pathname: string): boolean {
  const rule = ruleFor(pathname);
  if (!rule || !rule.anyOf) return true;
  return rule.anyOf.some((p) => perms.includes(p));
}
