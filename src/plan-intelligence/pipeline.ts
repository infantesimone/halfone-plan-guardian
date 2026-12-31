import { analyzePlan, type PlanAnalysis } from "./analyze.js";
import type { ValidationIssue } from "./issues.js";
import { normalizePlan } from "./normalize.js";
import { parseJsonPlan } from "./parsers/json.js";
import { parseTextPlan } from "./parsers/text.js";
import { parsePlanInput, type PlanOrigin, type TrainingPlan } from "./schema.js";
import { DEFAULT_VALIDATION_CONFIG, validatePlan, type ValidationConfig } from "./validate.js";

export type PlanFormat = "json" | "text";

export interface EvaluateOptions {
  today?: string;
  config?: Partial<ValidationConfig>;
}

export interface BuildOptions extends EvaluateOptions {
  origin: PlanOrigin;
}

export interface PlanEvaluation {
  plan: TrainingPlan;
  analysis: PlanAnalysis;
  issues: ValidationIssue[];
}

/** Parse → schema → normalize → analyze → validate. Throws ParseErrors / SchemaError. */
export function buildPlan(source: string, format: PlanFormat, options: BuildOptions): PlanEvaluation {
  const input = format === "json" ? parseJsonPlan(source) : parsePlanInput(parseTextPlan(source));
  return evaluatePlan(normalizePlan(input, options.origin), options);
}

export function evaluatePlan(plan: TrainingPlan, options: EvaluateOptions = {}): PlanEvaluation {
  const config: ValidationConfig = { ...DEFAULT_VALIDATION_CONFIG, ...options.config };
  const analysis = analyzePlan(plan, { taperRatio: config.taperRatio });
  return { plan, analysis, issues: validatePlan(plan, analysis, config, options.today) };
}
