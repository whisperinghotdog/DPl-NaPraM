"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, CalendarDays, Clock, LayoutDashboard, Settings2, ShieldAlert, Smartphone, Users, type LucideIcon } from "lucide-react";
import { NAV_ITEMS, type NavIcon } from "@/lib/nav";

const ICONS: Record<NavIcon, LucideIcon> = {
  LayoutDashboard,
  CalendarDays,
  Smartphone,
  Clock,
  Activity,
  Settings2,
  ShieldAlert,
  Users,
};

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function Sidebar() {
  const pathname = usePathname();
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
        {NAV_ITEMS.map((item) => {
          const Icon = ICONS[item.icon];
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors ${
                active ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <Icon className={`size-4 ${active ? "text-brand-600" : "text-slate-400"}`} aria-hidden />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-slate-200 p-4 text-xs text-slate-400">Sprint 1 · lokaler MVP</div>
    </aside>
  );
}

/** Kompakte Navigation für schmale Bildschirme */
export function MobileNav() {
  const pathname = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 md:hidden" aria-label="Hauptnavigation mobil">
      {NAV_ITEMS.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`shrink-0 rounded-md px-3 py-1.5 text-sm ${active ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600"}`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
