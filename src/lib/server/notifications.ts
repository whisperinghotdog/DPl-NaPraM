import type { Ctx } from "./context";

export type NotificationType = "PLAN_VEROEFFENTLICHT" | "SCHICHT_GEAENDERT" | "ANTRAG_BEARBEITET" | "TAUSCH_ANFRAGE" | "ANTRAG_NEU";

export interface NotificationView {
  id: string;
  type: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

/** Legt In-App-Benachrichtigungen für die Benutzerkonten der genannten Mitarbeiter an. */
export async function notifyEmployees(ctx: Ctx, employeeIds: readonly string[], type: NotificationType, title: string, body: string): Promise<number> {
  const ids = [...new Set(employeeIds)];
  if (ids.length === 0) return 0;
  const users = await ctx.db.user.findMany({ where: { employeeId: { in: ids } }, select: { id: true } });
  if (users.length === 0) return 0;
  await ctx.db.notification.createMany({
    data: users.map((u) => ({ organizationId: ctx.organizationId, userId: u.id, type, title, body })),
  });
  return users.length;
}

/** Benachrichtigt alle Planer und Admins des Mandanten (z. B. über neue Anträge). */
export async function notifyPlanners(ctx: Ctx, type: NotificationType, title: string, body: string): Promise<number> {
  const users = await ctx.db.user.findMany({ where: { role: { in: ["ADMIN", "PLANER"] } }, select: { id: true } });
  if (users.length === 0) return 0;
  await ctx.db.notification.createMany({
    data: users.map((u) => ({ organizationId: ctx.organizationId, userId: u.id, type, title, body })),
  });
  return users.length;
}

export async function listNotifications(ctx: Ctx, limit = 30): Promise<{ items: NotificationView[]; unread: number }> {
  const [rows, unread] = await Promise.all([
    ctx.db.notification.findMany({ where: { userId: ctx.userId }, orderBy: { createdAt: "desc" }, take: limit }),
    ctx.db.notification.count({ where: { userId: ctx.userId, readAt: null } }),
  ]);
  return {
    unread,
    items: rows.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      read: n.readAt !== null,
      createdAt: n.createdAt.toISOString(),
    })),
  };
}

export async function markNotificationsRead(ctx: Ctx, ids?: readonly string[]): Promise<number> {
  const result = await ctx.db.notification.updateMany({
    where: { userId: ctx.userId, readAt: null, ...(ids ? { id: { in: [...ids] } } : {}) },
    data: { readAt: new Date() },
  });
  return result.count;
}
