import type { CellRow } from "../domain/constants";
import { addDays, diffDays, mondayOf } from "../domain/time";
import { requirePermission, ValidationError, type Ctx } from "./context";
import { saveCells, type CellInput } from "./plan";

export interface TemplateView {
  id: string;
  name: string;
  cellCount: number;
}

const TEMPLATE_ROWS = ["META", "ARZT", "PFLEGE"];

export async function listTemplates(ctx: Ctx): Promise<TemplateView[]> {
  requirePermission(ctx, "plan:read");
  const templates = await ctx.db.weekTemplate.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { cells: true } } } });
  return templates.map((t) => ({ id: t.id, name: t.name, cellCount: t._count.cells }));
}

/** Speichert die Woche als wiederverwendbare Standardwoche (ohne datumsgebundene Abwesenheitsspalte). */
export async function saveWeekAsTemplate(ctx: Ctx, name: string, anyDateInWeek: string): Promise<string> {
  requirePermission(ctx, "templates:manage");
  const trimmed = name.trim();
  if (trimmed === "") throw new ValidationError("Bitte einen Vorlagennamen angeben");
  const weekStart = mondayOf(anyDateInWeek);
  const cells = await ctx.db.planCell.findMany({
    where: { date: { gte: weekStart, lte: addDays(weekStart, 6) }, row: { in: TEMPLATE_ROWS } },
  });
  const existing = await ctx.db.weekTemplate.findFirst({ where: { name: trimmed } });
  if (existing) await ctx.db.weekTemplate.delete({ where: { id: existing.id } });
  const template = await ctx.db.weekTemplate.create({ data: { organizationId: ctx.organizationId, name: trimmed } });
  if (cells.length > 0) {
    await ctx.db.weekTemplateCell.createMany({
      data: cells.map((c) => ({
        organizationId: ctx.organizationId,
        templateId: template.id,
        dayOffset: diffDays(weekStart, c.date),
        locationKey: c.locationKey,
        locationId: c.locationId,
        row: c.row,
        text: c.text,
      })),
    });
  }
  return template.id;
}

export async function deleteTemplate(ctx: Ctx, templateId: string): Promise<void> {
  requirePermission(ctx, "templates:manage");
  await ctx.db.weekTemplate.deleteMany({ where: { id: templateId } });
}

/**
 * 1-Klick-Rollout: überträgt die Vorlage auf `weeks` aufeinanderfolgende Wochen ab `startWeek`.
 * Die Zielwochen entsprechen danach der Vorlage (bestehende Plan-Zellen werden ersetzt, Abwesenheiten bleiben).
 */
export async function rolloutTemplate(ctx: Ctx, templateId: string, startWeek: string, weeks: number): Promise<number> {
  requirePermission(ctx, "templates:manage");
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 52) throw new ValidationError("Anzahl Wochen muss zwischen 1 und 52 liegen");
  const template = await ctx.db.weekTemplate.findFirst({ where: { id: templateId }, include: { cells: true } });
  if (!template) throw new ValidationError("Vorlage nicht gefunden");
  const first = mondayOf(startWeek);
  let written = 0;
  for (let w = 0; w < weeks; w++) {
    const weekStart = addDays(first, w * 7);
    const inputs = new Map<string, CellInput>();
    const existing = await ctx.db.planCell.findMany({
      where: { date: { gte: weekStart, lte: addDays(weekStart, 6) }, row: { in: TEMPLATE_ROWS } },
    });
    for (const c of existing) {
      inputs.set(`${c.date}|${c.locationKey}|${c.row}`, { date: c.date, locationKey: c.locationKey, row: c.row as CellRow, text: "" });
    }
    for (const c of template.cells) {
      const date = addDays(weekStart, c.dayOffset);
      inputs.set(`${date}|${c.locationKey}|${c.row}`, { date, locationKey: c.locationKey, row: c.row as CellRow, text: c.text });
    }
    await saveCells(ctx, [...inputs.values()]);
    written += template.cells.length;
  }
  return written;
}
