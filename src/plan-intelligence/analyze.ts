import { daysBetween } from "./dates.js";
import { round3 } from "./numbers.js";
import type { Session, SessionType, TrainingPlan, Week } from "./schema.js";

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
  return best?.weekIndex;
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

