import { describe, expect, it } from "vitest";
import { matchSessionType } from "../../src/plan-intelligence/keywords.js";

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
});
