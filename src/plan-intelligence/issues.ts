export type Severity = "error" | "warning";

export const ERROR_CODES = [
  "NO_SESSIONS",
  "START_NOT_MONDAY",
  "START_AFTER_RACE",
  "WEEK_INDEX_INVALID",
  "SESSION_OUTSIDE_WEEK",
  "SESSION_AFTER_RACE",
  "RACE_OUTSIDE_PLAN",
  "RACE_SESSION_INVALID",
  "DUPLICATE_DAY",
  "PACE_OUT_OF_RANGE",
  "PACE_RANGE_INVERTED",
  "NON_POSITIVE_QUANTITY",
] as const;

export const WARNING_CODES = [
  "VOLUME_JUMP",
  "LONG_RUN_MISSING",
  "LONG_RUN_PEAK_LOW",
  "LONG_RUN_PEAK_HIGH",
  "LONG_RUN_SHARE_HIGH",
  "NO_TAPER",
  "NO_REST_DAY",
  "PHASES_PARTIAL",
  "UNKNOWN_DISTANCE",
  "TOTAL_BELOW_INTERVALS",
  "AI_UNCONFIRMED",
  "RACE_DATE_IN_PAST",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];
export type WarningCode = (typeof WARNING_CODES)[number];
export type IssueCode = ErrorCode | WarningCode;

export interface ValidationIssue {
  code: IssueCode;
  severity: Severity;
  message: string;
  weekIndex?: number;
  sessionId?: string;
  sourceRef?: { line: number; raw: string };
}

export function hasErrors(issues: readonly ValidationIssue[]): boolean {
  return issues.some((issue) => issue.severity === "error");
}
