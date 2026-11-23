import type { Prisma, ProfessionGroup, UserRole } from "@prisma/client";

/** Beschriftungen für Anträge und Dienstanweisungen (client-tauglich, keine Server-Imports) */
export const REQUEST_TYPE_LABELS = {
  WISH: "Dienstwunsch",
  VACATION: "Urlaub / Abwesenheit",
  AVAILABILITY: "Verfügbarkeit",
  SWAP: "Diensttausch",
} as const;

export const REQUEST_STATUS_LABELS = {
  PENDING: "OFFEN",
  APPROVED: "GENEHMIGT",
  REJECTED: "ABGELEHNT",
} as const;

export const AVAILABILITY_LABELS = {
  VERFUEGBAR: "verfügbar",
  NICHT_VERFUEGBAR: "nicht verfügbar",
  ABWESEND: "abwesend",
} as const;

export const PRIORITY_LABELS = { NORMAL: "Normal", HOCH: "Hoch", DRINGEND: "Dringend" } as const;

type Audience = {
  targetProfessionGroup: ProfessionGroup | null;
  targetRole: UserRole | null;
  targetLocationId: string | null;
};

/** Personen, an die eine Dienstanweisung gerichtet ist (null-Felder = keine Einschränkung) */
export function audienceUserWhere(d: Audience): Prisma.UserWhereInput {
  return {
    isActive: true,
    ...(d.targetProfessionGroup ? { professionGroup: d.targetProfessionGroup } : {}),
    ...(d.targetRole ? { role: d.targetRole } : {}),
    ...(d.targetLocationId ? { primaryLocationId: d.targetLocationId } : {}),
  };
}

/** Dienstanweisungen, die eine bestimmte Person betreffen */
export function directivesForUserWhere(u: { professionGroup: ProfessionGroup; role: UserRole; primaryLocationId: string | null }): Prisma.DirectiveWhereInput {
  return {
    AND: [
      { OR: [{ targetProfessionGroup: null }, { targetProfessionGroup: u.professionGroup }] },
      { OR: [{ targetRole: null }, { targetRole: u.role }] },
      { OR: [{ targetLocationId: null }, ...(u.primaryLocationId ? [{ targetLocationId: u.primaryLocationId }] : [])] },
    ],
  };
}
