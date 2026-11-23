export type NavBadge = "openRequests" | "unreadDirectives";

export const NAV_ITEMS = [
  { href: "/", label: "Übersicht", icon: "LayoutDashboard" },
  { href: "/dienstplan", label: "Dienstplan", icon: "CalendarDays" },
  { href: "/mein-bereich", label: "Mein Bereich (Mobile)", icon: "Smartphone", badge: "unreadDirectives" },
  { href: "/disposition", label: "Anträge & Anweisungen", icon: "Inbox", badge: "openRequests" },
  { href: "/zeiterfassung", label: "Zeiterfassung", icon: "Clock" },
  { href: "/live-auswertung", label: "Live & Auswertung", icon: "Activity" },
  { href: "/stammdaten", label: "Stammdaten (Säle & Personal)", icon: "Users" },
  { href: "/einrichtung", label: "Einrichtung & Import", icon: "Settings2" },
  { href: "/systemgrenzen", label: "Systemgrenzen & Offenes", icon: "ShieldAlert" },
] as const satisfies readonly { href: string; label: string; icon: string; badge?: NavBadge }[];
// Sichtbarkeit je Eintrag: siehe ROUTE_RULES in access.ts (eine gemeinsame Quelle mit Seiten-Guards und Proxy)

export type NavIcon = (typeof NAV_ITEMS)[number]["icon"];
