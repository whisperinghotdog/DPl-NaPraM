import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleApiError, readJson, requirePermission } from "@/lib/api";
import { createTemplate, parseGroup, type TemplateDemandInput } from "@/lib/setup";

type Body = {
  name?: string;
  roomId?: string;
  weekday?: number;
  opStart?: string;
  opEnd?: string;
  demands?: { group?: string; qualificationId?: string | null; shiftStart?: string; shiftEnd?: string; count?: number; label?: string }[];
};

/** Neue Standard-Vorlage (Saal + Wochentag, OP-Zeit, Bedarfs-Slots) – Ersteinrichtung */
export async function POST(req: Request) {
  try {
    const actor = await requirePermission("SETUP_MANAGE");
    const b = await readJson<Body>(req);
    const demands: TemplateDemandInput[] = (b.demands ?? []).map((d, i) => {
      const group = parseGroup(d.group);
      if (!group) throw new ApiError(400, `Slot ${i + 1}: Berufsgruppe ungültig`);
      return { group, qualificationId: d.qualificationId || null, shiftStart: d.shiftStart ?? "", shiftEnd: d.shiftEnd ?? "", count: Number(d.count ?? 1), label: d.label ?? null };
    });
    const tpl = await db.$transaction((tx) =>
      createTemplate(tx, actor, { name: b.name ?? "", roomId: b.roomId ?? "", weekday: Number(b.weekday), opStart: b.opStart ?? "", opEnd: b.opEnd ?? "", demands }, "WIZARD"),
    );
    return NextResponse.json({ id: tpl.id, name: tpl.name }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
