"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Activity, CalendarDays, Clock, Inbox, LayoutDashboard, Settings2, ShieldAlert, Smartphone, Users, type LucideIcon } from "lucide-react";
import { canAccess } from "@/lib/access";
import { NAV_ITEMS, type NavBadge, type NavIcon } from "@/lib/nav";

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
    <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
      <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-5">
        <div className="flex size-8 items-center justify-center rounded-md bg-brand-600 text-sm font-semibold text-white">N</div>
        <div className="leading-tight">
          <div className="text-sm font-semibold text-slate-900">NaPraM</div>
          <div className="text-xs text-slate-500">Dienstplan & Zeiterfassung</div>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 p-3" aria-label="Hauptnavigation">
        {visibleItems(permissions, badges).map((item) => {
          const Icon = ICONS[item.icon];
          const active = isActive(pathname, item.href);
          const badgeKey = "badge" in item ? item.badge : undefined;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors ${
                active ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <Icon className={`size-4 shrink-0 ${active ? "text-brand-600" : "text-slate-400"}`} aria-hidden />
              {item.label}
              {badgeKey && badges ? <BadgeDot n={badges[badgeKey]} tone={badgeKey} /> : null}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-slate-200 p-4 text-xs text-slate-400">Sprint 6 · lokaler MVP</div>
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
            {n ? <span className="rounded-full bg-red-600 px-1.5 text-[11px] font-bold text-white">{n}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
