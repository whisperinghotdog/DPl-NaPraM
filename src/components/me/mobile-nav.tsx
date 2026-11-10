"use client";

import { ArrowLeftRight, Bell, CalendarDays, FileText } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/me", label: "Plan", icon: CalendarDays },
  { href: "/me/antraege", label: "Anträge", icon: FileText },
  { href: "/me/tausch", label: "Tausch", icon: ArrowLeftRight },
  { href: "/me/meldungen", label: "Meldungen", icon: Bell },
];

/** Untere Tab-Leiste der Mitarbeiter-App; registriert außerdem den Service Worker (PWA). */
export function MobileNav() {
  const pathname = usePathname();
  useEffect(() => {
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js");
  }, []);
  return (
    <nav aria-label="Hauptnavigation" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-border bg-card pb-[env(safe-area-inset-bottom)]">
      {ITEMS.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined} className={cn("flex flex-col items-center gap-0.5 py-2 text-[11px]", pathname === href ? "font-semibold text-primary" : "text-muted-foreground")}>
          <Icon className="size-5" aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}
