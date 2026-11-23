import type { PlanData } from "@/lib/plan/data";
import type { PlanParams, PlanRoomDay, PlanSlot } from "@/lib/plan/types";
import type { DndHandlers } from "./slot-card";

export type SlotContext = { slot: PlanSlot; roomName: string; locationName: string; date: string };
export type ProgramPrefill = { roomId?: string; date: string };

export type ViewProps = {
  data: PlanData;
  params: PlanParams;
  todayIso: string;
  publishedLabel: string | null;
  onOpenSlot: (ctx: SlotContext) => void;
  onNewProgram: (prefill: ProgramPrefill) => void;
  /** Vorschlag für eine Lücke öffnen */
  onSuggest: (ctx: SlotContext) => void;
  /** Saal-Konfiguration eines Tages als Vorlage speichern */
  onSaveTemplate: (rd: PlanRoomDay) => void;
  dnd: DndHandlers;
  /** Hinweis der Disposition an eine Person zu ihrem Wochenplan */
  onPersonNote: (person: { id: string; name: string }) => void;
};

export function slotContext(rd: PlanRoomDay, slot: PlanSlot): SlotContext {
  return { slot, roomName: rd.roomName, locationName: rd.locationName, date: rd.date };
}

/** Räume nach Standort gruppieren – Reihenfolge wie geladen */
export function groupRoomsByLocation(rooms: PlanData["rooms"]) {
  const groups: { locationId: string; locationName: string; rooms: PlanData["rooms"] }[] = [];
  for (const r of rooms) {
    let g = groups.find((x) => x.locationId === r.locationId);
    if (!g) {
      g = { locationId: r.locationId, locationName: r.locationName, rooms: [] };
      groups.push(g);
    }
    g.rooms.push(r);
  }
  return groups;
}
