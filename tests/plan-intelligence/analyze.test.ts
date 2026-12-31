import { describe, expect, it } from "vitest";
import {
  detectTaper,
  findPeakWeek,
  sessionDistance,
  weeklyStats,
} from "../../src/plan-intelligence/analyze.js";
import { easyLong, GOOD_WEEKS, makeTestPlan, RACE_WEEK } from "../helpers.js";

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
