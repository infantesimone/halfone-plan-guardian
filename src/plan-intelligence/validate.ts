import { intervalWorkKm, isRunningSession, type PlanAnalysis, sessionDistance, weekContains } from "./analyze.js";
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

/** Merges overrides onto the defaults, ignoring keys explicitly set to `undefined`. */
export function resolveValidationConfig(config: Partial<ValidationConfig> = {}): ValidationConfig {
  const defined = Object.fromEntries(Object.entries(config).filter(([, value]) => value !== undefined));
  return { ...DEFAULT_VALIDATION_CONFIG, ...defined };
}

interface IssueContext {
  weekIndex?: number;
  session?: Session;
}

const pct = (ratio: number) => `${Math.round(ratio * 100)}%`;

export function validatePlan(
  plan: TrainingPlan,
  analysis: PlanAnalysis,
  config: Partial<ValidationConfig> = {},
  today?: string,
): ValidationIssue[] {
  const cfg = resolveValidationConfig(config);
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
  const warn = (code: WarningCode, message: string, ctx: IssueContext = {}) => push("warning", code, message, ctx);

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

  // ---- Warnings ----
  const trainingWeeks = analysis.weeks.filter((w) => !w.isRaceWeek);
  trainingWeeks.forEach((week, i) => {
    if (i === 0) return;
    const baseline = Math.max(...trainingWeeks.slice(Math.max(0, i - 3), i).map((w) => w.volumeKm));
    if (baseline >= cfg.volumeJumpFloorKm && week.volumeKm > cfg.volumeJumpRatio * baseline) {
      warn(
        "VOLUME_JUMP",
        `Week ${week.weekIndex} volume ${week.volumeKm} km is ${pct(week.volumeKm / baseline - 1)} above the recent baseline of ${baseline} km.`,
        { weekIndex: week.weekIndex },
      );
    }
  });

  const peakLong = analysis.longRuns.peakKm;
  if (!entries.some(({ session }) => session.type === "long")) {
    warn("LONG_RUN_MISSING", "The plan has no long runs; long-run progression cannot be evaluated.");
  } else if (peakLong === undefined) {
    // Long runs exist but none has a distance: UNKNOWN_DISTANCE already reports them.
  } else if (peakLong < cfg.longRunMinKm) {
    warn("LONG_RUN_PEAK_LOW", `The longest long run is ${peakLong} km, below ${cfg.longRunMinKm} km.`);
  } else if (peakLong > cfg.longRunMaxKm) {
    warn("LONG_RUN_PEAK_HIGH", `The longest long run is ${peakLong} km, above ${cfg.longRunMaxKm} km.`);
  }

  for (const week of analysis.weeks) {
    if (week.longRunShare !== undefined && week.longRunShare > cfg.longRunShareMax) {
      warn(
        "LONG_RUN_SHARE_HIGH",
        `Week ${week.weekIndex}: the long run is ${pct(week.longRunShare)} of weekly volume (max ${pct(cfg.longRunShareMax)}).`,
        { weekIndex: week.weekIndex },
      );
    }
    if (week.runDays === 7) {
      warn("NO_REST_DAY", `Week ${week.weekIndex} has no rest day.`, { weekIndex: week.weekIndex });
    }
  }

  if (analysis.peakWeekIndex !== undefined && analysis.taperWeeks.length === 0) {
    warn("NO_TAPER", "No taper detected: the weeks before race week do not reduce volume below the peak.");
  }

  const declared = plan.weeks.filter((w) => w.phase !== undefined).length;
  if (declared > 0 && declared < plan.weeks.length) {
    for (const week of plan.weeks.filter((w) => w.phase === undefined)) {
      warn("PHASES_PARTIAL", `Week ${week.index} has no phase while other weeks declare one.`, { weekIndex: week.index });
    }
  }

  for (const { week, session } of entries) {
    if (!isRunningSession(session)) continue;
    const ctx = { weekIndex: week.index, session };
    if (!sessionDistance(session)) {
      warn("UNKNOWN_DISTANCE", `Session on ${session.date} has no distance; weekly volume may be underestimated.`, ctx);
    }
    const work = intervalWorkKm(session);
    if (session.distanceKm !== undefined && work !== undefined && session.distanceKm < work) {
      warn("TOTAL_BELOW_INTERVALS", `Session on ${session.date}: total ${session.distanceKm} km is less than interval work ${work} km.`, ctx);
    }
  }

  if (plan.origin === "ai" && !plan.confirmedByAthlete) {
    warn("AI_UNCONFIRMED", "This plan was extracted by AI and has not been confirmed by the athlete yet.");
  }
  if (today !== undefined && race.date < today) {
    warn("RACE_DATE_IN_PAST", `Race day ${race.date} is before ${today}.`);
  }

  return issues;
}
