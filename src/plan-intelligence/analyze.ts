import { daysBetween } from "./dates.js";
import { round3 } from "./numbers.js";
import type { PhaseName, Session, SessionType, TrainingPlan, Week } from "./schema.js";

const NON_RUNNING: ReadonlySet<SessionType> = new Set(["rest", "cross", "race"]);
const QUALITY: ReadonlySet<SessionType> = new Set(["tempo", "intervals", "race_pace"]);

export const DEFAULT_TAPER_RATIO = 0.9;
const MAX_TAPER_WEEKS = 3;

export interface WeekStats {
  weekIndex: number;
  startDate: string;
  volumeKm: number;
  estimated: boolean;
  unknownDistanceSessions: number;
  plannedDurationSec: number;
  runDays: number;
  restDays: number;
  longRunKm?: number;
  longRunShare?: number;
  qualitySessions: number;
  isRaceWeek: boolean;
}

export interface PhaseAssignment {
  weekIndex: number;
  name: PhaseName;
  source: "declared" | "inferred";
}

export interface PlanAnalysis {
  weeks: WeekStats[];
  peakWeekIndex?: number;
  peakVolumeKm?: number;
  taperWeeks: number[];
  longRuns: { series: { weekIndex: number; km: number }[]; peakKm?: number };
  phases: PhaseAssignment[];
  summary: {
    totalWeeks: number;
    totalKm: number;
    sessionsByType: Partial<Record<SessionType, number>>;
    raceWeekIndex?: number;
  };
}

export function isRunningSession(session: Session): boolean {
  return !NON_RUNNING.has(session.type);
}

export function weekContains(week: Pick<Week, "startDate">, date: string): boolean {
  const offset = daysBetween(week.startDate, date);
  return offset >= 0 && offset <= 6;
}

/** Sum of reps × work distance over blocks that declare a work distance. */
export function intervalWorkKm(session: Session): number | undefined {
  let total = 0;
  let known = false;
  for (const block of session.intervals ?? []) {
    if (block.work.distanceKm !== undefined) {
      total += block.reps * block.work.distanceKm;
      known = true;
    }
  }
  return known ? round3(total) : undefined;
}

export function sessionDistance(session: Session): { km: number; estimated: boolean } | undefined {
  if (session.distanceKm !== undefined) return { km: session.distanceKm, estimated: false };
  const work = intervalWorkKm(session);
  return work === undefined ? undefined : { km: work, estimated: true };
}

export function weeklyStats(plan: TrainingPlan): WeekStats[] {
  return plan.weeks.map((week) => {
    const running = week.sessions.filter(isRunningSession);
    let volume = 0;
    let estimated = false;
    let unknown = 0;
    let duration = 0;
    for (const session of running) {
      const distance = sessionDistance(session);
      if (distance) {
        volume += distance.km;
        estimated ||= distance.estimated;
      } else {
        unknown++;
      }
      if (session.durationSec !== undefined) duration += session.durationSec;
    }
    const runDates = new Set(running.map((s) => s.date));
    const crossOnlyDates = new Set(week.sessions.filter((s) => s.type === "cross" && !runDates.has(s.date)).map((s) => s.date));
    const longs = running
      .filter((s) => s.type === "long")
      .map((s) => sessionDistance(s)?.km)
      .filter((km): km is number => km !== undefined);
    const longRunKm = longs.length > 0 ? Math.max(...longs) : undefined;
    const volumeKm = round3(volume);
    return {
      weekIndex: week.index,
      startDate: week.startDate,
      volumeKm,
      estimated,
      unknownDistanceSessions: unknown,
      plannedDurationSec: duration,
      runDays: runDates.size,
      restDays: 7 - runDates.size - crossOnlyDates.size,
      longRunKm,
      longRunShare: longRunKm !== undefined && volumeKm > 0 ? round3(longRunKm / volumeKm) : undefined,
      qualitySessions: running.filter((s) => QUALITY.has(s.type)).length,
      isRaceWeek: weekContains(week, plan.race.date),
    };
  });
}

export function findPeakWeek(stats: readonly WeekStats[]): number | undefined {
  let best: WeekStats | undefined;
  for (const week of stats) {
    if (!week.isRaceWeek && (!best || week.volumeKm > best.volumeKm)) best = week;
  }
  return best && best.volumeKm > 0 ? best.weekIndex : undefined;
}

export function detectTaper(stats: readonly WeekStats[], peakWeekIndex: number, taperRatio = DEFAULT_TAPER_RATIO): number[] {
  const peak = stats.find((w) => w.weekIndex === peakWeekIndex);
  if (!peak || peak.volumeKm <= 0) return [];
  const candidates = stats.filter((w) => !w.isRaceWeek);
  const taper: number[] = [];
  for (let i = candidates.length - 1; i >= 0 && taper.length < MAX_TAPER_WEEKS; i--) {
    const week = candidates[i]!;
    if (week.weekIndex <= peakWeekIndex || week.volumeKm > taperRatio * peak.volumeKm) break;
    taper.unshift(week.weekIndex);
  }
  return taper;
}

export function inferPhases(
  plan: TrainingPlan,
  stats: readonly WeekStats[],
  peakWeekIndex: number | undefined,
  taperWeeks: readonly number[],
): PhaseAssignment[] {
  const declared = plan.weeks.filter((w) => w.phase !== undefined);
  if (declared.length > 0) {
    return declared.map((w) => ({ weekIndex: w.index, name: w.phase!, source: "declared" }));
  }
  if (peakWeekIndex === undefined) return [];

  const phases = new Map<number, PhaseName>();
  for (const week of stats) {
    if (week.isRaceWeek || taperWeeks.includes(week.weekIndex)) phases.set(week.weekIndex, "taper");
  }
  for (const week of stats) {
    const isPeakOrBefore = week.weekIndex === peakWeekIndex || week.weekIndex === peakWeekIndex - 1;
    if (!phases.has(week.weekIndex) && (isPeakOrBefore || week.weekIndex > peakWeekIndex)) {
      phases.set(week.weekIndex, "peak");
    }
  }
  const before = stats.filter((w) => !phases.has(w.weekIndex)).map((w) => w.weekIndex);
  const baseCount = Math.ceil(before.length / 3);
  before.forEach((weekIndex, i) => phases.set(weekIndex, i < baseCount ? "base" : "build"));

  return [...phases.entries()]
    .sort(([a], [b]) => a - b)
    .map(([weekIndex, name]) => ({ weekIndex, name, source: "inferred" }));
}

export function analyzePlan(plan: TrainingPlan, options: { taperRatio?: number } = {}): PlanAnalysis {
  const weeks = weeklyStats(plan);
  const peakWeekIndex = findPeakWeek(weeks);
  const taperWeeks = peakWeekIndex === undefined ? [] : detectTaper(weeks, peakWeekIndex, options.taperRatio);
  const series = weeks
    .filter((w) => w.longRunKm !== undefined)
    .map((w) => ({ weekIndex: w.weekIndex, km: w.longRunKm! }));
  const sessionsByType: Partial<Record<SessionType, number>> = {};
  for (const session of plan.weeks.flatMap((w) => w.sessions)) {
    sessionsByType[session.type] = (sessionsByType[session.type] ?? 0) + 1;
  }
  return {
    weeks,
    peakWeekIndex,
    peakVolumeKm: weeks.find((w) => w.weekIndex === peakWeekIndex)?.volumeKm,
    taperWeeks,
    longRuns: { series, peakKm: series.length > 0 ? Math.max(...series.map((s) => s.km)) : undefined },
    phases: inferPhases(plan, weeks, peakWeekIndex, taperWeeks),
    summary: {
      totalWeeks: plan.weeks.length,
      totalKm: round3(weeks.reduce((sum, w) => sum + w.volumeKm, 0)),
      sessionsByType,
      raceWeekIndex: weeks.find((w) => w.isRaceWeek)?.weekIndex,
    },
  };
}
