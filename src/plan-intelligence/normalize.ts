import { addDays } from "./dates.js";
import { round3 } from "./numbers.js";
import {
  type IntervalBlock,
  type PlanInput,
  type PlanOrigin,
  type Session,
  type SessionInput,
  type TrainingPlan,
} from "./schema.js";

function roundDistance<T extends { distanceKm?: number }>(value: T): T {
  return value.distanceKm === undefined ? value : { ...value, distanceKm: round3(value.distanceKm) };
}

function roundSession(session: SessionInput): SessionInput {
  const rounded = roundDistance(session);
  if (!rounded.intervals) return rounded;
  return {
    ...rounded,
    intervals: rounded.intervals.map(
      (block): IntervalBlock => ({
        ...block,
        work: roundDistance(block.work),
        ...(block.recovery ? { recovery: roundDistance(block.recovery) } : {}),
      }),
    ),
  };
}

function sortByDateStable(sessions: SessionInput[]): SessionInput[] {
  return sessions
    .map((session, order) => ({ session, order }))
    .sort((a, b) => (a.session.date < b.session.date ? -1 : a.session.date > b.session.date ? 1 : a.order - b.order))
    .map(({ session }) => session);
}

export function normalizePlan(input: PlanInput, origin: PlanOrigin): TrainingPlan {
  const weeks = [...input.weeks]
    .sort((a, b) => a.index - b.index)
    .map((week) => ({
      index: week.index,
      startDate: addDays(input.startDate, (week.index - 1) * 7),
      phase: week.phase,
      sessions: week.sessions.map(roundSession),
    }));

  const perDate = new Map<string, number>();
  return {
    schemaVersion: 1,
    race: { ...input.race },
    startDate: input.startDate,
    origin,
    confirmedByAthlete: origin === "structured",
    weeks: weeks.map((week) => ({
      index: week.index,
      startDate: week.startDate,
      ...(week.phase ? { phase: week.phase } : {}),
      sessions: sortByDateStable(week.sessions).map((session): Session => {
        const n = (perDate.get(session.date) ?? 0) + 1;
        perDate.set(session.date, n);
        return { id: `${session.date}-${n}`, ...session };
      }),
    })),
  };
}
