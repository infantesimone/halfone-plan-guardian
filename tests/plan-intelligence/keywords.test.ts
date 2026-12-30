import { describe, expect, it } from "vitest";
import { DAY_KEYS, matchSessionType, PHASE_KEYWORDS } from "../../src/plan-intelligence/keywords.js";

describe("keywords", () => {
  it.each([
    ["race pace 8km", "race_pace", "race pace"],
    ["race", "race", "race"],
    ["long run 10km", "long", "long run"],
    ["long 10km", "long", "long"],
    ["cross training 40min", "cross", "cross training"],
    ["corsa lenta 6km", "easy", "corsa lenta"],
    ["lunghissimo 20km", "long", "lunghissimo"],
    ["hm pace 5km", "race_pace", "hm pace"],
    ["ritmo gara 6km", "race_pace", "ritmo gara"],
    ["ripetute 6x1km", "intervals", "ripetute"],
    ["riposo", "rest", "riposo"],
  ])("matches %s by longest keyword", (text, type, keyword) => {
    expect(matchSessionType(text)).toEqual({ type, keyword });
  });

  it("requires a word boundary after the keyword", () => {
    expect(matchSessionType("easygoing 5km")).toBeUndefined();
    expect(matchSessionType("fartlek 5km")).toBeUndefined();
  });

  it("maps English and Italian day keys to Monday-based offsets", () => {
    expect(DAY_KEYS.get("mon")).toBe(0);
    expect(DAY_KEYS.get("sun")).toBe(6);
    expect(DAY_KEYS.get("mar")).toBe(1);
    expect(DAY_KEYS.get("dom")).toBe(6);
  });

  it("maps Italian phase names", () => {
    expect(PHASE_KEYWORDS.get("scarico")).toBe("taper");
    expect(PHASE_KEYWORDS.get("costruzione")).toBe("build");
    expect(PHASE_KEYWORDS.get("picco")).toBe("peak");
  });
});
