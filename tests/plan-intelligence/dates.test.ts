import { describe, expect, it } from "vitest";
import { addDays, daysBetween, isIsoDate, isoWeekday, todayIso } from "../../src/plan-intelligence/dates.js";

describe("dates", () => {
  it("validates real calendar dates in YYYY-MM-DD format", () => {
    expect(isIsoDate("2027-01-11")).toBe(true);
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("2027-02-29")).toBe(false);
    expect(isIsoDate("2027-1-11")).toBe(false);
    expect(isIsoDate("11/01/2027")).toBe(false);
  });

  it("adds days across month and year boundaries", () => {
    expect(addDays("2027-01-11", 77)).toBe("2027-03-29");
    expect(addDays("2026-12-28", 6)).toBe("2027-01-03");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("returns weekday with Monday = 0 and Sunday = 6", () => {
    expect(isoWeekday("2027-01-11")).toBe(0);
    expect(isoWeekday("2027-04-04")).toBe(6);
  });

  it("computes signed day differences", () => {
    expect(daysBetween("2027-01-11", "2027-01-18")).toBe(7);
    expect(daysBetween("2027-01-18", "2027-01-11")).toBe(-7);
  });

  it("formats the local calendar date of a Date", () => {
    expect(todayIso(new Date(2027, 0, 5, 23, 30))).toBe("2027-01-05");
  });
});
