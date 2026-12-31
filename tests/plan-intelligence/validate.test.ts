import { describe, expect, it } from "vitest";
import { analyzePlan } from "../../src/plan-intelligence/analyze.js";
import { addDays } from "../../src/plan-intelligence/dates.js";
import type { IssueCode } from "../../src/plan-intelligence/issues.js";
import type { TrainingPlan } from "../../src/plan-intelligence/schema.js";
import { validatePlan, type ValidationConfig } from "../../src/plan-intelligence/validate.js";
import { type DaySession, easyLong, GOOD_WEEKS, makeTestPlan, RACE_WEEK, START, type TestPlanOptions } from "../helpers.js";

function issuesOf(plan: TrainingPlan, config: Partial<ValidationConfig> = {}, today?: string) {
  return validatePlan(plan, analyzePlan(plan), config, today);
}
function codesOf(plan: TrainingPlan, config: Partial<ValidationConfig> = {}, today?: string): IssueCode[] {
  return issuesOf(plan, config, today).map((i) => i.code);
}
function codes(weeks: DaySession[][], options: TestPlanOptions = {}): IssueCode[] {
  return codesOf(makeTestPlan(weeks, options));
}
function good(): TrainingPlan {
  return makeTestPlan(GOOD_WEEKS);
}

describe("validatePlan — baseline", () => {
  it("reports nothing for a well-formed plan", () => {
    expect(issuesOf(good())).toEqual([]);
  });
});

describe("validatePlan — errors", () => {
  it("NO_SESSIONS", () => {
    expect(codes([[{ day: 0, type: "rest" }]])).toContain("NO_SESSIONS");
  });

  it("START_NOT_MONDAY", () => {
    expect(codes(GOOD_WEEKS, { start: "2027-01-12" })).toContain("START_NOT_MONDAY");
  });

  it("START_AFTER_RACE", () => {
    const plan = good();
    plan.race.date = "2027-01-01";
    expect(codesOf(plan)).toContain("START_AFTER_RACE");
  });

  it("WEEK_INDEX_INVALID", () => {
    const plan = good();
    plan.weeks[2]!.index = 9;
    expect(codesOf(plan)).toContain("WEEK_INDEX_INVALID");
  });

  it("SESSION_OUTSIDE_WEEK", () => {
    const plan = good();
    plan.weeks[0]!.sessions[0]!.date = addDays(START, 10);
    expect(codesOf(plan)).toContain("SESSION_OUTSIDE_WEEK");
  });

  it("SESSION_AFTER_RACE", () => {
    const plan = good();
    plan.weeks.at(-1)!.sessions.push({ id: "x", date: addDays(plan.race.date, 1), type: "easy", distanceKm: 5 });
    expect(codesOf(plan)).toContain("SESSION_AFTER_RACE");
  });

  it("RACE_OUTSIDE_PLAN when race day is not in the last week", () => {
    expect(codes(GOOD_WEEKS, { raceDate: addDays(START, 8 * 7 + 6) })).toContain("RACE_OUTSIDE_PLAN");
    expect(codes([...GOOD_WEEKS, []])).not.toContain("RACE_OUTSIDE_PLAN");
    expect(codes([...GOOD_WEEKS, []], { raceDate: addDays(START, 8 * 7 - 1) })).toContain("RACE_OUTSIDE_PLAN");
  });

  it("RACE_SESSION_INVALID for duplicates or wrong date", () => {
    const duplicate = good();
    duplicate.weeks.at(-1)!.sessions.push({ id: "x", date: duplicate.race.date, type: "race" });
    expect(codesOf(duplicate)).toContain("RACE_SESSION_INVALID");

    const wrongDay = makeTestPlan([...GOOD_WEEKS.slice(0, 7), [{ day: 5, type: "race" }]]);
    expect(codesOf(wrongDay)).toContain("RACE_SESSION_INVALID");
  });

  it("DUPLICATE_DAY ignores rest sessions", () => {
    expect(codes([[{ day: 1, type: "easy", distanceKm: 8 }, { day: 1, type: "strides", distanceKm: 2 }]])).toContain("DUPLICATE_DAY");
    expect(codes([[{ day: 1, type: "easy", distanceKm: 8 }, { day: 1, type: "rest" }]])).not.toContain("DUPLICATE_DAY");
  });

  it("PACE_OUT_OF_RANGE and PACE_RANGE_INVERTED (session and per-rep targets)", () => {
    expect(codes([[{ day: 1, type: "easy", distanceKm: 8, target: { paceSecPerKm: { min: 100, max: 120 } } }]])).toContain(
      "PACE_OUT_OF_RANGE",
    );
    expect(
      codes([[{ day: 1, type: "intervals", distanceKm: 8, intervals: [{ reps: 4, work: { distanceKm: 1 }, target: { paceSecPerKm: { min: 700, max: 700 } } }] }]]),
    ).toContain("PACE_OUT_OF_RANGE");
    expect(codes([[{ day: 1, type: "easy", distanceKm: 8, target: { paceSecPerKm: { min: 360, max: 300 } } }]])).toContain(
      "PACE_RANGE_INVERTED",
    );
  });

  it("NON_POSITIVE_QUANTITY for distances, durations and reps", () => {
    expect(codes([[{ day: 1, type: "easy", distanceKm: 0 }]])).toContain("NON_POSITIVE_QUANTITY");
    expect(codes([[{ day: 1, type: "easy", durationSec: -60 }]])).toContain("NON_POSITIVE_QUANTITY");
    expect(codes([[{ day: 1, type: "intervals", distanceKm: 8, intervals: [{ reps: 0, work: { distanceKm: 1 } }] }]])).toContain(
      "NON_POSITIVE_QUANTITY",
    );
  });

  it("errors carry severity 'error' and session context", () => {
    const issue = issuesOf(makeTestPlan([[{ day: 1, type: "easy", distanceKm: 0 }]])).find((i) => i.code === "NON_POSITIVE_QUANTITY")!;
    expect(issue).toMatchObject({ severity: "error", weekIndex: 1, sessionId: "2027-01-12-1" });
  });
});

describe("validatePlan — warnings", () => {
  it("VOLUME_JUMP against the max of the previous 3 weeks, above the floor", () => {
    expect(codes([easyLong(20, 12), easyLong(26, 14), RACE_WEEK])).toContain("VOLUME_JUMP");
    expect(codes([easyLong(5, 3), easyLong(8, 4), RACE_WEEK])).not.toContain("VOLUME_JUMP");
    // 32 → 34 → 26 (recovery) → 36: baseline is max(32, 34, 26) = 34, limit 37.4.
    expect(codes([easyLong(20, 12), easyLong(21, 13), easyLong(16, 10), easyLong(22, 14), RACE_WEEK])).not.toContain("VOLUME_JUMP");
  });

  it("VOLUME_JUMP respects config overrides", () => {
    const plan = makeTestPlan([easyLong(20, 12), easyLong(26, 14), RACE_WEEK]);
    expect(codesOf(plan, { volumeJumpRatio: 1.5 })).not.toContain("VOLUME_JUMP");
  });

  it("LONG_RUN_MISSING skips the peak rules", () => {
    const result = codes([[{ day: 1, type: "easy", distanceKm: 8 }], RACE_WEEK]);
    expect(result).toContain("LONG_RUN_MISSING");
    expect(result).not.toContain("LONG_RUN_PEAK_LOW");
  });

  it("LONG_RUN_MISSING is not raised for duration-only long runs, and peak rules are skipped", () => {
    const longByTime = (easyKm: number): DaySession[] => [
      { day: 1, type: "easy", distanceKm: easyKm },
      { day: 6, type: "long", durationSec: 5400 },
    ];
    const result = codes([longByTime(10), longByTime(11), RACE_WEEK]);
    expect(result).not.toContain("LONG_RUN_MISSING");
    expect(result).not.toContain("LONG_RUN_PEAK_LOW");
    expect(result).not.toContain("LONG_RUN_PEAK_HIGH");
    expect(result).toContain("UNKNOWN_DISTANCE");
  });

  it("LONG_RUN_PEAK_LOW and LONG_RUN_PEAK_HIGH", () => {
    expect(codes([easyLong(20, 12), RACE_WEEK])).toContain("LONG_RUN_PEAK_LOW");
    expect(codes([easyLong(45, 26), RACE_WEEK])).toContain("LONG_RUN_PEAK_HIGH");
  });

  it("ignores explicit undefined config overrides", () => {
    expect(codesOf(makeTestPlan([easyLong(20, 12), RACE_WEEK]), { longRunMinKm: undefined })).toContain("LONG_RUN_PEAK_LOW");
  });

  it("LONG_RUN_SHARE_HIGH", () => {
    expect(codes([easyLong(10, 16), RACE_WEEK])).toContain("LONG_RUN_SHARE_HIGH");
  });

  it("NO_TAPER", () => {
    expect(codes([easyLong(20, 16), easyLong(21, 16), RACE_WEEK])).toContain("NO_TAPER");
  });

  it("NO_TAPER is skipped when there is no peak week (no distance data)", () => {
    const byTime: DaySession[] = [{ day: 1, type: "easy", durationSec: 3000 }];
    expect(codes([byTime, byTime, RACE_WEEK])).not.toContain("NO_TAPER");
  });

  it("NO_REST_DAY", () => {
    const everyDay = [0, 1, 2, 3, 4, 5, 6].map((day): DaySession => ({ day, type: "easy", distanceKm: 5 }));
    expect(codes([everyDay, RACE_WEEK])).toContain("NO_REST_DAY");
  });

  it("PHASES_PARTIAL", () => {
    const issues = issuesOf(makeTestPlan(GOOD_WEEKS, { phases: ["base"] })).filter((i) => i.code === "PHASES_PARTIAL");
    expect(issues).toHaveLength(7);
  });

  it("UNKNOWN_DISTANCE for running sessions only", () => {
    expect(codes([[{ day: 1, type: "easy", durationSec: 3000 }], RACE_WEEK])).toContain("UNKNOWN_DISTANCE");
    expect(codes([[{ day: 1, type: "cross", durationSec: 3000 }], RACE_WEEK])).not.toContain("UNKNOWN_DISTANCE");
  });

  it("TOTAL_BELOW_INTERVALS", () => {
    expect(
      codes([[{ day: 1, type: "intervals", distanceKm: 2, intervals: [{ reps: 6, work: { distanceKm: 1 } }] }], RACE_WEEK]),
    ).toContain("TOTAL_BELOW_INTERVALS");
  });

  it("AI_UNCONFIRMED", () => {
    expect(codes(GOOD_WEEKS, { origin: "ai" })).toEqual(["AI_UNCONFIRMED"]);
  });

  it("RACE_DATE_IN_PAST only when today is provided", () => {
    expect(codesOf(good(), {}, "2030-01-01")).toEqual(["RACE_DATE_IN_PAST"]);
    expect(codesOf(good(), {}, "2027-01-01")).toEqual([]);
    expect(codesOf(good())).toEqual([]);
  });

  it("warnings carry severity 'warning'", () => {
    const issue = issuesOf(makeTestPlan(GOOD_WEEKS, { origin: "ai" }))[0]!;
    expect(issue.severity).toBe("warning");
  });
});
