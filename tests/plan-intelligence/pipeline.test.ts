import { describe, expect, it } from "vitest";
import { ParseErrors, SchemaError } from "../../src/errors.js";
import { buildPlan, evaluatePlan } from "../../src/plan-intelligence/pipeline.js";

const TEXT = `race: Test Half 2027-01-24\nstart: 2027-01-11\n## Week 1\nTue: easy 8km\nSun: long 14km\n## Week 2\nTue: easy 6km`;

describe("pipeline", () => {
  it("builds, analyzes and validates a text plan", () => {
    const result = buildPlan(TEXT, "text", { origin: "structured" });
    expect(result.plan.origin).toBe("structured");
    expect(result.plan.weeks[1]!.sessions.at(-1)!.type).toBe("race");
    expect(result.analysis.summary.totalWeeks).toBe(2);
    expect(result.issues.map((i) => i.code)).toContain("LONG_RUN_PEAK_LOW");
  });

  it("builds a JSON plan with AI origin", () => {
    const json = JSON.stringify(buildPlanInputFromText());
    const result = buildPlan(json, "json", { origin: "ai" });
    expect(result.plan.confirmedByAthlete).toBe(false);
    expect(result.issues.map((i) => i.code)).toContain("AI_UNCONFIRMED");
  });

  it("propagates parse and schema errors", () => {
    expect(() => buildPlan("nonsense", "text", { origin: "structured" })).toThrow(ParseErrors);
    expect(() => buildPlan("{}", "json", { origin: "structured" })).toThrow(SchemaError);
  });

  it("passes today and config to validation", () => {
    const { plan } = buildPlan(TEXT, "text", { origin: "structured" });
    expect(evaluatePlan(plan, { today: "2030-01-01" }).issues.map((i) => i.code)).toContain("RACE_DATE_IN_PAST");
    expect(evaluatePlan(plan, { config: { longRunMinKm: 10 } }).issues.map((i) => i.code)).not.toContain("LONG_RUN_PEAK_LOW");
    expect(evaluatePlan(plan, { config: { longRunMinKm: undefined } }).issues.map((i) => i.code)).toContain("LONG_RUN_PEAK_LOW");
  });
});

function buildPlanInputFromText() {
  return {
    schemaVersion: 1,
    race: { name: "Test Half", date: "2027-01-24", distanceKm: 21.097 },
    startDate: "2027-01-11",
    weeks: [
      { index: 1, sessions: [{ date: "2027-01-12", type: "easy", distanceKm: 8 }] },
      { index: 2, sessions: [{ date: "2027-01-19", type: "easy", distanceKm: 6 }] },
    ],
  };
}
