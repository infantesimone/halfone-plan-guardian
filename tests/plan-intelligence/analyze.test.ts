import { describe, expect, it } from "vitest";
import {
  analyzePlan,
  detectTaper,
  findPeakWeek,
  inferPhases,
  sessionDistance,
  weeklyStats,
} from "../../src/plan-intelligence/analyze.js";
import { type DaySession, easyLong, GOOD_WEEKS, makeTestPlan, RACE_WEEK } from "../helpers.js";

describe("weeklyStats", () => {
  it("computes volume, long run, share and run days excluding the race", () => {
    const stats = weeklyStats(makeTestPlan([easyLong(20, 12), RACE_WEEK]));
    expect(stats[0]).toMatchObject({
      weekIndex: 1,
      volumeKm: 32,
      estimated: false,
      runDays: 2,
      restDays: 5,
      longRunKm: 12,
      longRunShare: 0.375,
      qualitySessions: 0,
      isRaceWeek: false,
    });
    expect(stats[1]).toMatchObject({ volumeKm: 6, runDays: 1, isRaceWeek: true, longRunKm: undefined });
  });

  it("estimates distance from interval work and counts unknown distances", () => {
    const stats = weeklyStats(
      makeTestPlan([
        [
          { day: 1, type: "intervals", intervals: [{ reps: 6, work: { distanceKm: 1 } }] },
          { day: 3, type: "easy", durationSec: 3000 },
          { day: 5, type: "cross", durationSec: 2400 },
        ],
      ]),
    );
    expect(stats[0]).toMatchObject({
      volumeKm: 6,
      estimated: true,
      unknownDistanceSessions: 1,
      plannedDurationSec: 3000,
      runDays: 2,
      restDays: 4,
      qualitySessions: 1,
    });
  });

  it("sessionDistance prefers the explicit total", () => {
    const plan = makeTestPlan([[{ day: 1, type: "intervals", distanceKm: 10, intervals: [{ reps: 6, work: { distanceKm: 1 } }] }]]);
    expect(sessionDistance(plan.weeks[0]!.sessions[0]!)).toEqual({ km: 10, estimated: false });
  });
});

describe("findPeakWeek / detectTaper", () => {
  it("finds the highest-volume non-race week (earliest on ties)", () => {
    const stats = weeklyStats(makeTestPlan([easyLong(20, 12), easyLong(22, 12), easyLong(22, 12), RACE_WEEK]));
    expect(findPeakWeek(stats)).toBe(2);
  });

  it("has no peak week when every volume is zero", () => {
    const byTime: DaySession[] = [{ day: 1, type: "easy", durationSec: 3000 }];
    expect(findPeakWeek(weeklyStats(makeTestPlan([byTime, byTime, RACE_WEEK])))).toBeUndefined();
  });

  it("detects taper weeks after the peak, excluding the race week", () => {
    const stats = weeklyStats(makeTestPlan(GOOD_WEEKS));
    expect(findPeakWeek(stats)).toBe(6);
    expect(detectTaper(stats, 6)).toEqual([7]);
  });

  it("returns no taper when the last pre-race week is near peak volume", () => {
    const stats = weeklyStats(makeTestPlan([easyLong(20, 12), easyLong(22, 13), easyLong(21, 13), RACE_WEEK]));
    expect(detectTaper(stats, findPeakWeek(stats)!)).toEqual([]);
  });

  it("caps taper detection at 3 weeks", () => {
    const stats = weeklyStats(
      makeTestPlan([easyLong(30, 18), easyLong(25, 14), easyLong(24, 13), easyLong(23, 12), easyLong(22, 12), RACE_WEEK]),
    );
    expect(detectTaper(stats, 1)).toEqual([3, 4, 5]);
  });
});

describe("inferPhases", () => {
  it("infers base/build/peak/taper when no phases are declared", () => {
    const plan = makeTestPlan(GOOD_WEEKS);
    const stats = weeklyStats(plan);
    const phases = inferPhases(plan, stats, 6, [7]);
    expect(phases.map((p) => [p.weekIndex, p.name, p.source])).toEqual([
      [1, "base", "inferred"],
      [2, "base", "inferred"],
      [3, "build", "inferred"],
      [4, "build", "inferred"],
      [5, "peak", "inferred"],
      [6, "peak", "inferred"],
      [7, "taper", "inferred"],
      [8, "taper", "inferred"],
    ]);
  });

  it("returns only declared phases when any week declares one", () => {
    const plan = makeTestPlan(GOOD_WEEKS, { phases: ["base"] });
    expect(inferPhases(plan, weeklyStats(plan), 6, [7])).toEqual([{ weekIndex: 1, name: "base", source: "declared" }]);
  });
});

describe("analyzePlan", () => {
  it("summarizes the plan", () => {
    const analysis = analyzePlan(makeTestPlan(GOOD_WEEKS));
    expect(analysis.peakWeekIndex).toBe(6);
    expect(analysis.peakVolumeKm).toBe(43);
    expect(analysis.taperWeeks).toEqual([7]);
    expect(analysis.longRuns.peakKm).toBe(17);
    expect(analysis.longRuns.series).toHaveLength(7);
    expect(analysis.summary).toMatchObject({
      totalWeeks: 8,
      totalKm: 264,
      raceWeekIndex: 8,
      sessionsByType: { easy: 8, long: 7, race: 1 },
    });
  });

  it("infers no peak, taper or phases without distance data", () => {
    const byTime: DaySession[] = [{ day: 1, type: "easy", durationSec: 3000 }];
    const analysis = analyzePlan(makeTestPlan([byTime, byTime, [{ day: 1, type: "easy", durationSec: 1800 }]]));
    expect(analysis.peakWeekIndex).toBeUndefined();
    expect(analysis.taperWeeks).toEqual([]);
    expect(analysis.phases).toEqual([]);
  });

  it("honours a custom taper ratio", () => {
    expect(analyzePlan(makeTestPlan(GOOD_WEEKS), { taperRatio: 0.7 }).taperWeeks).toEqual([]);
  });
});
