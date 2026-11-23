/** Client-taugliche (serialisierbare) Typen für die Planungsoberfläche */

export type PlanView = "tag" | "woche-saele" | "woche-personen" | "monat";
export type GroupFilter = "ALLE" | "PFLEGE" | "ARZT";

export type PlanParams = {
  view: PlanView;
  /** Kalendertag YYYY-MM-DD */
  date: string;
  /** Standort-Code oder "ALLE" */
  loc: string;
  group: GroupFilter;
  gapsOnly: boolean;
};

export type ProfessionGroupKey = "PFLEGE" | "ARZT" | "VERWALTUNG";

export type SlotChange = { kind: "changed"; publishedName: string | null } | { kind: "new" };

export type PlanSlot = {
  id: string;
  label: string;
  requiredGroup: ProfessionGroupKey;
  qualificationId: string | null;
  qualificationName: string | null;
  shiftStart: string; // ISO
  shiftEnd: string;
  startLabel: string; // HH:MM (Berlin)
  endLabel: string;
  startMin: number; // Minuten seit 00:00 lokal
  endMin: number;
  assignee: {
    assignmentId: string;
    userId: string;
    name: string;
    group: ProfessionGroupKey;
    qualMatch: boolean;
  } | null;
  change: SlotChange | null;
};

export type PlanRoomDay = {
  scheduleId: string;
  date: string; // YYYY-MM-DD
  roomId: string;
  roomName: string;
  locationId: string;
  locationName: string;
  opStartLabel: string;
  opEndLabel: string;
  opStartMin: number;
  opEndMin: number;
  slots: PlanSlot[];
};

export type PlanRoom = { id: string; code: string; name: string; locationId: string; locationName: string; locationCode: string };

export type PlanPerson = {
  id: string;
  name: string;
  role: string;
  group: ProfessionGroupKey;
  qualifications: string[];
};

export type EditorContext = {
  canEdit: boolean;
  rooms: PlanRoom[];
  qualifications: { id: string; name: string; group: ProfessionGroupKey | null }[];
};

export type Candidate = {
  userId: string;
  name: string;
  group: ProfessionGroupKey;
  qualifications: string[];
  match: "PASST" | "QUALI_FEHLT" | "BERUFSGRUPPE_FALSCH";
  blocks: string[];
  warnings: string[];
  sameDayShifts: string[];
};

export type CandidatesResponse = {
  slot: { id: string; label: string; room: string; date: string; time: string; requiredGroup: ProfessionGroupKey; qualification: string | null };
  candidates: Candidate[];
  unresolvedRules: string[];
};
