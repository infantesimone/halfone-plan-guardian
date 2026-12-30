import { describe, expect, it } from "vitest";
import { parsePace, parseQuantity } from "../../../src/plan-intelligence/parsers/text.js";

describe("parseQuantity", () => {
  it.each([
    ["14km", { distanceKm: 14 }],
    ["12,5km", { distanceKm: 12.5 }],
    ["21.097km", { distanceKm: 21.097 }],
    ["400m", { distanceKm: 0.4 }],
    ["50min", { durationSec: 3000 }],
    ["90s", { durationSec: 90 }],
    ["1h10", { durationSec: 4200 }],
    ["1h", { durationSec: 3600 }],
  ])("parses %s", (token, expected) => {
    expect(parseQuantity(token)).toEqual(expected);
  });

  it("rejects colon formats and unknown units", () => {
    expect(parseQuantity("5:00")).toBeUndefined();
    expect(parseQuantity("10mi")).toBeUndefined();
  });
});

describe("parsePace", () => {
  it("parses single paces and ranges in min/km", () => {
    expect(parsePace("@4:50")).toEqual({ min: 290, max: 290 });
    expect(parsePace("@5:45-6:05")).toEqual({ min: 345, max: 365 });
    expect(parsePace("@5:75")).toBeUndefined();
    expect(parsePace("4:50")).toBeUndefined();
  });
});
