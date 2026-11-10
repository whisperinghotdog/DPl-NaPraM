"use client";

import { Bell } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { NotificationView } from "@/lib/server/notifications";
import { cn } from "@/lib/utils";

interface Feed {
  items: NotificationView[];
  unread: number;
}

export interface NotificationBellProps {
  /** Polling-Intervall in Millisekunden */
  intervalMs?: number;
  /** immer aufgeklappt (mobile Meldungs-Seite) */
  inline?: boolean;
}

async function showSystemNotification(item: NotificationView): Promise<void> {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const registration = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
  if (registration) await registration.showNotification(item.title, { body: item.body, tag: item.id });
  else new Notification(item.title, { body: item.body, tag: item.id });
}

/**
 * In-App-Benachrichtigungen mit Polling; neue Meldungen werden zusätzlich als
 * System-Benachrichtigung angezeigt, sobald der Benutzer sie erlaubt hat.
 */
export function NotificationBell({ intervalMs = 20_000, inline = false }: NotificationBellProps) {
  const [feed, setFeed] = useState<Feed>({ items: [], unread: 0 });
  const [open, setOpen] = useState(inline);
  const [permission, setPermission] = useState<string>("default");
  const seen = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/notifications", { cache: "no-store" });
    if (!response.ok) return;
    const data = (await response.json()) as Feed;
    if (seen.current !== null) {
      for (const item of data.items) if (!item.read && !seen.current.has(item.id)) void showSystemNotification(item);
    }
    seen.current = new Set(data.items.map((i) => i.id));
    setFeed(data);
  }, []);

  useEffect(() => {
    const initial = setTimeout(() => {
      if (typeof Notification !== "undefined") setPermission(Notification.permission);
      void load();
    }, 0);
    const timer = setInterval(() => void load(), intervalMs);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [load, intervalMs]);

  const markAllRead = async () => {
    await fetch("/api/notifications", { method: "POST" });
    await load();
  };
  const enablePush = async () => setPermission(await Notification.requestPermission());

  const list = (
    <div className={cn("flex flex-col gap-2", !inline && "absolute right-0 z-40 mt-2 w-80 rounded-lg border border-border bg-card p-3 shadow-lg")}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Benachrichtigungen</h2>
        <Button variant="ghost" size="sm" onClick={markAllRead} disabled={feed.unread === 0}>
          Alle gelesen
        </Button>
      </div>
      {permission === "default" && (
        <Button variant="outline" size="sm" onClick={enablePush}>
          Push-Hinweise auf diesem Gerät aktivieren
        </Button>
      )}
      {feed.items.length === 0 && <p className="text-xs text-muted-foreground">Keine Benachrichtigungen.</p>}
      <ul className="flex max-h-96 flex-col gap-1.5 overflow-y-auto">
        {feed.items.map((item) => (
          <li key={item.id} className={cn("rounded-md border border-border p-2 text-xs", !item.read && "border-primary/40 bg-accent/40")}>
            <p className="font-semibold">{item.title}</p>
            <p>{item.body}</p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">{new Date(item.createdAt).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })}</p>
          </li>
        ))}
      </ul>
    </div>
  );

  if (inline) return list;
  return (
    <div className="relative">
      <Button variant="ghost" size="icon" aria-label={`Benachrichtigungen (${feed.unread} ungelesen)`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Bell />
        {feed.unread > 0 && <span className="absolute -top-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-white">{feed.unread}</span>}
      </Button>
      {open && list}
    </div>
  );
}
