import "server-only";
import type { Prisma } from "@prisma/client";
import { demoSwitchEnabled } from "./auth";
import { db } from "./db";
import { PRODUCTIVE_MARKER } from "./system-marker";

type AuditReader = Pick<Prisma.TransactionClient, "auditLog">;

/**
 * Demo-Modus aktiv? Nur wenn DEMO_MODE ≠ 0 UND die Datenbank nicht per Leer-Start (Echtbetrieb) angelegt wurde.
 * Innerhalb einer Transaktion den Transaktions-Client übergeben (SQLite: sonst Wartezeit auf die Verbindung).
 */
export async function demoModeActive(c: AuditReader = db): Promise<boolean> {
  if (!demoSwitchEnabled()) return false;
  const marker = await c.auditLog.findFirst({ where: { action: PRODUCTIVE_MARKER.action, entityId: PRODUCTIVE_MARKER.entityId }, select: { id: true } });
  return !marker;
}
