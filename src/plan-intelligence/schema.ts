import { z } from "zod";
import { SchemaError, type SchemaIssue } from "../errors.js";
import { isIsoDate } from "./dates.js";

export const HALF_MARATHON_KM = 21.097;

export const IsoDate = z.string().refine(isIsoDate, {
  message: "Expected a valid calendar date in YYYY-MM-DD format",
});

export const PHASE_NAMES = ["base", "build", "peak", "taper"] as const;
export const PhaseName = z.enum(PHASE_NAMES);
export type PhaseName = z.infer<typeof PhaseName>;

export const SESSION_TYPES = [
  "easy",
  "long",
  "tempo",
  "intervals",
  "recovery",
  "race_pace",
  "strides",
  "rest",
  "cross",
  "race",
] as const;
export const SessionType = z.enum(SESSION_TYPES);
export type SessionType = z.infer<typeof SessionType>;

export const PaceRange = z.strictObject({ min: z.number(), max: z.number() });
export type PaceRange = z.infer<typeof PaceRange>;

export const Target = z.strictObject({
  paceSecPerKm: PaceRange.optional(),
  hrZone: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).optional(),
});
export type Target = z.infer<typeof Target>;

const quantityShape = {
  distanceKm: z.number().optional(),
  durationSec: z.number().optional(),
};

export const RecoveryMode = z.enum(["jog", "walk", "rest"]);
export type RecoveryMode = z.infer<typeof RecoveryMode>;

export const IntervalBlock = z.strictObject({
  reps: z.number().int(),
  work: z.strictObject(quantityShape),
  target: Target.optional(),
  recovery: z.strictObject({ ...quantityShape, mode: RecoveryMode }).optional(),
});
export type IntervalBlock = z.infer<typeof IntervalBlock>;

export const SourceRef = z.strictObject({ line: z.number().int(), raw: z.string() });
export type SourceRef = z.infer<typeof SourceRef>;

export const SessionInput = z.strictObject({
  date: IsoDate,
  type: SessionType,
  ...quantityShape,
  target: Target.optional(),
  intervals: z.array(IntervalBlock).optional(),
  notes: z.string().optional(),
  sourceRef: SourceRef.optional(),
});
export type SessionInput = z.infer<typeof SessionInput>;

export const Race = z.strictObject({
  name: z.string().min(1),
  date: IsoDate,
  distanceKm: z.literal(HALF_MARATHON_KM),
  goalTimeSec: z.number().int().optional(),
});
export type Race = z.infer<typeof Race>;

export const WeekInput = z.strictObject({
  index: z.number().int(),
  phase: PhaseName.optional(),
  sessions: z.array(SessionInput),
});
export type WeekInput = z.infer<typeof WeekInput>;

export const PlanInput = z.strictObject({
  schemaVersion: z.literal(1),
  race: Race,
  startDate: IsoDate,
  weeks: z.array(WeekInput),
});
export type PlanInput = z.infer<typeof PlanInput>;

export const PlanOrigin = z.enum(["structured", "ai"]);
export type PlanOrigin = z.infer<typeof PlanOrigin>;

export const Session = SessionInput.extend({ id: z.string().min(1) });
export type Session = z.infer<typeof Session>;

export const Week = z.strictObject({
  index: z.number().int(),
  startDate: IsoDate,
  phase: PhaseName.optional(),
  sessions: z.array(Session),
});
export type Week = z.infer<typeof Week>;

export const TrainingPlan = z.strictObject({
  schemaVersion: z.literal(1),
  race: Race,
  startDate: IsoDate,
  origin: PlanOrigin,
  confirmedByAthlete: z.boolean(),
  weeks: z.array(Week),
});
export type TrainingPlan = z.infer<typeof TrainingPlan>;

export function toSchemaIssues(error: z.ZodError): SchemaIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join("."),
    message: issue.message,
  }));
}

/** Shape-only validation of external/AI/parser input. Throws SchemaError. */
export function parsePlanInput(data: unknown): PlanInput {
  const result = PlanInput.safeParse(data);
  if (!result.success) throw new SchemaError(toSchemaIssues(result.error));
  return result.data;
}
