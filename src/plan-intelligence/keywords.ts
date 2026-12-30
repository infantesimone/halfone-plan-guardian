import type { SessionType } from "./schema.js";

const TYPE_KEYWORDS: ReadonlyArray<readonly [string, SessionType]> = [
  ["easy", "easy"],
  ["facile", "easy"],
  ["corsa lenta", "easy"],
  ["long", "long"],
  ["long run", "long"],
  ["lungo", "long"],
  ["lunghissimo", "long"],
  ["tempo", "tempo"],
  ["medio", "tempo"],
  ["intervals", "intervals"],
  ["repeats", "intervals"],
  ["ripetute", "intervals"],
  ["recovery", "recovery"],
  ["rigenerante", "recovery"],
  ["defaticante", "recovery"],
  ["race pace", "race_pace"],
  ["hm pace", "race_pace"],
  ["ritmo gara", "race_pace"],
  ["strides", "strides"],
  ["allunghi", "strides"],
  ["rest", "rest"],
  ["riposo", "rest"],
  ["cross", "cross"],
  ["cross training", "cross"],
  ["race", "race"],
  ["gara", "race"],
];

const BY_LENGTH = [...TYPE_KEYWORDS].sort((a, b) => b[0].length - a[0].length);

/** Longest-match lookup. `text` must be lower-case with single spaces. */
export function matchSessionType(text: string): { type: SessionType; keyword: string } | undefined {
  for (const [keyword, type] of BY_LENGTH) {
    if (text === keyword || text.startsWith(`${keyword} `)) return { type, keyword };
  }
  return undefined;
}
