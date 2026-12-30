import type { ValidationIssue } from "./plan-intelligence/issues.js";

/** `line: 0` marks a file-level issue (e.g. a missing header). */
export interface ParseIssue {
  line: number;
  column: number;
  raw: string;
  message: string;
}

export interface SchemaIssue {
  path: string;
  message: string;
}

export abstract class HalfoneError extends Error {
  abstract readonly code: string;

  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class ParseErrors extends HalfoneError {
  readonly code = "PARSE_ERRORS";
  constructor(readonly issues: ParseIssue[]) {
    super(`The plan could not be parsed (${issues.length} issue${issues.length === 1 ? "" : "s"}).`);
  }
}

export class SchemaError extends HalfoneError {
  readonly code = "SCHEMA_ERROR";
  constructor(readonly zodIssues: SchemaIssue[]) {
    super(`The plan does not match the HALFONE schema (${zodIssues.length} issue${zodIssues.length === 1 ? "" : "s"}).`);
  }
}

export class PlanValidationError extends HalfoneError {
  readonly code = "PLAN_VALIDATION_ERROR";
  constructor(readonly issues: ValidationIssue[]) {
    const errors = issues.filter((i) => i.severity === "error").length;
    super(`The plan has ${errors} validation error${errors === 1 ? "" : "s"}; nothing was saved.`);
  }
}

export class IntegrityError extends HalfoneError {
  readonly code = "INTEGRITY_ERROR";
  constructor(
    readonly planId: string,
    readonly version: number,
    readonly expected: string,
    readonly actual: string,
  ) {
    super(`Integrity check failed for ${planId} v${version}: expected ${expected}, found ${actual}.`);
  }
}

export class VersionExistsError extends HalfoneError {
  readonly code = "VERSION_EXISTS";
  constructor(readonly path: string) {
    super(`Refusing to overwrite existing file: ${path}`);
  }
}

export class VersionConflictError extends HalfoneError {
  readonly code = "VERSION_CONFLICT";
  constructor(
    readonly planId: string,
    readonly expected: number,
    readonly actual: number,
  ) {
    super(`Version conflict for ${planId}: expected v${expected}, got v${actual}.`);
  }
}

export class PlanStateError extends HalfoneError {
  readonly code = "PLAN_STATE";
  constructor(
    readonly planId: string,
    readonly reason: string,
  ) {
    super(`${planId}: ${reason}`);
  }
}

export class UsageError extends HalfoneError {
  readonly code = "USAGE";
}

export class NoActivePlanError extends HalfoneError {
  readonly code = "NO_ACTIVE_PLAN";
  constructor() {
    super("No active plan. Import one with: halfone plan import <file>");
  }
}
