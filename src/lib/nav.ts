export type NavBadge = "openRequests" | "unreadDirectives";

export type NavSection = "planung" | "arbeitstag" | "auswertung" | "verwaltung";

/** Abschnitte der Navigation in Anzeige-Reihenfolge – leere Abschnitte (fehlende Rechte) werden ausgeblendet */
export const NAV_SECTIONS: { key: NavSection; label: string }[] = [
  { key: "planung", label: "Planung" },
  { key: "arbeitstag", label: "Mein Arbeitstag" },
  { key: "auswertung", label: "Standorte & Auswertung" },
  { key: "verwaltung", label: "Verwaltung" },
];

export const NAV_ITEMS = [
  { href: "/", label: "Übersicht", hint: "Was ist heute zu tun?", icon: "LayoutDashboard", section: "planung" },
  { href: "/dienstplan", label: "Dienstplan", hint: "Lücken besetzen, prüfen, veröffentlichen", icon: "CalendarDays", section: "planung" },
  { href: "/disposition", label: "Anträge & Anweisungen", hint: "Wünsche entscheiden, Anweisungen verteilen", icon: "Inbox", section: "planung", badge: "openRequests" },
  { href: "/mein-bereich", label: "Mein Bereich", hint: "Eigene Dienste, Anträge, Anweisungen", icon: "Smartphone", section: "arbeitstag", badge: "unreadDirectives" },
  { href: "/zeiterfassung", label: "Zeiterfassung", hint: "Stempeln und Korrekturen", icon: "Clock", section: "arbeitstag" },
  { href: "/standorte", label: "Standortkarte", hint: "Alle Standorte als 3D-Karte", icon: "MapPinned", section: "auswertung" },
  { href: "/live-auswertung", label: "Live & Auswertung", hint: "Heute vor Ort, Stunden mit Herkunft", icon: "Activity", section: "auswertung" },
  { href: "/stammdaten", label: "Stammdaten", hint: "Säle, Personal, Rechte, HR-Tresor", icon: "Users", section: "verwaltung" },
  { href: "/einrichtung", label: "Einrichtung & Import", hint: "Ersteinrichtung, Excel-Import", icon: "Settings2", section: "verwaltung" },
  { href: "/systemgrenzen", label: "Systemgrenzen", hint: "Was (noch) nicht enthalten oder ungeklärt ist", icon: "ShieldAlert", section: "verwaltung" },
] as const satisfies readonly { href: string; label: string; hint: string; icon: string; section: NavSection; badge?: NavBadge }[];
// Sichtbarkeit je Eintrag: siehe ROUTE_RULES in access.ts (eine gemeinsame Quelle mit Seiten-Guards und Proxy)

export type NavIcon = (typeof NAV_ITEMS)[number]["icon"];
