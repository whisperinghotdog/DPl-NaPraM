export type NavBadge = "openRequests" | "unreadDirectives";

export const NAV_ITEMS = [
  { href: "/", label: "Übersicht", icon: "LayoutDashboard" },
  { href: "/dienstplan", label: "Dienstplan", icon: "CalendarDays" },
  { href: "/mein-bereich", label: "Mein Bereich (Mobile)", icon: "Smartphone", badge: "unreadDirectives" },
  { href: "/disposition", label: "Anträge & Anweisungen", icon: "Inbox", badge: "openRequests", onlyDisposition: true },
  { href: "/zeiterfassung", label: "Zeiterfassung", icon: "Clock" },
  { href: "/live", label: "Live & Auswertung", icon: "Activity" },
  { href: "/stammdaten", label: "Stammdaten (Säle & Personal)", icon: "Users" },
  { href: "/einrichtung", label: "Einrichtung & Import", icon: "Settings2" },
  { href: "/systemgrenzen", label: "Systemgrenzen & Offenes", icon: "ShieldAlert" },
] as const satisfies readonly { href: string; label: string; icon: string; badge?: NavBadge; onlyDisposition?: boolean }[];

export type NavIcon = (typeof NAV_ITEMS)[number]["icon"];
