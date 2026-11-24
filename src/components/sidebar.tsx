"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Activity, BookOpen, CalendarDays, Clock, Inbox, LayoutDashboard, MapPinned, Settings2, ShieldAlert, Smartphone, Users, type LucideIcon } from "lucide-react";
import { canAccess } from "@/lib/access";
import { NAV_ITEMS, NAV_SECTIONS, type NavBadge, type NavIcon } from "@/lib/nav";
import { OPEN_HELP_EVENT } from "./help-panel";

const ICONS: Record<NavIcon, LucideIcon> = {
  LayoutDashboard,
  CalendarDays,
  Smartphone,
  Inbox,
  Clock,
  Activity,
  Settings2,
  ShieldAlert,
  Users,
  MapPinned,
};

export const BADGES_EVENT = "napram:badges";

type Badges = { openRequests: number; unreadDirectives: number; permissions?: string[] };

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

/** Zähler für die Navigation – bei jedem Seitenwechsel neu geladen */
function useBadges(pathname: string): Badges | null {
  const [badges, setBadges] = useState<Badges | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/nav-badges", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((b: Badges | null) => alive && b && setBadges(b))
        .catch(() => undefined);
    void load();
    // Seiten melden Änderungen (Antrag entschieden, Anweisung quittiert …) über dieses Ereignis
    window.addEventListener(BADGES_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(BADGES_EVENT, load);
    };
  }, [pathname]);
  return badges;
}

/** Rechte: zuerst vom Server gerendert, danach bei jedem Seitenwechsel aktualisiert (Rechteänderungen greifen sofort) */
function visibleItems(initial: string[], badges: Badges | null) {
  const perms = badges?.permissions ?? initial;
  return NAV_ITEMS.filter((i) => canAccess(perms, i.href));
}

function BadgeDot({ n, tone }: { n: number; tone: NavBadge }) {
  if (!n) return null;
  return (
    <span
      className={`ml-auto min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold ${tone === "unreadDirectives" ? "bg-red-600 text-white" : "bg-amber-500 text-white"}`}
      aria-label={tone === "unreadDirectives" ? `${n} ungelesene Dienstanweisungen` : `${n} offene Anträge`}
    >
      {n}
    </span>
  );
}

export function Sidebar({ permissions }: { permissions: string[] }) {
  const pathname = usePathname();
  const badges = useBadges(pathname);
  return (
    <aside className="hidden w-68 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
      <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-5">
        <div className="flex size-8 items-center justify-center rounded-md bg-brand-600 text-sm font-semibold text-white">N</div>
        <div className="leading-tight">
          <div className="text-sm font-semibold text-slate-900">NaPraM</div>
          <div className="text-xs text-slate-500">Dienstplan & Zeiterfassung</div>
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto p-3" aria-label="Hauptnavigation">
        {NAV_SECTIONS.map((section) => {
          const items = visibleItems(permissions, badges).filter((i) => i.section === section.key);
          if (!items.length) return null;
          return (
            <div key={section.key} className="mb-4 last:mb-0">
              <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{section.label}</div>
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = ICONS[item.icon];
                  const active = isActive(pathname, item.href);
                  const badgeKey = "badge" in item ? item.badge : undefined;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={item.hint}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors ${
                        active ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                    >
                      <Icon className={`size-4 shrink-0 ${active ? "text-brand-600" : "text-slate-400"}`} aria-hidden />
                      <span className="truncate">{item.label}</span>
                      {badgeKey && badges ? <BadgeDot n={badges[badgeKey]} tone={badgeKey} /> : null}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>
      <div className="border-t border-slate-200 p-3">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent(OPEN_HELP_EVENT))}
          className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-900"
        >
          <BookOpen className="size-4 text-slate-400" aria-hidden />
          Hilfe & Begriffe
          <kbd className="ml-auto rounded border border-slate-200 bg-slate-50 px-1.5 text-[11px] text-slate-500">?</kbd>
        </button>
      </div>
    </aside>
  );
}

/** Kompakte Navigation für schmale Bildschirme */
export function MobileNav({ permissions }: { permissions: string[] }) {
  const pathname = usePathname();
  const badges = useBadges(pathname);
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 md:hidden" aria-label="Hauptnavigation mobil">
      {visibleItems(permissions, badges).map((item) => {
        const active = isActive(pathname, item.href);
        const badgeKey = "badge" in item ? item.badge : undefined;
        const n = badgeKey && badges ? badges[badgeKey] : 0;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`flex shrink-0 items-center gap-1.5 rounded-md px-3 py-2 text-sm ${active ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600"}`}
          >
            {item.label}
            {n ? <span className={`rounded-full px-1.5 text-[11px] font-bold text-white ${badgeKey === "unreadDirectives" ? "bg-red-600" : "bg-amber-500"}`}>{n}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
