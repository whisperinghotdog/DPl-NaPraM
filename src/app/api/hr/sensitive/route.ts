import { connection, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError, requirePermission } from "@/lib/api";
import { hrUnlockedUntil } from "@/lib/auth";
import { toIsoDay } from "@/lib/plan/params";

/**
 * Sensible Personaldaten + vertrauliche Abwesenheitsgründe.
 * Doppelte Prüfung: Recht HR_SENSITIVE_VIEW (= HR_SENSITIVE_READ) UND gültiges Step-up-Cookie dieser Person – sonst 403.
 */
export async function GET() {
  await connection();
  try {
    const me = await requirePermission("HR_SENSITIVE_VIEW");
    const until = await hrUnlockedUntil(me.id);
    if (!until) throw new ApiError(403, "HR-Tresor gesperrt – Zweitpasswort erforderlich");

    const [employees, reasons] = await Promise.all([
      db.sensitiveEmployeeData.findMany({
        orderBy: { user: { name: "asc" } },
        select: {
          contractType: true,
          weeklyHoursContract: true,
          contractStart: true,
          contractEnd: true,
          notes: true,
          absenceReasonNotes: true,
          updatedAt: true,
          user: { select: { id: true, name: true, role: true } },
        },
      }),
      db.staffRequest.findMany({
        where: { reasonSensitive: { not: null } },
        orderBy: { dateFrom: "desc" },
        // reasonSensitive bewusst explizit – nur hier, hinter Recht + Step-up
        select: { id: true, type: true, status: true, dateFrom: true, dateTo: true, reasonSensitive: true, user: { select: { name: true } } },
      }),
    ]);
    // Protokoll ohne Inhalte: nur Umfang des Zugriffs
    await db.auditLog.create({
      data: { actorId: me.id, action: "HR_SENSITIVE_VIEWED", entityType: "HrVault", entityId: me.id, afterJson: { employees: employees.length, confidentialReasons: reasons.length } },
    });
    return NextResponse.json(
      {
        until: new Date(until).toISOString(),
        employees: employees.map((e) => ({
          userId: e.user.id,
          name: e.user.name,
          role: e.user.role,
          contractType: e.contractType,
          weeklyHoursContract: e.weeklyHoursContract,
          contractStart: e.contractStart ? toIsoDay(e.contractStart) : null,
          contractEnd: e.contractEnd ? toIsoDay(e.contractEnd) : null,
          notes: e.notes,
          absenceReasonNotes: e.absenceReasonNotes,
          updatedAt: e.updatedAt.toISOString(),
        })),
        reasons: reasons.map((r) => ({
          id: r.id,
          person: r.user.name,
          type: r.type,
          status: r.status,
          dateFrom: toIsoDay(r.dateFrom),
          dateTo: toIsoDay(r.dateTo),
          reasonSensitive: r.reasonSensitive,
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return handleApiError(e);
  }
}
