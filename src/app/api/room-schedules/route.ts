import { NextResponse } from "next/server";
import type { ProfessionGroup } from "@prisma/client";
import { db } from "@/lib/db";
import { ApiError, handleApiError, HHMM, readJson, requirePermission } from "@/lib/api";
import { PROFESSION_LABELS } from "@/lib/permissions";
import { isIsoDate, parseDay } from "@/lib/plan/params";
import { ensureDraft } from "@/lib/plan/draft";
import { upsertProgram } from "@/lib/plan/program";

type SlotInput = { group?: string; qualificationId?: string | null; shiftStart?: string; shiftEnd?: string; label?: string };
type Body = { roomId?: string; date?: string; opStart?: string; opEnd?: string; slots?: SlotInput[] };

const GROUPS: ProfessionGroup[] = ["PFLEGE", "ARZT"];

/**
 * Saal-Programm (OP-Zeit) für einen Tag anlegen bzw. anpassen und Bedarfe hinzufügen.
 * Existiert für Saal+Tag schon ein Programm, wird die OP-Zeit aktualisiert und die Bedarfe werden ergänzt.
 */
export async function POST(req: Request) {
  try {
    const actor = await requirePermission("PLAN_EDIT");
    const b = await readJson<Body>(req);

    if (!b.roomId) throw new ApiError(400, "Saal fehlt");
    if (!isIsoDate(b.date)) throw new ApiError(400, "Datum ungültig");
    if (!b.opStart || !b.opEnd || !HHMM.test(b.opStart) || !HHMM.test(b.opEnd)) throw new ApiError(400, "OP-Zeit ungültig (HH:MM)");
    if (b.opEnd <= b.opStart) throw new ApiError(400, "OP-Ende muss nach OP-Beginn liegen");
    const slots = b.slots ?? [];
    if (slots.length > 12) throw new ApiError(400, "Maximal 12 Bedarfe auf einmal");

    const quals = await db.qualification.findMany({ select: { id: true, name: true, professionGroup: true } });
    const demands = slots.map((s, i) => {
      const n = i + 1;
      if (!GROUPS.includes(s.group as ProfessionGroup)) throw new ApiError(400, `Bedarf ${n}: Berufsgruppe ungültig`);
      if (!s.shiftStart || !s.shiftEnd || !HHMM.test(s.shiftStart) || !HHMM.test(s.shiftEnd)) {
        throw new ApiError(400, `Bedarf ${n}: Dienstzeit ungültig (HH:MM)`);
      }
      if (s.shiftEnd <= s.shiftStart) throw new ApiError(400, `Bedarf ${n}: Dienstende muss nach Dienstbeginn liegen`);
      const q = s.qualificationId ? quals.find((x) => x.id === s.qualificationId) : undefined;
      if (s.qualificationId && !q) throw new ApiError(400, `Bedarf ${n}: Qualifikation unbekannt`);
      if (q?.professionGroup && q.professionGroup !== s.group) {
        throw new ApiError(400, `Bedarf ${n}: „${q.name}“ passt nicht zur Berufsgruppe ${PROFESSION_LABELS[s.group as ProfessionGroup]}`);
      }
      return {
        group: s.group as ProfessionGroup,
        qualificationId: q?.id ?? null,
        qualificationName: q?.name ?? null,
        shiftStart: s.shiftStart,
        shiftEnd: s.shiftEnd,
        label: s.label ?? null,
      };
    });

    const room = await db.operatingRoom.findFirst({ where: { id: b.roomId, isActive: true }, select: { id: true, name: true } });
    if (!room) throw new ApiError(404, "Saal nicht gefunden");
    const day = parseDay(b.date);

    const out = await db.$transaction(async (tx) => {
      await ensureDraft(tx, day, actor.id);
      return upsertProgram(tx, {
        actorId: actor.id,
        roomId: room.id,
        roomName: room.name,
        day,
        opStart: b.opStart!,
        opEnd: b.opEnd!,
        demands,
      });
    });

    return NextResponse.json(out, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
