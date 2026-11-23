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
  /** Anzahl Hinweise/Rückfragen zu diesem Dienst */
  noteCount: number;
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
  /** verplante Tage in der Fokuswoche */
  load: number;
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

// ── Sprint 3: Plan-Prüfung, Versionen, Vorschläge, Vorlagen ──

export type CheckState = "OK" | "WARNUNG" | "SPERRE" | "UNGEKLAERT";

export type CheckIssue = {
  id: string;
  state: "SPERRE" | "WARNUNG";
  rule: string;
  message: string;
  date: string; // YYYY-MM-DD
  slotId: string;
  room: string;
  person: string | null;
  time: string;
};

export type PlanCheck = {
  weekStart: string;
  blocks: CheckIssue[];
  warnings: CheckIssue[];
  unresolved: { key: string; name: string; description: string | null }[];
  gaps: { slotId: string; date: string; room: string; demand: string; time: string }[];
  okAssignments: number;
  totalAssignments: number;
};

export type VersionStatus = {
  weekStart: string;
  hasDraft: boolean;
  published: { id: string; label: string; publishedAt: string | null; publishedBy: string | null } | null;
  changes: { total: number; text: string; counts: Record<string, number> };
  nextLabel: string;
};

export type Suggestion = {
  userId: string;
  name: string;
  score: number;
  reasons: string[];
  warnings: string[];
};

export type SuggestionsResponse = { slotId: string; suggestions: Suggestion[]; note: string | null };

export type TemplateOption = {
  id: string;
  name: string;
  opStart: string;
  opEnd: string;
  demands: { label: string | null; group: ProfessionGroupKey; qualification: string | null; start: string; end: string; count: number }[];
  /** Herkunft (Saal/Wochentag), aus dem die Vorlage gespeichert wurde */
  origin: string;
  variants: number;
};

export type VersionListItem = {
  id: string;
  weekStart: string;
  label: string;
  publishedAt: string | null;
  publishedBy: string | null;
  comment: string | null;
  assignments: number;
};

export type CompareRow = {
  slotId: string;
  date: string;
  room: string;
  demand: string;
  time: string;
  kind: string;
  before: string | null;
  after: string | null;
};

export type CompareResponse = {
  base: { id: string; label: string };
  against: { id: string | null; label: string };
  summary: string;
  rows: CompareRow[];
  /** Read-only-Inhalt der Basisversion */
  entries: { slotId: string; date: string; room: string; demand: string; time: string; person: string | null }[];
};

export type AuditItem = {
  id: string;
  createdAt: string;
  actor: string | null;
  action: string;
  actionLabel: string;
  entityType: string;
  before: [string, string][];
  after: [string, string][];
};
