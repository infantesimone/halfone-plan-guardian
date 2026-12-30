import { describe, expect, it } from "vitest";
import { ParseErrors, SchemaError } from "../../../src/errors.js";
import { parseJsonPlan } from "../../../src/plan-intelligence/parsers/json.js";

const VALID = JSON.stringify({
  schemaVersion: 1,
  race: { name: "R", date: "2027-01-24", distanceKm: 21.097 },
  startDate: "2027-01-11",
  weeks: [{ index: 1, sessions: [{ date: "2027-01-12", type: "easy", distanceKm: 8 }] }],
});

describe("parseJsonPlan", () => {
  it("parses canonical JSON", () => {
    expect(parseJsonPlan(VALID).weeks[0]!.sessions[0]!.type).toBe("easy");
  });

  it("throws ParseErrors on malformed JSON", () => {
    expect(() => parseJsonPlan("{ not json")).toThrow(ParseErrors);
  });

  it("throws SchemaError when the shape is wrong", () => {
    expect(() => parseJsonPlan(JSON.stringify({ schemaVersion: 2 }))).toThrow(SchemaError);
  });
});
