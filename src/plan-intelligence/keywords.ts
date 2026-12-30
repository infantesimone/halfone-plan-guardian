import type { PhaseName, RecoveryMode, SessionType } from "./schema.js";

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

export const DAY_KEYS: ReadonlyMap<string, number> = new Map([
  ["mon", 0], ["tue", 1], ["wed", 2], ["thu", 3], ["fri", 4], ["sat", 5], ["sun", 6],
  ["lun", 0], ["mar", 1], ["mer", 2], ["gio", 3], ["ven", 4], ["sab", 5], ["dom", 6],
]);

export const PHASE_KEYWORDS: ReadonlyMap<string, PhaseName> = new Map([
  ["base", "base"],
  ["build", "build"],
  ["costruzione", "build"],
  ["sviluppo", "build"],
  ["peak", "peak"],
  ["picco", "peak"],
  ["taper", "taper"],
  ["scarico", "taper"],
]);

export const RACE_HEADER_KEYS: ReadonlySet<string> = new Set(["race", "gara"]);
export const START_HEADER_KEYS: ReadonlySet<string> = new Set(["start", "inizio"]);
export const WEEK_KEYS: ReadonlySet<string> = new Set(["week", "settimana"]);
export const GOAL_KEYS: ReadonlySet<string> = new Set(["goal", "obiettivo"]);
export const RECOVERY_MODES: ReadonlyMap<string, RecoveryMode> = new Map([
  ["jog", "jog"],
  ["walk", "walk"],
  ["rest", "rest"],
]);
