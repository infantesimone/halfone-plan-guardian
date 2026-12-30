import { round3 } from "../numbers.js";
import type { PaceRange } from "../schema.js";

interface Quantity {
  distanceKm?: number;
  durationSec?: number;
}

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
const KM = new RegExp(`^${NUM}km$`);
const METRES = new RegExp(`^${NUM}m$`);
const MINUTES = new RegExp(`^${NUM}min$`);
const SECONDS = /^(\d+)s$/;
const HOURS = /^(\d+)h(\d{2})?$/;
const PACE = /^@(\d{1,2}):([0-5]\d)(?:-(\d{1,2}):([0-5]\d))?$/;

const toNumber = (text: string) => Number(text.replace(",", "."));

export function parseQuantity(token: string): Quantity | undefined {
  const t = token.toLowerCase();
  let m = KM.exec(t);
  if (m) return { distanceKm: round3(toNumber(m[1]!)) };
  m = METRES.exec(t);
  if (m) return { distanceKm: round3(toNumber(m[1]!) / 1000) };
  m = MINUTES.exec(t);
  if (m) return { durationSec: Math.round(toNumber(m[1]!) * 60) };
  m = SECONDS.exec(t);
  if (m) return { durationSec: Number(m[1]) };
  m = HOURS.exec(t);
  if (m) return { durationSec: Number(m[1]) * 3600 + Number(m[2] ?? 0) * 60 };
  return undefined;
}

export function parsePace(token: string): PaceRange | undefined {
  const m = PACE.exec(token);
  if (!m) return undefined;
  const min = Number(m[1]) * 60 + Number(m[2]);
  const max = m[3] !== undefined ? Number(m[3]) * 60 + Number(m[4]) : min;
  return { min, max };
}
