import { ParseErrors, type ParseIssue } from "../../errors.js";
import { addDays, isIsoDate } from "../dates.js";
import {
  DAY_KEYS,
  GOAL_KEYS,
  matchSessionType,
  PHASE_KEYWORDS,
  RACE_HEADER_KEYS,
  RECOVERY_MODES,
  START_HEADER_KEYS,
  WEEK_KEYS,
} from "../keywords.js";
import { round3 } from "../numbers.js";
import {
  HALF_MARATHON_KM,
  type IntervalBlock,
  type PaceRange,
  type PhaseName,
  type PlanInput,
  type Race,
  type SessionInput,
  type Target,
} from "../schema.js";

interface Quantity {
  distanceKm?: number;
  durationSec?: number;
}

type SessionBody = Omit<SessionInput, "date" | "sourceRef">;
type Report = (message: string, token?: string) => void;

interface PendingSession {
  weekIndex: number;
  dayOffset: number;
  body: SessionBody;
  sourceRef: { line: number; raw: string };
}

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
const KM = new RegExp(`^${NUM}km$`);
const METRES = new RegExp(`^${NUM}m$`);
const MINUTES = new RegExp(`^${NUM}min$`);
const SECONDS = /^(\d+)s$/;
const HOURS = /^(\d+)h(\d{2})?$/;
const PACE = /^@(\d{1,2}):([0-5]\d)(?:-(\d{1,2}):([0-5]\d))?$/;

const MAX_WEEK_INDEX = 99;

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

function stripComment(line: string): string {
  const heading = line.trimStart().startsWith("##") ? line.indexOf("##") + 2 : 0;
  const hash = line.indexOf("#", heading);
  return hash >= 0 ? line.slice(0, hash) : line;
}

function parseRaceHeader(value: string, report: Report): Race | undefined {
  const dateMatch = /\d{4}-\d{2}-\d{2}/.exec(value);
  if (!dateMatch) {
    report("Race header must contain a date (YYYY-MM-DD)");
    return undefined;
  }
  const date = dateMatch[0];
  const name = value.slice(0, dateMatch.index).trim();
  const rest = value.slice(dateMatch.index + date.length).trim();
  let ok = true;
  if (!name) {
    report("Race header must contain a race name before the date");
    ok = false;
  }
  if (!isIsoDate(date)) {
    report(`Invalid race date '${date}'`, date);
    ok = false;
  }
  let goalTimeSec: number | undefined;
  if (rest) {
    const goal = /^([a-z]+)\s+(\d+):([0-5]\d):([0-5]\d)$/i.exec(rest);
    if (!goal || !GOAL_KEYS.has(goal[1]!.toLowerCase())) {
      report(`Unrecognized text after race date: '${rest}'`, rest);
      ok = false;
    } else {
      goalTimeSec = Number(goal[2]) * 3600 + Number(goal[3]) * 60 + Number(goal[4]);
    }
  }
  if (!ok) return undefined;
  return { name, date, distanceKm: HALF_MARATHON_KM, ...(goalTimeSec !== undefined ? { goalTimeSec } : {}) };
}

function parseSessionBody(body: string, report: Report): SessionBody | undefined {
  let main = body;
  let notes: string | undefined;
  const sep = body.indexOf("--");
  if (sep >= 0) {
    notes = body.slice(sep + 2).trim() || undefined;
    main = body.slice(0, sep);
  }
  const lower = main.trim().toLowerCase().replace(/\s+/g, " ");
  const match = matchSessionType(lower);
  if (!match) {
    const first = lower.split(" ")[0] ?? "";
    report(`Unknown session type '${first}'`, first);
    return undefined;
  }

  const tokens = lower.slice(match.keyword.length).trim().split(" ").filter(Boolean);
  const target: Target = {};
  const intervals: IntervalBlock[] = [];
  let distanceKm: number | undefined;
  let durationSec: number | undefined;
  let ok = true;
  const fail = (message: string, token: string) => {
    report(message, token);
    ok = false;
  };

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;

    const rep = /^(\d+)x(.+)$/.exec(token);
    if (rep) {
      const work = parseQuantity(rep[2]!);
      if (!work) {
        fail(`Invalid interval '${token}' (expected e.g. 6x1km, 8x400m, 5x3min)`, token);
        continue;
      }
      const block: IntervalBlock = { reps: Number(rep[1]), work };
      const next = tokens[i + 1];
      if (next?.startsWith("@")) {
        i++;
        const pace = parsePace(next);
        if (pace) block.target = { paceSecPerKm: pace };
        else fail(`Invalid pace '${next}' (expected @m:ss or @m:ss-m:ss)`, next);
      }
      if (tokens[i + 1] === "rec") {
        const qtyToken = tokens[i + 2];
        const recovery = qtyToken !== undefined ? parseQuantity(qtyToken) : undefined;
        i += qtyToken !== undefined ? 2 : 1;
        if (!recovery) {
          fail("Expected a recovery quantity after 'rec' (e.g. rec 2min, rec 400m)", "rec");
          continue;
        }
        const mode = RECOVERY_MODES.get(tokens[i + 1] ?? "");
        if (mode) i++;
        block.recovery = { ...recovery, mode: mode ?? "jog" };
      }
      intervals.push(block);
      continue;
    }

    if (token.startsWith("@")) {
      const pace = parsePace(token);
      if (!pace) fail(`Invalid pace '${token}' (expected @m:ss or @m:ss-m:ss)`, token);
      else if (target.paceSecPerKm) fail(`Duplicate session pace '${token}'`, token);
      else target.paceSecPerKm = pace;
      continue;
    }

    const zone = /^z([1-5])$/.exec(token);
    if (zone) {
      if (target.hrZone) fail(`Duplicate heart-rate zone '${token}'`, token);
      else target.hrZone = Number(zone[1]) as Target["hrZone"];
      continue;
    }

    const qty = parseQuantity(token);
    if (qty?.distanceKm !== undefined && distanceKm === undefined) {
      distanceKm = qty.distanceKm;
      continue;
    }
    if (qty?.durationSec !== undefined && durationSec === undefined) {
      durationSec = qty.durationSec;
      continue;
    }
    fail(qty ? `Duplicate quantity '${token}'` : `Unrecognized token '${token}'`, token);
  }

  if (!ok) return undefined;
  return {
    type: match.type,
    ...(distanceKm !== undefined ? { distanceKm } : {}),
    ...(durationSec !== undefined ? { durationSec } : {}),
    ...(Object.keys(target).length > 0 ? { target } : {}),
    ...(intervals.length > 0 ? { intervals } : {}),
    ...(notes !== undefined ? { notes } : {}),
  };
}

export function parseTextPlan(text: string): PlanInput {
  const issues: ParseIssue[] = [];
  let race: Race | undefined;
  let raceSeen = false;
  let startDate: string | undefined;
  let startSeen = false;
  const weeks = new Map<number, { index: number; phase?: PhaseName }>();
  let currentWeek: number | undefined;
  const pending: PendingSession[] = [];

  text.split(/\r?\n/).forEach((rawLine, i) => {
    const lineNo = i + 1;
    const raw = rawLine.trim();
    const line = stripComment(rawLine).trim();
    if (line === "") return;
    const report: Report = (message, token) => {
      const column = token ? Math.max(raw.toLowerCase().indexOf(token.toLowerCase()), 0) + 1 : 1;
      issues.push({ line: lineNo, column, raw, message });
    };

    if (line.startsWith("##")) {
      const week = /^##\s*([a-z]+)\s+(\d+)\s*(?:\[([^\]]*)\])?\s*$/i.exec(line);
      if (!week || !WEEK_KEYS.has(week[1]!.toLowerCase())) {
        report("Invalid week header (expected '## Week N [phase]' or '## Settimana N [fase]')");
        return;
      }
      const index = Number(week[2]);
      if (index > MAX_WEEK_INDEX) {
        report(`Week number out of range (max ${MAX_WEEK_INDEX})`, week[2]);
        return;
      }
      if (weeks.has(index)) {
        report(`Duplicate week header for week ${index}`);
        return;
      }
      let phase: PhaseName | undefined;
      if (week[3] !== undefined) {
        phase = PHASE_KEYWORDS.get(week[3].trim().toLowerCase());
        if (!phase) {
          report(`Unknown phase '${week[3].trim()}'`, week[3].trim());
          return;
        }
      }
      weeks.set(index, phase ? { index, phase } : { index });
      currentWeek = index;
      return;
    }

    const keyed = /^([a-z]+)\s*:\s*(.*)$/i.exec(line);
    if (!keyed) {
      report("Unrecognized line");
      return;
    }
    const key = keyed[1]!.toLowerCase();
    const value = keyed[2]!.trim();

    if (RACE_HEADER_KEYS.has(key)) {
      if (raceSeen) return report("Duplicate race header");
      raceSeen = true;
      race = parseRaceHeader(value, report);
      return;
    }
    if (START_HEADER_KEYS.has(key)) {
      if (startSeen) return report("Duplicate start header");
      startSeen = true;
      if (isIsoDate(value)) startDate = value;
      else report(`Invalid start date '${value}' (expected YYYY-MM-DD)`, value || undefined);
      return;
    }

    const dayOffset = DAY_KEYS.get(key);
    if (dayOffset === undefined) {
      report(`Unknown key '${keyed[1]}'`, keyed[1]);
      return;
    }
    if (currentWeek === undefined) {
      report("Session line before any week header");
      return;
    }
    const body = parseSessionBody(value, report);
    if (body) pending.push({ weekIndex: currentWeek, dayOffset, body, sourceRef: { line: lineNo, raw } });
  });

  const fileIssue = (message: string) => issues.push({ line: 0, column: 0, raw: "", message });
  if (!raceSeen) fileIssue("Missing 'race:' header");
  if (!startSeen) fileIssue("Missing 'start:' header");
  if (weeks.size === 0) fileIssue("No week sections found ('## Week N')");
  if (issues.length > 0 || !race || !startDate) throw new ParseErrors(issues);

  const start = startDate;
  return {
    schemaVersion: 1,
    race,
    startDate: start,
    weeks: [...weeks.values()]
      .sort((a, b) => a.index - b.index)
      .map((week) => ({
        ...week,
        sessions: pending
          .filter((p) => p.weekIndex === week.index)
          .map((p) => ({
            date: addDays(start, (week.index - 1) * 7 + p.dayOffset),
            ...p.body,
            sourceRef: p.sourceRef,
          })),
      })),
  };
}
