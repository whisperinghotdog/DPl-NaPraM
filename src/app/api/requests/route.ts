import { NextResponse } from "next/server";
import type { PlanVisibleStatus, StaffRequestType } from "@prisma/client";
import { db } from "@/lib/db";
import { ApiError, handleApiError, readJson, requirePermission } from "@/lib/api";
import { isIsoDate, parseDay, toIsoDay } from "@/lib/plan/params";
import { publishedAssignmentOf } from "@/lib/plan/published";
import { slotLabel } from "@/lib/plan/slot-label";
import { berlinToday } from "@/lib/time";

type Body = {
  type?: string;
  dateFrom?: string;
  dateTo?: string;
  note?: string;
  reasonSensitive?: string;
  requestedStatus?: string;
  demandSlotId?: string;
  swapWithUserId?: string | null;
};

const TYPES: StaffRequestType[] = ["WISH", "VACATION", "AVAILABILITY", "SWAP"];
const AVAIL: PlanVisibleStatus[] = ["VERFUEGBAR", "NICHT_VERFUEGBAR"];

/**
 * Antrag stellen. Verändert den Dienstplan NICHT: hier werden ausschließlich StaffRequest und AuditLog geschrieben,
 * planVisibleStatus bleibt leer (zusätzlich per SQLite-Trigger erzwungen, bis genehmigt wurde).
 */
export async function POST(req: Request) {
  try {
    const me = await requirePermission("REQUEST_CREATE");
    const b = await readJson<Body>(req);
    if (!TYPES.includes(b.type as StaffRequestType)) throw new ApiError(400, "Antragsart ungültig");
    const type = b.type as StaffRequestType;
    const note = (b.note ?? "").trim().slice(0, 300) || null;
    const reasonSensitive = (b.reasonSensitive ?? "").trim().slice(0, 500) || null;
    if (reasonSensitive && type !== "VACATION" && type !== "AVAILABILITY") throw new ApiError(400, "Ein vertraulicher Grund ist nur bei Abwesenheit/Verfügbarkeit vorgesehen");

    let dateFrom: Date;
    let dateTo: Date;
    let demandSlotId: string | null = null;
    let swapWithUserId: string | null = null;
    let requestedStatus: PlanVisibleStatus | null = null;
    let slotText: string | null = null;
    let partnerName: string | null = null;

    if (type === "SWAP") {
      if (!b.demandSlotId) throw new ApiError(400, "Bitte einen eigenen Dienst auswählen");
      const own = await publishedAssignmentOf(db, b.demandSlotId, me.id);
      if (!own) throw new ApiError(422, "Nur eigene Dienste aus der veröffentlichten Version können getauscht werden");
      if (own.date < berlinToday()) throw new ApiError(422, "Vergangene Dienste können nicht getauscht werden");
      demandSlotId = b.demandSlotId;
      dateFrom = dateTo = own.date;
      slotText = await db.$transaction((tx) => slotLabel(tx, b.demandSlotId!));
      if (b.swapWithUserId) {
        const partner = await db.user.findFirst({ where: { id: b.swapWithUserId, isActive: true }, select: { id: true, name: true, professionGroup: true } });
        if (!partner || partner.id === me.id) throw new ApiError(400, "Tauschpartner ungültig");
        if (partner.professionGroup !== me.professionGroup) throw new ApiError(422, "Tauschpartner muss zur eigenen Berufsgruppe gehören");
        swapWithUserId = partner.id;
        partnerName = partner.name;
      }
    } else {
      if (!isIsoDate(b.dateFrom) || !isIsoDate(b.dateTo)) throw new ApiError(400, "Zeitraum ungültig");
      dateFrom = parseDay(b.dateFrom);
      dateTo = parseDay(b.dateTo);
      if (dateTo < dateFrom) throw new ApiError(400, "Ende liegt vor Beginn");
      if ((dateTo.getTime() - dateFrom.getTime()) / 86400000 > 90) throw new ApiError(400, "Maximal 90 Tage pro Antrag");
      if (type === "WISH" && !note) throw new ApiError(400, "Bitte den Wunsch kurz beschreiben");
      if (type === "AVAILABILITY") {
        if (!AVAIL.includes(b.requestedStatus as PlanVisibleStatus)) throw new ApiError(400, "Bitte „verfügbar“ oder „nicht verfügbar“ wählen");
        requestedStatus = b.requestedStatus as PlanVisibleStatus;
      }
      if (type === "VACATION") requestedStatus = "ABWESEND";
    }

    const created = await db.$transaction(async (tx) => {
      const r = await tx.staffRequest.create({
        data: { type, userId: me.id, dateFrom, dateTo, note, reasonSensitive, requestedStatus, demandSlotId, swapWithUserId },
        select: { id: true },
      });
      // Vertraulicher Grund wird bewusst NICHT ins Protokoll geschrieben
      await tx.auditLog.create({
        data: {
          actorId: me.id,
          action: "REQUEST_CREATED",
          entityType: "StaffRequest",
          entityId: r.id,
          afterJson: {
            type,
            dateFrom: toIsoDay(dateFrom),
            dateTo: toIsoDay(dateTo),
            note,
            requestedStatus,
            slot: slotText,
            swapPartner: partnerName,
            planChanged: false,
          },
        },
      });
      return r;
    });
    return NextResponse.json({ id: created.id, planChanged: false }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
