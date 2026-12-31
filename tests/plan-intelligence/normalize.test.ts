import { describe, expect, it } from "vitest";
import { normalizePlan } from "../../src/plan-intelligence/normalize.js";
import { buildInput, START } from "../helpers.js";

describe("normalizePlan", () => {
  it("computes week start dates from the plan start", () => {
    const plan = normalizePlan(buildInput([[], [], []]), "structured");
    expect(plan.weeks.map((w) => w.startDate)).toEqual(["2027-01-11", "2027-01-18", "2027-01-25"]);
  });

  it("sorts sessions by date (stable) and assigns deterministic ids", () => {
    const plan = normalizePlan(
      buildInput([
        [
          { day: 6, type: "long", distanceKm: 14 },
          { day: 1, type: "easy", distanceKm: 8 },
          { day: 1, type: "strides", distanceKm: 2 },
        ],
      ]),
      "structured",
    );
    expect(plan.weeks[0]!.sessions.map((s) => [s.id, s.type])).toEqual([
      ["2027-01-12-1", "easy"],
      ["2027-01-12-2", "strides"],
      ["2027-01-17-1", "long"],
    ]);
  });

  it("sets provenance from origin", () => {
    expect(normalizePlan(buildInput([[]]), "structured")).toMatchObject({ origin: "structured", confirmedByAthlete: true });
    expect(normalizePlan(buildInput([[]]), "ai")).toMatchObject({ origin: "ai", confirmedByAthlete: false });
  });

  it("rounds distances to 3 decimals", () => {
    const plan = normalizePlan(
      buildInput([[{ day: 1, type: "intervals", distanceKm: 0.1 + 0.2, intervals: [{ reps: 3, work: { distanceKm: 0.1 + 0.2 } }] }]]),
      "structured",
    );
    const session = plan.weeks[0]!.sessions[0]!;
    expect(session.distanceKm).toBe(0.3);
    expect(session.intervals?.[0]?.work.distanceKm).toBe(0.3);
  });

  it("keeps declared phases and never infers", () => {
    const plan = normalizePlan(buildInput([[], []], { phases: ["base", undefined] }), "structured");
    expect(plan.weeks.map((w) => w.phase)).toEqual(["base", undefined]);
    expect(plan.startDate).toBe(START);
  });
});
