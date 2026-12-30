import { describe, expect, it } from "vitest";
import { SchemaError } from "../../src/errors.js";
import { HALF_MARATHON_KM, parsePlanInput, TrainingPlan } from "../../src/plan-intelligence/schema.js";

function validInput(): Record<string, unknown> {
  return {
    schemaVersion: 1,
    race: { name: "Test Half", date: "2027-01-24", distanceKm: HALF_MARATHON_KM, goalTimeSec: 6300 },
    startDate: "2027-01-11",
    weeks: [
      {
        index: 1,
        phase: "base",
        sessions: [
          { date: "2027-01-12", type: "easy", distanceKm: 8, target: { paceSecPerKm: { min: 345, max: 365 } } },
          {
            date: "2027-01-14",
            type: "intervals",
            distanceKm: 10,
            intervals: [
              {
                reps: 6,
                work: { distanceKm: 1 },
                target: { paceSecPerKm: { min: 290, max: 290 } },
                recovery: { durationSec: 120, mode: "jog" },
              },
            ],
          },
        ],
      },
    ],
  };
}

function expectSchemaError(data: unknown): SchemaError {
  try {
    parsePlanInput(data);
  } catch (error) {
    expect(error).toBeInstanceOf(SchemaError);
    return error as SchemaError;
  }
  throw new Error("expected SchemaError");
}

describe("PlanInput schema", () => {
  it("accepts a valid plan input", () => {
    const plan = parsePlanInput(validInput());
    expect(plan.weeks[0]?.sessions).toHaveLength(2);
  });

  it("rejects any race distance other than a half marathon", () => {
    const input = validInput();
    (input.race as Record<string, unknown>).distanceKm = 42.195;
    const error = expectSchemaError(input);
    expect(error.zodIssues.map((i) => i.path)).toContain("race.distanceKm");
  });

  it("rejects provenance fields in input (origin, confirmedByAthlete)", () => {
    expectSchemaError({ ...validInput(), origin: "structured" });
    expectSchemaError({ ...validInput(), confirmedByAthlete: true });
  });

  it("rejects invalid calendar dates and unknown session types", () => {
    const badDate = validInput();
    (badDate as { startDate: string }).startDate = "2027-02-30";
    expect(expectSchemaError(badDate).zodIssues[0]?.path).toBe("startDate");

    const badType = validInput();
    const weeks = badType.weeks as { sessions: { type: string }[] }[];
    weeks[0]!.sessions[0]!.type = "fartlek";
    expectSchemaError(badType);
  });

  it("does not enforce numeric ranges (left to validation)", () => {
    const input = validInput();
    const weeks = input.weeks as { sessions: { distanceKm: number }[] }[];
    weeks[0]!.sessions[0]!.distanceKm = -5;
    expect(() => parsePlanInput(input)).not.toThrow();
  });

  it("TrainingPlan requires importer-set provenance", () => {
    const result = TrainingPlan.safeParse(validInput());
    expect(result.success).toBe(false);
  });
});
