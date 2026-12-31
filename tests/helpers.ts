import { addDays } from "../src/plan-intelligence/dates.js";
import { normalizePlan } from "../src/plan-intelligence/normalize.js";
import {
  HALF_MARATHON_KM,
  type PhaseName,
  type PlanInput,
  type PlanOrigin,
  type SessionInput,
  type TrainingPlan,
} from "../src/plan-intelligence/schema.js";

export const START = "2027-01-11";

export type DaySession = Omit<SessionInput, "date"> & { day: number };

export interface TestPlanOptions {
  start?: string;
  raceDate?: string;
  phases?: (PhaseName | undefined)[];
  origin?: PlanOrigin;
}

export function buildInput(weeks: DaySession[][], options: TestPlanOptions = {}): PlanInput {
  const start = options.start ?? START;
  return {
    schemaVersion: 1,
    race: { name: "Test Half", date: options.raceDate ?? addDays(start, weeks.length * 7 - 1), distanceKm: HALF_MARATHON_KM },
    startDate: start,
    weeks: weeks.map((sessions, i) => {
      const phase = options.phases?.[i];
      return {
        index: i + 1,
        ...(phase ? { phase } : {}),
        sessions: sessions.map(({ day, ...session }) => ({ date: addDays(start, i * 7 + day), ...session })),
      };
    }),
  };
}

export function makeTestPlan(weeks: DaySession[][], options: TestPlanOptions = {}): TrainingPlan {
  return normalizePlan(buildInput(weeks, options), options.origin ?? "structured");
}

/** Tuesday easy run + Sunday long run. */
export function easyLong(easyKm: number, longKm: number): DaySession[] {
  return [
    { day: 1, type: "easy", distanceKm: easyKm },
    { day: 6, type: "long", distanceKm: longKm },
  ];
}

/** Race week: one easy run; the race session is auto-inserted on Sunday by normalization. */
export const RACE_WEEK: DaySession[] = [{ day: 1, type: "easy", distanceKm: 6 }];

/**
 * A plan that produces zero validation issues:
 * volumes 32, 34, 36, 38, 41, 43 (peak, week 6), 34 (taper, week 7), race week 8.
 */
export const GOOD_WEEKS: DaySession[][] = [
  easyLong(20, 12),
  easyLong(21, 13),
  easyLong(22, 14),
  easyLong(23, 15),
  easyLong(25, 16),
  easyLong(26, 17),
  easyLong(22, 12),
  RACE_WEEK,
];
