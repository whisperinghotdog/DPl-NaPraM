import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma, ProfessionGroup, UserRole } from "@prisma/client";
import { ApiError, HHMM } from "./api";
import { demoModeActive } from "./system-mode";
import { hashPassword } from "./password";
import { hasPermission, PROFESSION_LABELS, ROLE_DEFAULT_PERMISSIONS, ROLE_LABELS, type RoleKey } from "./permissions";

/**
 * Gemeinsame Anlage-Logik für Ersteinrichtung (Wizard) und Excel-Import.
 * Nur Neuanlagen – vorhandene Datensätze werden nie verändert. Jede Anlage schreibt einen AuditLog-Eintrag.
 */

type Tx = Prisma.TransactionClient;
export type Actor = { id: string; permissions: string[] };

export const CODE_RE = /^[A-Z0-9_-]{2,20}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const normCode = (v: unknown) => String(v ?? "").trim().toUpperCase().replace(/\s+/g, "_");
export const normEmail = (v: unknown) => String(v ?? "").trim().toLowerCase();

/** Rollen, deren Vorlage Verwaltungs- oder HR-Rechte enthält, darf nur anlegen, wer selbst „Rechte & Personal verwalten“ hat */
export function roleNeedsStaffManage(role: RoleKey): boolean {
  const d = ROLE_DEFAULT_PERMISSIONS[role];
  return d.includes("STAFF_MANAGE") || d.includes("HR_SENSITIVE_VIEW");
}

export const DEFAULT_GROUP: Record<RoleKey, ProfessionGroup> = {
  PFLEGELEITUNG: "PFLEGE",
  DISPONENT: "PFLEGE",
  PFLEGEKRAFT: "PFLEGE",
  ARZT: "ARZT",
  VERWALTUNG: "VERWALTUNG",
};

/** Rolle aus Schlüssel oder Klartext („Pflegekraft“, „Arzt“ …) */
export function parseRole(v: unknown): RoleKey | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const up = s.toUpperCase();
  if (up in ROLE_LABELS) return up as RoleKey;
  const low = s.toLowerCase();
  if (low.startsWith("arzt") || low.startsWith("ärzt")) return "ARZT";
  const hit = (Object.entries(ROLE_LABELS) as [RoleKey, string][]).find(([, l]) => l.toLowerCase() === low);
  return hit?.[0] ?? null;
}

export function parseGroup(v: unknown): ProfessionGroup | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const up = s.toUpperCase();
  if (up === "PFLEGE" || up === "ARZT" || up === "VERWALTUNG") return up;
  const low = s.toLowerCase();
  if (low.startsWith("ärzt") || low.startsWith("arzt")) return "ARZT";
  const hit = (Object.entries(PROFESSION_LABELS) as [ProfessionGroup, string][]).find(([, l]) => l.toLowerCase() === low);
  return hit?.[0] ?? null;
}

/** Initialpasswort: im Demo-Modus das Demo-Passwort, sonst zufällig (wird einmalig angezeigt) */
export async function initialPassword(tx: Tx): Promise<string> {
  return (await demoModeActive(tx)) ? "demo1234" : randomBytes(9).toString("base64url");
}

// ─────────────────────────── Anlage ───────────────────────────

export async function createLocation(tx: Tx, actor: Actor, input: { code: string; name: string; address?: string | null }, source: string) {
  const code = normCode(input.code);
  const name = input.name.trim();
  if (!CODE_RE.test(code)) throw new ApiError(400, "Kürzel: 2–20 Zeichen, nur A–Z, 0–9, _ und -");
  if (name.length < 2 || name.length > 80) throw new ApiError(400, "Name: 2–80 Zeichen");
  if (await tx.location.findUnique({ where: { code }, select: { id: true } })) throw new ApiError(409, `Standort-Kürzel „${code}“ ist bereits vergeben`);
  const loc = await tx.location.create({ data: { code, name, address: input.address?.trim() || null } });
  await tx.auditLog.create({ data: { actorId: actor.id, action: "LOCATION_CREATED", entityType: "Location", entityId: loc.id, afterJson: { code, name, source } } });
  return loc;
}

export async function createRoom(tx: Tx, actor: Actor, input: { locationId: string; code: string; name: string; sortOrder?: number | null }, source: string) {
  const code = normCode(input.code);
  const name = input.name.trim();
  if (!CODE_RE.test(code)) throw new ApiError(400, "Saal-Kürzel: 2–20 Zeichen, nur A–Z, 0–9, _ und -");
  if (name.length < 2 || name.length > 80) throw new ApiError(400, "Saal-Name: 2–80 Zeichen");
  const loc = await tx.location.findFirst({ where: { id: input.locationId, isActive: true }, select: { id: true, name: true } });
  if (!loc) throw new ApiError(404, "Standort nicht gefunden");
  if (await tx.operatingRoom.findUnique({ where: { code }, select: { id: true } })) throw new ApiError(409, `Saal-Kürzel „${code}“ ist bereits vergeben`);
  const max = await tx.operatingRoom.aggregate({ _max: { sortOrder: true } });
  const room = await tx.operatingRoom.create({ data: { code, name, locationId: loc.id, sortOrder: input.sortOrder ?? (max._max.sortOrder ?? 0) + 1 } });
  await tx.auditLog.create({
    data: { actorId: actor.id, action: "ROOM_CREATED", entityType: "OperatingRoom", entityId: room.id, afterJson: { code, name, location: loc.name, source } },
  });
  return room;
}

export async function createPerson(
  tx: Tx,
  actor: Actor,
  input: { name: string; email: string; role: RoleKey; professionGroup?: ProfessionGroup | null; primaryLocationId?: string | null; qualificationIds: string[] },
  source: string,
) {
  const name = input.name.trim();
  const email = normEmail(input.email);
  if (name.length < 2 || name.length > 80) throw new ApiError(400, "Name: 2–80 Zeichen");
  if (!EMAIL_RE.test(email)) throw new ApiError(400, `E-Mail ungültig: „${input.email}“`);
  if (!(input.role in ROLE_LABELS)) throw new ApiError(400, "Rolle ungültig");
  if (roleNeedsStaffManage(input.role) && !hasPermission(actor.permissions, "STAFF_MANAGE")) {
    throw new ApiError(403, `Rolle „${ROLE_LABELS[input.role]}“ enthält Verwaltungs-/HR-Rechte – nur mit „Rechte & Personal verwalten“ anlegbar`);
  }
  if (await tx.user.findUnique({ where: { email }, select: { id: true } })) throw new ApiError(409, `E-Mail „${email}“ ist bereits vergeben`);
  const group = input.professionGroup ?? DEFAULT_GROUP[input.role];
  if (input.primaryLocationId && !(await tx.location.findUnique({ where: { id: input.primaryLocationId }, select: { id: true } }))) {
    throw new ApiError(404, "Stammstandort nicht gefunden");
  }
  const quals = input.qualificationIds.length ? await tx.qualification.findMany({ where: { id: { in: input.qualificationIds } }, select: { id: true, name: true, professionGroup: true } }) : [];
  if (quals.length !== new Set(input.qualificationIds).size) throw new ApiError(400, "Unbekannte Qualifikation");
  const wrong = quals.find((q) => q.professionGroup && q.professionGroup !== group);
  if (wrong) throw new ApiError(400, `„${wrong.name}“ passt nicht zur Berufsgruppe ${PROFESSION_LABELS[group]}`);

  const password = await initialPassword(tx);
  const user = await tx.user.create({
    data: {
      name,
      email,
      role: input.role as UserRole,
      professionGroup: group,
      permissions: [...ROLE_DEFAULT_PERMISSIONS[input.role]],
      passwordHash: hashPassword(password),
      primaryLocationId: input.primaryLocationId || null,
      qualifications: { create: quals.map((q) => ({ qualificationId: q.id })) },
    },
    select: { id: true, name: true, email: true },
  });
  await tx.auditLog.create({
    data: {
      actorId: actor.id,
      action: "USER_CREATED",
      entityType: "User",
      entityId: user.id,
      // Kein Passwort im Protokoll
      afterJson: { name, email, role: input.role, group, qualifications: quals.map((q) => q.name), source },
    },
  });
  return { ...user, initialPassword: password };
}

export type TemplateDemandInput = { group: ProfessionGroup; qualificationId: string | null; shiftStart: string; shiftEnd: string; count: number; label?: string | null };

export async function createTemplate(
  tx: Tx,
  actor: Actor,
  input: { name: string; roomId: string; weekday: number; opStart: string; opEnd: string; demands: TemplateDemandInput[] },
  source: string,
) {
  const name = input.name.trim();
  if (name.length < 3 || name.length > 80) throw new ApiError(400, "Name: 3–80 Zeichen");
  if (!Number.isInteger(input.weekday) || input.weekday < 1 || input.weekday > 7) throw new ApiError(400, "Wochentag ungültig");
  if (!HHMM.test(input.opStart) || !HHMM.test(input.opEnd)) throw new ApiError(400, "OP-Zeit ungültig (HH:MM)");
  if (input.opEnd <= input.opStart) throw new ApiError(400, "OP-Ende muss nach OP-Beginn liegen");
  if (!input.demands.length || input.demands.length > 12) throw new ApiError(400, "1–12 Bedarfs-Slots erforderlich");
  const room = await tx.operatingRoom.findFirst({ where: { id: input.roomId, isActive: true }, select: { id: true, name: true } });
  if (!room) throw new ApiError(404, "Saal nicht gefunden");
  const quals = await tx.qualification.findMany({ select: { id: true, name: true, professionGroup: true } });
  input.demands.forEach((d, i) => {
    const n = i + 1;
    if (d.group !== "PFLEGE" && d.group !== "ARZT") throw new ApiError(400, `Slot ${n}: Berufsgruppe ungültig`);
    if (!HHMM.test(d.shiftStart) || !HHMM.test(d.shiftEnd)) throw new ApiError(400, `Slot ${n}: Dienstzeit ungültig (HH:MM)`);
    if (d.shiftEnd <= d.shiftStart) throw new ApiError(400, `Slot ${n}: Dienstende muss nach Dienstbeginn liegen`);
    if (!Number.isInteger(d.count) || d.count < 1 || d.count > 5) throw new ApiError(400, `Slot ${n}: Anzahl 1–5`);
    const q = d.qualificationId ? quals.find((x) => x.id === d.qualificationId) : null;
    if (d.qualificationId && !q) throw new ApiError(400, `Slot ${n}: Qualifikation unbekannt`);
    if (q?.professionGroup && q.professionGroup !== d.group) throw new ApiError(400, `Slot ${n}: „${q.name}“ passt nicht zur Berufsgruppe`);
  });
  if (await tx.shiftTemplate.findFirst({ where: { operatingRoomId: room.id, weekday: input.weekday, name }, select: { id: true } })) {
    throw new ApiError(409, "Für diesen Saal und Wochentag gibt es schon eine Vorlage mit diesem Namen");
  }
  const tpl = await tx.shiftTemplate.create({
    data: {
      name,
      operatingRoomId: room.id,
      weekday: input.weekday,
      opStartTime: input.opStart,
      opEndTime: input.opEnd,
      demands: {
        create: input.demands.map((d) => ({
          label: d.label?.trim() || null,
          requiredProfessionGroup: d.group,
          requiredQualificationId: d.qualificationId,
          shiftStartTime: d.shiftStart,
          shiftEndTime: d.shiftEnd,
          count: d.count,
        })),
      },
    },
  });
  await tx.auditLog.create({
    data: {
      actorId: actor.id,
      action: "TEMPLATE_CREATED",
      entityType: "ShiftTemplate",
      entityId: tpl.id,
      afterJson: { name, room: room.name, weekday: input.weekday, opStart: input.opStart, opEnd: input.opEnd, demands: input.demands.reduce((n, d) => n + d.count, 0), source },
    },
  });
  return tpl;
}
