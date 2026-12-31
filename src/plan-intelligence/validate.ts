import { isRunningSession, type PlanAnalysis, weekContains } from "./analyze.js";
import { isoWeekday } from "./dates.js";
import type { ErrorCode, ValidationIssue, WarningCode } from "./issues.js";
import { formatPace } from "./numbers.js";
import type { PaceRange, Session, TrainingPlan, Week } from "./schema.js";

export interface ValidationConfig {
  paceMinSecPerKm: number;
  paceMaxSecPerKm: number;
  volumeJumpRatio: number;
  volumeJumpFloorKm: number;
  longRunMinKm: number;
  longRunMaxKm: number;
  longRunShareMax: number;
  taperRatio: number;
}

export const DEFAULT_VALIDATION_CONFIG: Readonly<ValidationConfig> = Object.freeze({
  paceMinSecPerKm: 150,
  paceMaxSecPerKm: 600,
  volumeJumpRatio: 1.1,
  volumeJumpFloorKm: 15,
  longRunMinKm: 16,
  longRunMaxKm: 24,
  longRunShareMax: 0.4,
  taperRatio: 0.9,
});

interface IssueContext {
  weekIndex?: number;
  session?: Session;
}

export function validatePlan(
  plan: TrainingPlan,
  analysis: PlanAnalysis,
  config: Partial<ValidationConfig> = {},
): ValidationIssue[] {
  const cfg: ValidationConfig = { ...DEFAULT_VALIDATION_CONFIG, ...config };
  const issues: ValidationIssue[] = [];
  const push = (severity: "error" | "warning", code: ErrorCode | WarningCode, message: string, ctx: IssueContext) => {
    issues.push({
      code,
      severity,
      message,
      ...(ctx.weekIndex !== undefined ? { weekIndex: ctx.weekIndex } : {}),
      ...(ctx.session ? { sessionId: ctx.session.id } : {}),
      ...(ctx.session?.sourceRef ? { sourceRef: ctx.session.sourceRef } : {}),
    });
  };
  const error = (code: ErrorCode, message: string, ctx: IssueContext = {}) => push("error", code, message, ctx);

  const entries: { week: Week; session: Session }[] = plan.weeks.flatMap((week) =>
    week.sessions.map((session) => ({ week, session })),
  );
  const { race } = plan;

  // ---- Errors ----
  if (!entries.some(({ session }) => isRunningSession(session))) {
    error("NO_SESSIONS", "The plan contains no running sessions.");
  }
  if (isoWeekday(plan.startDate) !== 0) {
    error("START_NOT_MONDAY", `Plan start date ${plan.startDate} is not a Monday.`);
  }
  if (plan.startDate >= race.date) {
    error("START_AFTER_RACE", `Plan start date ${plan.startDate} is not before race day ${race.date}.`);
  }
  const indices = plan.weeks.map((w) => w.index).sort((a, b) => a - b);
  if (indices.some((value, i) => value !== i + 1)) {
    error("WEEK_INDEX_INVALID", `Week numbers must run 1..${indices.length} without gaps or duplicates (found ${indices.join(", ")}).`);
  }
  for (const { week, session } of entries) {
    const ctx = { weekIndex: week.index, session };
    if (!weekContains(week, session.date)) {
      error("SESSION_OUTSIDE_WEEK", `Session on ${session.date} is outside week ${week.index} (${week.startDate} + 6 days).`, ctx);
    }
    if (session.type !== "race" && session.date > race.date) {
      error("SESSION_AFTER_RACE", `Session on ${session.date} is scheduled after race day ${race.date}.`, ctx);
    }
  }
  const lastWeek = plan.weeks.at(-1);
  if (!lastWeek || !weekContains(lastWeek, race.date)) {
    error("RACE_OUTSIDE_PLAN", `Race day ${race.date} must fall in the last week of the plan.`);
  }
  const raceSessions = entries.filter(({ session }) => session.type === "race");
  if (raceSessions.length > 1) {
    error("RACE_SESSION_INVALID", `The plan contains ${raceSessions.length} race sessions; only one is allowed.`);
  }
  for (const { week, session } of raceSessions) {
    if (session.date !== race.date) {
      error("RACE_SESSION_INVALID", `Race session on ${session.date} does not match race day ${race.date}.`, { weekIndex: week.index, session });
    }
  }
  const byDate = new Map<string, { week: Week; session: Session }[]>();
  for (const entry of entries) {
    if (entry.session.type === "rest") continue;
    byDate.set(entry.session.date, [...(byDate.get(entry.session.date) ?? []), entry]);
  }
  for (const [date, list] of byDate) {
    if (list.length > 1) {
      const second = list[1]!;
      error("DUPLICATE_DAY", `${list.length} sessions are scheduled on ${date}; double sessions are not supported.`, {
        weekIndex: second.week.index,
        session: second.session,
      });
    }
  }
  for (const { week, session } of entries) {
    const ctx = { weekIndex: week.index, session };
    const paces: PaceRange[] = [session.target?.paceSecPerKm, ...(session.intervals ?? []).map((b) => b.target?.paceSecPerKm)].filter(
      (p): p is PaceRange => p !== undefined,
    );
    for (const pace of paces) {
      if ([pace.min, pace.max].some((v) => v < cfg.paceMinSecPerKm || v > cfg.paceMaxSecPerKm)) {
        error(
          "PACE_OUT_OF_RANGE",
          `Pace ${formatPace(pace.min)}-${formatPace(pace.max)} min/km is outside ${formatPace(cfg.paceMinSecPerKm)}-${formatPace(cfg.paceMaxSecPerKm)} min/km.`,
          ctx,
        );
      }
      if (pace.min > pace.max) {
        error("PACE_RANGE_INVERTED", `Pace range ${formatPace(pace.min)}-${formatPace(pace.max)} is inverted (min > max).`, ctx);
      }
    }
    const quantities: [string, number | undefined][] = [
      ["distance", session.distanceKm],
      ["duration", session.durationSec],
      ...(session.intervals ?? []).flatMap((b): [string, number | undefined][] => [
        ["reps", b.reps],
        ["interval distance", b.work.distanceKm],
        ["interval duration", b.work.durationSec],
        ["recovery distance", b.recovery?.distanceKm],
        ["recovery duration", b.recovery?.durationSec],
      ]),
    ];
    const bad = quantities.filter(([, v]) => v !== undefined && v <= 0).map(([name]) => name);
    if (bad.length > 0) {
      error("NON_POSITIVE_QUANTITY", `Session on ${session.date} has non-positive ${[...new Set(bad)].join(", ")}.`, ctx);
    }
  }
  if (race.goalTimeSec !== undefined && race.goalTimeSec <= 0) {
    error("NON_POSITIVE_QUANTITY", "Race goal time must be positive.");
  }

  return issues;
}
