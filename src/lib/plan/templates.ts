import "server-only";
import { db } from "../db";
import type { TemplateOption } from "./types";

const WD = ["", "Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

/**
 * Vorlagen aus ShiftTemplate. Das Modell hängt jede Vorlage an Saal + Wochentag;
 * inhaltsgleiche Vorlagen gleichen Namens werden zu einer Auswahl zusammengefasst
 * und lassen sich auf beliebige Säle/Tage anwenden.
 */
export async function listTemplates(): Promise<TemplateOption[]> {
  const rows = await db.shiftTemplate.findMany({
    where: { isActive: true },
    orderBy: [{ name: "asc" }, { weekday: "asc" }],
    select: {
      id: true,
      name: true,
      weekday: true,
      opStartTime: true,
      opEndTime: true,
      operatingRoom: { select: { name: true, sortOrder: true } },
      demands: {
        orderBy: [{ requiredProfessionGroup: "desc" }, { shiftStartTime: "asc" }],
        select: {
          label: true,
          requiredProfessionGroup: true,
          requiredQualification: { select: { name: true } },
          shiftStartTime: true,
          shiftEndTime: true,
          count: true,
        },
      },
    },
  });

  const groups = new Map<string, { opt: TemplateOption; rooms: Set<string>; days: Set<number> }>();
  for (const r of rows) {
    const demands = r.demands.map((d) => ({
      label: d.label,
      group: d.requiredProfessionGroup,
      qualification: d.requiredQualification?.name ?? null,
      start: d.shiftStartTime,
      end: d.shiftEndTime,
      count: d.count,
    }));
    const sig = JSON.stringify([r.name, r.opStartTime, r.opEndTime, demands]);
    const g = groups.get(sig);
    if (g) {
      g.rooms.add(r.operatingRoom.name);
      g.days.add(r.weekday);
      g.opt.variants += 1;
    } else {
      groups.set(sig, {
        opt: { id: r.id, name: r.name, opStart: r.opStartTime, opEnd: r.opEndTime, demands, origin: "", variants: 1 },
        rooms: new Set([r.operatingRoom.name]),
        days: new Set([r.weekday]),
      });
    }
  }
  return [...groups.values()].map(({ opt, rooms, days }) => ({
    ...opt,
    origin: `${[...rooms].join(", ")} · ${[...days].sort().map((d) => WD[d] ?? d).join(", ")}`,
  }));
}
