import type { Prisma, RuleConfig } from "@prisma/client";

/** Eine Regel ist UNGEKLÄRT, wenn sie einen Grenzwert braucht, aber keiner hinterlegt ist. */
export const UNRESOLVED_RULE_WHERE: Prisma.RuleConfigWhereInput = {
  requiresThreshold: true,
  thresholdValue: null,
};

export type RuleStatus = "AKTIV" | "UNGEKLAERT" | "INAKTIV";

export function ruleStatus(rule: Pick<RuleConfig, "requiresThreshold" | "thresholdValue" | "isActive">): RuleStatus {
  if (rule.requiresThreshold && rule.thresholdValue === null) return "UNGEKLAERT";
  if (!rule.isActive) return "INAKTIV";
  return "AKTIV";
}

export const RULE_TYPE_LABELS: Record<RuleConfig["type"], string> = {
  QUALIFICATION_REQUIRED: "Qualifikation",
  OVERLAP: "Doppelbelegung",
  MIN_REST_HOURS: "Ruhezeit",
  MAX_WORK_HOURS: "Höchstarbeitszeit",
};
