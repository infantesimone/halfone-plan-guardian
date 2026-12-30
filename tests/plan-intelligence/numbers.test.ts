import { describe, expect, it } from "vitest";
import { formatDuration, formatPace, round3 } from "../../src/plan-intelligence/numbers.js";

describe("numbers", () => {
  it("rounds to 3 decimals", () => {
    expect(round3(0.1 + 0.2)).toBe(0.3);
    expect(round3(21.0974)).toBe(21.097);
  });

  it("formats pace in m:ss", () => {
    expect(formatPace(345)).toBe("5:45");
    expect(formatPace(359.6)).toBe("6:00");
  });

  it("formats durations in h:mm:ss", () => {
    expect(formatDuration(6300)).toBe("1:45:00");
    expect(formatDuration(59)).toBe("0:00:59");
  });
});
