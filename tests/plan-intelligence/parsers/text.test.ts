import { describe, expect, it } from "vitest";
import { ParseErrors, type ParseIssue } from "../../../src/errors.js";
import { parsePace, parseQuantity, parseTextPlan } from "../../../src/plan-intelligence/parsers/text.js";

function parseIssues(text: string): ParseIssue[] {
  try {
    parseTextPlan(text);
  } catch (error) {
    expect(error).toBeInstanceOf(ParseErrors);
    return (error as ParseErrors).issues;
  }
  throw new Error("expected ParseErrors");
}

const EN = `
# Example
race: Milano Half 2027-04-04 goal 1:45:00
start: 2027-01-11

## Week 1 [base]
Mon: rest
Tue: easy 8km @5:45-6:05
Thu: intervals 10km 6x1km @4:50 rec 2min jog -- Warm-up and cool-down included
Sat: strides 5km 6x100m rec 60s walk
Sun: long 14km Z2
`;

describe("parseTextPlan", () => {
  it("parses headers, weeks and sessions", () => {
    const plan = parseTextPlan(EN);
    expect(plan.race).toEqual({ name: "Milano Half", date: "2027-04-04", distanceKm: 21.097, goalTimeSec: 6300 });
    expect(plan.startDate).toBe("2027-01-11");
    expect(plan.weeks).toHaveLength(1);
    const week = plan.weeks[0]!;
    expect(week.index).toBe(1);
    expect(week.phase).toBe("base");
    expect(week.sessions.map((s) => [s.date, s.type])).toEqual([
      ["2027-01-11", "rest"],
      ["2027-01-12", "easy"],
      ["2027-01-14", "intervals"],
      ["2027-01-16", "strides"],
      ["2027-01-17", "long"],
    ]);
  });

  it("parses targets, intervals, recovery and notes", () => {
    const [, easy, intervals, strides, long] = parseTextPlan(EN).weeks[0]!.sessions;
    expect(easy).toMatchObject({ distanceKm: 8, target: { paceSecPerKm: { min: 345, max: 365 } } });
    expect(intervals).toMatchObject({
      distanceKm: 10,
      notes: "Warm-up and cool-down included",
      intervals: [
        { reps: 6, work: { distanceKm: 1 }, target: { paceSecPerKm: { min: 290, max: 290 } }, recovery: { durationSec: 120, mode: "jog" } },
      ],
    });
    expect(intervals!.target).toBeUndefined();
    expect(strides).toMatchObject({ distanceKm: 5, intervals: [{ reps: 6, work: { distanceKm: 0.1 }, recovery: { durationSec: 60, mode: "walk" } }] });
    expect(long).toMatchObject({ distanceKm: 14, target: { hrZone: 2 } });
    expect(long!.sourceRef).toEqual({ line: 11, raw: "Sun: long 14km Z2" });
  });

  it("distinguishes session pace from per-rep pace", () => {
    const plan = parseTextPlan(`race: R 2027-01-24\nstart: 2027-01-11\n## Week 1\nThu: intervals 12km @5:30 6x1km @4:50`);
    const session = plan.weeks[0]!.sessions[0]!;
    expect(session.target).toEqual({ paceSecPerKm: { min: 330, max: 330 } });
    expect(session.intervals?.[0]?.target).toEqual({ paceSecPerKm: { min: 290, max: 290 } });
  });

  it("parses Italian keywords and headers", () => {
    const plan = parseTextPlan(`
gara: Mezza di Esempio 2027-04-04 obiettivo 1:50:00
inizio: 2027-01-11
## Settimana 1 [scarico]
Lun: riposo
Mar: corsa lenta 8km
Mer: medio 6km
Gio: ripetute 6x1km @4:50 rec 90s
Ven: ritmo gara 10km
Sab: allunghi 5km
Dom: lungo 1h30
`);
    expect(plan.race.name).toBe("Mezza di Esempio");
    expect(plan.race.goalTimeSec).toBe(6600);
    expect(plan.weeks[0]!.phase).toBe("taper");
    expect(plan.weeks[0]!.sessions.map((s) => s.type)).toEqual([
      "rest", "easy", "tempo", "intervals", "race_pace", "strides", "long",
    ]);
    expect(plan.weeks[0]!.sessions[6]!.durationSec).toBe(5400);
  });

  it("treats unlisted days as implicit rest (no session created)", () => {
    const plan = parseTextPlan(`race: R 2027-01-24\nstart: 2027-01-11\n## Week 1\nSun: long 14km`);
    expect(plan.weeks[0]!.sessions).toHaveLength(1);
  });

  it("ignores blank lines and comments, including inline comments", () => {
    const plan = parseTextPlan(`# header comment\nrace: R 2027-01-24\n\nstart: 2027-01-11 # monday\n## Week 1\nTue: easy 8km # easy day`);
    expect(plan.weeks[0]!.sessions[0]).toMatchObject({ type: "easy", distanceKm: 8 });
  });

  it("strips inline comments from week headers", () => {
    const plan = parseTextPlan(`race: R 2027-01-24\nstart: 2027-01-11\n## Week 1 [base] # note\nSun: long 14km`);
    expect(plan.weeks[0]).toMatchObject({ index: 1, phase: "base" });
  });

  it("collects all issues with line numbers instead of stopping at the first", () => {
    const issues = parseIssues(`race: R 2027-01-24\nstart: 2027-01-11\n## Week 1\nTue: easy 8km banana\nThu: fartlek 5km\nFoo: bar`);
    expect(issues.map((i) => i.line)).toEqual([4, 5, 6]);
    expect(issues[0]!.message).toContain("banana");
  });

  it("reports missing headers and weeks as file-level issues", () => {
    const messages = parseIssues("").map((i) => i.message);
    expect(messages).toEqual(["Missing 'race:' header", "Missing 'start:' header", "No week sections found ('## Week N')"]);
  });

  it("reports sessions before a week header and duplicate week headers", () => {
    const issues = parseIssues(`race: R 2027-01-24\nstart: 2027-01-11\nTue: easy 8km\n## Week 1\n## Week 1`);
    expect(issues.map((i) => [i.line, i.message])).toEqual([
      [3, "Session line before any week header"],
      [5, "Duplicate week header for week 1"],
    ]);
  });

  it("reports invalid dates, unknown phases and duplicate quantities", () => {
    const issues = parseIssues(`race: R 2027-02-30\nstart: 2027-01-11\n## Week 1 [fast]\n## Week 2\nTue: easy 8km 9km`);
    expect(issues.map((i) => i.line)).toEqual([1, 3, 5]);
  });

  it("reports out-of-range week numbers as parse issues", () => {
    const issues = parseIssues(`race: R 2027-01-24\nstart: 2027-01-11\n## Week 1\n## Week 20000000\nSun: long 14km`);
    expect(issues.map((i) => [i.line, i.message])).toEqual([[4, "Week number out of range (max 99)"]]);
  });

  it("does not report a missing race header when the header exists but is invalid", () => {
    const messages = parseIssues(`race: no date here\nstart: 2027-01-11\n## Week 1\nSun: long 14km`).map((i) => i.message);
    expect(messages).toEqual(["Race header must contain a date (YYYY-MM-DD)"]);
  });
});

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
