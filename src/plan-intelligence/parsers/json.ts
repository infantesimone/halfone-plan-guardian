import { ParseErrors } from "../../errors.js";
import { parsePlanInput, type PlanInput } from "../schema.js";

export function parseJsonPlan(text: string): PlanInput {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new ParseErrors([{ line: 0, column: 0, raw: "", message: `Invalid JSON: ${(error as Error).message}` }]);
  }
  return parsePlanInput(data);
}
