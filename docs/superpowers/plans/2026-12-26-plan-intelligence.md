# HALFONE Phase 1 — Plan Intelligence Engine Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Import a half-marathon training plan (canonical JSON or HALFONE structured text in English or Italian), preserve the original file, normalize it into a validated model, and analyze and validate it deterministically. Store it as an immutable version and expose everything through a small `halfone` dev CLI.

**Architecture:** A TypeScript ESM modular monolith with three parts:
- **`src/plan-intelligence`:** pure, synchronous logic (schema, parsers, normalize, analyze, validate, pipeline).
- **`src/storage`:** a file-based immutable store with SHA-256 integrity.
- **`src/app`:** the service that orchestrates pipeline and store. `src/cli` is a thin layer on top of it.

Dependency direction: `cli → app → (plan-intelligence, storage)`.

**Tech Stack:** Node ≥ 22.12, TypeScript 6.0 (strict, NodeNext), Zod 4, Vitest 5, tsx (dev runner), ESLint 10 + typescript-eslint, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-26-plan-intelligence-design.md`. Read it before starting. Every rule referenced below (codes, thresholds, file layout) comes from there.

**Conventions for every task:**
- **Imports:** ESM with explicit `.js` extensions in relative imports (`import { x } from "./dates.js"`).
- **Optional fields:** add them only when they are defined, using the conditional spread `...(v !== undefined ? { k: v } : {})`.
- **Tests:** `tests/` mirrors `src/`.
- **Git:** work on branch `feat/plan-intelligence`, which already exists, so don't create it.
  - Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat(scope):`, `test(scope):`, `chore:`, `docs:`, `ci:`, `build:`).
  - Make small, focused commits. Each commit step in a task may be split further, for example a test commit followed by a feat commit.
  - Commits are authored by the repo-local git identity. **Never** add `Co-authored-by` trailers or any AI attribution.

---

## File map

| File | Responsibility |
|---|---|
| `package.json`, `tsconfig*.json`, `eslint.config.js`, `vitest.config.ts` | Tooling |
| `.gitignore`, `.env.example`, `.github/workflows/ci.yml` | Repo hygiene, CI |
| `src/errors.ts` | `HalfoneError` hierarchy |
| `src/plan-intelligence/dates.ts` | ISO date helpers (UTC-based, pure) |
| `src/plan-intelligence/numbers.ts` | `round3`, pace and duration formatting |
| `src/plan-intelligence/issues.ts` | `ValidationIssue` type, issue codes, `hasErrors` |
| `src/plan-intelligence/schema.ts` | Zod schemas and types, `parsePlanInput` |
| `src/plan-intelligence/keywords.ts` | EN/IT keyword tables, `matchSessionType` |
| `src/plan-intelligence/parsers/text.ts` | Structured-text parser |
| `src/plan-intelligence/parsers/json.ts` | Canonical JSON parser |
| `src/plan-intelligence/normalize.ts` | `normalizePlan` |
| `src/plan-intelligence/analyze.ts` | `weeklyStats`, `findPeakWeek`, `detectTaper`, `inferPhases`, `analyzePlan` |
| `src/plan-intelligence/validate.ts` | `ValidationConfig`, `validatePlan` |
| `src/plan-intelligence/pipeline.ts` | `buildPlan`, `evaluatePlan` |
| `src/storage/canonical-json.ts` | Canonical stringify, SHA-256 |
| `src/storage/plan-store.ts` | `PlanStore` |
| `src/app/plan-service.ts` | `importPlan`, `validatePlanFile`, `confirmPlan`, `getPlan`, `detectFormat`, `slugify` |
| `src/cli/format.ts` | Human-readable output |
| `src/cli/halfone.ts` | CLI entry (`main`) |
| `examples/*.txt`, `examples/*.json` | Fictional example plans |
| `tests/helpers.ts` | Test plan builders |
| `README.md`, `CHANGELOG.md`, `docs/architecture.md` | Documentation |

---

## Chunk 1: Foundations

### Task 1: Project scaffolding

**Files:**
- Create: `package.json`, `tsconfig.json`, `tsconfig.build.json`, `eslint.config.js`, `vitest.config.ts`, `.gitignore`, `.env.example`, `.github/workflows/ci.yml`
- Modify: `docs/superpowers/specs/2026-12-26-plan-intelligence-design.md` (Node version in §13)

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "halfone-plan-guardian",
  "version": "0.1.0",
  "description": "HALFONE — AI Half Marathon Coach. Plan Intelligence engine (Phase 1).",
  "license": "MIT",
  "type": "module",
  "engines": {
    "node": ">=22.12"
  },
  "bin": {
    "halfone": "dist/cli/halfone.js"
  },
  "files": [
    "dist"
  ],
  "scripts": {
    "build": "tsc -p tsconfig.build.json",
    "typecheck": "tsc --noEmit",
    "lint": "eslint .",
    "test": "vitest run",
    "halfone": "tsx src/cli/halfone.ts"
  }
}
```

- [ ] **Step 2: Install dependencies**

Run:
```bash
npm install zod@^4.6
npm install -D typescript@~6.0 vitest@^5 tsx@^4 eslint@^10 @eslint/js@^10 typescript-eslint@^8 @types/node@^22
```
Expected: `package-lock.json` is created and there are no peer-dependency errors.

- [ ] **Step 3: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2023"],
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "types": ["node"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "skipLibCheck": true,
    "sourceMap": true,
    "outDir": "dist",
    "rootDir": "."
  },
  "include": ["src", "tests", "vitest.config.ts"]
}
```

- [ ] **Step 4: Create `tsconfig.build.json`**

```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "rootDir": "src",
    "outDir": "dist"
  },
  "include": ["src"]
}
```

- [ ] **Step 5: Create `eslint.config.js`**

```js
import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig([
  { ignores: ["dist/", "data/", "coverage/", "node_modules/"] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true, argsIgnorePattern: "^_" }],
    },
  },
]);
```

- [ ] **Step 6: Create `vitest.config.ts`**

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
```

- [ ] **Step 7: Create `.gitignore`**

```gitignore
node_modules/
dist/
coverage/
data/
.env
*.tmp
.DS_Store
```

- [ ] **Step 8: Create `.env.example`**

```dotenv
# Directory where HALFONE stores imported plans, versions and analyses.
# Contains personal training data: never commit it. Default: ./data
HALFONE_DATA_DIR=./data
```

- [ ] **Step 9: Create `.github/workflows/ci.yml`**

```yaml
name: CI

on:
  push:
  pull_request:

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run lint
      - run: npm run typecheck
      - run: npm test
      - run: npm run build
```

- [ ] **Step 10: Align the spec with the toolchain**

In `docs/superpowers/specs/2026-12-26-plan-intelligence-design.md` §13, replace `Node ≥ 20` with `Node ≥ 22.12 (required by Vitest 5)`.

- [ ] **Step 11: Verify the tooling**

Run: `npx vitest run --passWithNoTests && npx tsc --noEmit && npx eslint .`
Expected: every command exits 0. Vitest reports "No test files found" but passes because of the flag.

- [ ] **Step 12: Commit**

```bash
git add -A
git commit -m "chore: scaffold TypeScript project with Vitest, ESLint and CI"
```

### Task 2: Errors, dates, numbers and issue types

**Files:**
- Create: `src/errors.ts`, `src/plan-intelligence/dates.ts`, `src/plan-intelligence/numbers.ts`, `src/plan-intelligence/issues.ts`
- Test: `tests/plan-intelligence/dates.test.ts`, `tests/plan-intelligence/numbers.test.ts`

- [ ] **Step 1: Write the failing tests**

`tests/plan-intelligence/dates.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { addDays, daysBetween, isIsoDate, isoWeekday, todayIso } from "../../src/plan-intelligence/dates.js";

describe("dates", () => {
  it("validates real calendar dates in YYYY-MM-DD format", () => {
    expect(isIsoDate("2027-01-11")).toBe(true);
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("2027-02-29")).toBe(false);
    expect(isIsoDate("2027-1-11")).toBe(false);
    expect(isIsoDate("11/01/2027")).toBe(false);
  });

  it("adds days across month and year boundaries", () => {
    expect(addDays("2027-01-11", 77)).toBe("2027-03-29");
    expect(addDays("2026-12-28", 6)).toBe("2027-01-03");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("returns weekday with Monday = 0 and Sunday = 6", () => {
    expect(isoWeekday("2027-01-11")).toBe(0);
    expect(isoWeekday("2027-04-04")).toBe(6);
  });

  it("computes signed day differences", () => {
    expect(daysBetween("2027-01-11", "2027-01-18")).toBe(7);
    expect(daysBetween("2027-01-18", "2027-01-11")).toBe(-7);
  });

  it("formats the local calendar date of a Date", () => {
    expect(todayIso(new Date(2027, 0, 5, 23, 30))).toBe("2027-01-05");
  });
});
```

`tests/plan-intelligence/numbers.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { formatDuration, formatPace, round3 } from "../../src/plan-intelligence/numbers.js";

describe("numbers", () => {
  it("rounds to 3 decimals", () => {
    expect(round3(0.1 + 0.2)).toBe(0.3);
    expect(round3(21.0974)).toBe(21.097);
  });

  it("formats pace in m:ss", () => {
    expect(formatPace(345)).toBe("5:45");
    expect(formatPace(359.6)).toBe("6:00");
  });

  it("formats durations in h:mm:ss", () => {
    expect(formatDuration(6300)).toBe("1:45:00");
    expect(formatDuration(59)).toBe("0:00:59");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run tests/plan-intelligence`
Expected: FAIL. The modules can't be resolved.

- [ ] **Step 3: Implement `src/plan-intelligence/dates.ts`**

```ts
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

function toUtc(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const date = toUtc(value);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function addDays(iso: string, days: number): string {
  const date = toUtc(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Monday = 0 … Sunday = 6. */
export function isoWeekday(iso: string): number {
  return (toUtc(iso).getUTCDay() + 6) % 7;
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / DAY_MS);
}

/** Local calendar date of `date` as YYYY-MM-DD. Only for CLI/service boundaries. */
export function todayIso(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
```

- [ ] **Step 4: Implement `src/plan-intelligence/numbers.ts`**

```ts
export function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function formatPace(secPerKm: number): string {
  const total = Math.round(secPerKm);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
```

- [ ] **Step 5: Implement `src/plan-intelligence/issues.ts`**

```ts
export type Severity = "error" | "warning";

export const ERROR_CODES = [
  "NO_SESSIONS",
  "START_NOT_MONDAY",
  "START_AFTER_RACE",
  "WEEK_INDEX_INVALID",
  "SESSION_OUTSIDE_WEEK",
  "SESSION_AFTER_RACE",
  "RACE_OUTSIDE_PLAN",
  "RACE_SESSION_INVALID",
  "DUPLICATE_DAY",
  "PACE_OUT_OF_RANGE",
  "PACE_RANGE_INVERTED",
  "NON_POSITIVE_QUANTITY",
] as const;

export const WARNING_CODES = [
  "VOLUME_JUMP",
  "LONG_RUN_MISSING",
  "LONG_RUN_PEAK_LOW",
  "LONG_RUN_PEAK_HIGH",
  "LONG_RUN_SHARE_HIGH",
  "NO_TAPER",
  "NO_REST_DAY",
  "PHASES_PARTIAL",
  "UNKNOWN_DISTANCE",
  "TOTAL_BELOW_INTERVALS",
  "AI_UNCONFIRMED",
  "RACE_DATE_IN_PAST",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];
export type WarningCode = (typeof WARNING_CODES)[number];
export type IssueCode = ErrorCode | WarningCode;

export interface ValidationIssue {
  code: IssueCode;
  severity: Severity;
  message: string;
  weekIndex?: number;
  sessionId?: string;
  sourceRef?: { line: number; raw: string };
}

export function hasErrors(issues: readonly ValidationIssue[]): boolean {
  return issues.some((issue) => issue.severity === "error");
}
```

- [ ] **Step 6: Implement `src/errors.ts`**

```ts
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
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `npx vitest run tests/plan-intelligence && npx tsc --noEmit`
Expected: PASS. Typecheck is clean.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat(plan-intelligence): add date/number helpers, issue types and error hierarchy"
```

### Task 3: Canonical schema

**Files:**
- Create: `src/plan-intelligence/schema.ts`
- Test: `tests/plan-intelligence/schema.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { SchemaError } from "../../src/errors.js";
import { HALF_MARATHON_KM, parsePlanInput, TrainingPlan } from "../../src/plan-intelligence/schema.js";

function validInput(): Record<string, unknown> {
  return {
    schemaVersion: 1,
    race: { name: "Test Half", date: "2027-01-24", distanceKm: HALF_MARATHON_KM, goalTimeSec: 6300 },
    startDate: "2027-01-11",
    weeks: [
      {
        index: 1,
        phase: "base",
        sessions: [
          { date: "2027-01-12", type: "easy", distanceKm: 8, target: { paceSecPerKm: { min: 345, max: 365 } } },
          {
            date: "2027-01-14",
            type: "intervals",
            distanceKm: 10,
            intervals: [
              {
                reps: 6,
                work: { distanceKm: 1 },
                target: { paceSecPerKm: { min: 290, max: 290 } },
                recovery: { durationSec: 120, mode: "jog" },
              },
            ],
          },
        ],
      },
    ],
  };
}

function expectSchemaError(data: unknown): SchemaError {
  try {
    parsePlanInput(data);
  } catch (error) {
    expect(error).toBeInstanceOf(SchemaError);
    return error as SchemaError;
  }
  throw new Error("expected SchemaError");
}

describe("PlanInput schema", () => {
  it("accepts a valid plan input", () => {
    const plan = parsePlanInput(validInput());
    expect(plan.weeks[0]?.sessions).toHaveLength(2);
  });

  it("rejects any race distance other than a half marathon", () => {
    const input = validInput();
    (input.race as Record<string, unknown>).distanceKm = 42.195;
    const error = expectSchemaError(input);
    expect(error.zodIssues.map((i) => i.path)).toContain("race.distanceKm");
  });

  it("rejects provenance fields in input (origin, confirmedByAthlete)", () => {
    expectSchemaError({ ...validInput(), origin: "structured" });
    expectSchemaError({ ...validInput(), confirmedByAthlete: true });
  });

  it("rejects invalid calendar dates and unknown session types", () => {
    const badDate = validInput();
    (badDate as { startDate: string }).startDate = "2027-02-30";
    expect(expectSchemaError(badDate).zodIssues[0]?.path).toBe("startDate");

    const badType = validInput();
    const weeks = badType.weeks as { sessions: { type: string }[] }[];
    weeks[0]!.sessions[0]!.type = "fartlek";
    expectSchemaError(badType);
  });

  it("does not enforce numeric ranges (left to validation)", () => {
    const input = validInput();
    const weeks = input.weeks as { sessions: { distanceKm: number }[] }[];
    weeks[0]!.sessions[0]!.distanceKm = -5;
    expect(() => parsePlanInput(input)).not.toThrow();
  });

  it("TrainingPlan requires importer-set provenance", () => {
    const result = TrainingPlan.safeParse(validInput());
    expect(result.success).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/plan-intelligence/schema.test.ts`
Expected: FAIL. The module can't be resolved.

- [ ] **Step 3: Implement `src/plan-intelligence/schema.ts`**

```ts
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
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run tests/plan-intelligence/schema.test.ts && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(plan-intelligence): add canonical Zod schema for plans"
```

### Task 4: Canonical JSON and hashing

**Files:**
- Create: `src/storage/canonical-json.ts`
- Test: `tests/storage/canonical-json.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { canonicalStringify, hashCanonical, sha256Hex } from "../../src/storage/canonical-json.js";

describe("canonical JSON", () => {
  it("sorts keys recursively and omits whitespace", () => {
    expect(canonicalStringify({ b: 1, a: { d: [2, { z: 1, y: 2 }], c: "x" } })).toBe(
      '{"a":{"c":"x","d":[2,{"y":2,"z":1}]},"b":1}',
    );
  });

  it("omits undefined properties", () => {
    expect(canonicalStringify({ a: 1, b: undefined })).toBe('{"a":1}');
  });

  it("produces the same hash regardless of key order", () => {
    expect(hashCanonical({ a: 1, b: [1, 2] })).toBe(hashCanonical({ b: [1, 2], a: 1 }));
    expect(hashCanonical({ a: [1, 2] })).not.toBe(hashCanonical({ a: [2, 1] }));
  });

  it("hashes raw bytes with sha256", () => {
    const bytes = new Uint8Array([0xff, 0x00, 0x41]);
    expect(sha256Hex(bytes)).toBe(createHash("sha256").update(bytes).digest("hex"));
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/storage/canonical-json.test.ts`
Expected: FAIL. The module can't be resolved.

- [ ] **Step 3: Implement `src/storage/canonical-json.ts`**

```ts
import { createHash } from "node:crypto";

export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalStringify(v)}`).join(",")}}`;
}

export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

export function hashCanonical(value: unknown): string {
  return sha256Hex(canonicalStringify(value));
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run tests/storage/canonical-json.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(storage): add canonical JSON serialization and SHA-256 helpers"
```

---

## Chunk 2: Parsers

### Task 5: Keyword tables

**Files:**
- Create: `src/plan-intelligence/keywords.ts`
- Test: `tests/plan-intelligence/keywords.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { DAY_KEYS, matchSessionType, PHASE_KEYWORDS } from "../../src/plan-intelligence/keywords.js";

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

  it("maps English and Italian day keys to Monday-based offsets", () => {
    expect(DAY_KEYS.get("mon")).toBe(0);
    expect(DAY_KEYS.get("sun")).toBe(6);
    expect(DAY_KEYS.get("mar")).toBe(1);
    expect(DAY_KEYS.get("dom")).toBe(6);
  });

  it("maps Italian phase names", () => {
    expect(PHASE_KEYWORDS.get("scarico")).toBe("taper");
    expect(PHASE_KEYWORDS.get("costruzione")).toBe("build");
    expect(PHASE_KEYWORDS.get("picco")).toBe("peak");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/plan-intelligence/keywords.test.ts`
Expected: FAIL. The module can't be resolved.

- [ ] **Step 3: Implement `src/plan-intelligence/keywords.ts`**

```ts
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
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run tests/plan-intelligence/keywords.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(plan-intelligence): add EN/IT keyword tables with longest-match"
```

### Task 6: Structured-text parser

**Files:**
- Create: `src/plan-intelligence/parsers/text.ts`
- Test: `tests/plan-intelligence/parsers/text.test.ts`

The grammar is defined in spec §5. Parsing rules:
- **Errors** are collected for the whole file and thrown once as `ParseErrors`. File-level issues use `line: 0`.
- **Lower-casing:** the session body is lower-cased before matching. Notes after `--` keep their original case.
- **Dates** are computed at the end as `start + (week − 1) × 7 + dayOffset`. That's why the `start:` header may appear anywhere.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { ParseErrors, type ParseIssue } from "../../../src/errors.js";
import { parsePace, parseQuantity, parseTextPlan } from "../../../src/plan-intelligence/parsers/text.js";

function parseIssues(text: string): ParseIssue[] {
  try {
    parseTextPlan(text);
  } catch (error) {
    expect(error).toBeInstanceOf(ParseErrors);
    return (error as ParseErrors).issues;
  }
  throw new Error("expected ParseErrors");
}

const EN = `
# Example
race: Milano Half 2027-04-04 goal 1:45:00
start: 2027-01-11

## Week 1 [base]
Mon: rest
Tue: easy 8km @5:45-6:05
Thu: intervals 10km 6x1km @4:50 rec 2min jog -- Warm-up and cool-down included
Sat: strides 5km 6x100m rec 60s walk
Sun: long 14km Z2
`;

describe("parseTextPlan", () => {
  it("parses headers, weeks and sessions", () => {
    const plan = parseTextPlan(EN);
    expect(plan.race).toEqual({ name: "Milano Half", date: "2027-04-04", distanceKm: 21.097, goalTimeSec: 6300 });
    expect(plan.startDate).toBe("2027-01-11");
    expect(plan.weeks).toHaveLength(1);
    const week = plan.weeks[0]!;
    expect(week.index).toBe(1);
    expect(week.phase).toBe("base");
    expect(week.sessions.map((s) => [s.date, s.type])).toEqual([
      ["2027-01-11", "rest"],
      ["2027-01-12", "easy"],
      ["2027-01-14", "intervals"],
      ["2027-01-16", "strides"],
      ["2027-01-17", "long"],
    ]);
  });

  it("parses targets, intervals, recovery and notes", () => {
    const [, easy, intervals, strides, long] = parseTextPlan(EN).weeks[0]!.sessions;
    expect(easy).toMatchObject({ distanceKm: 8, target: { paceSecPerKm: { min: 345, max: 365 } } });
    expect(intervals).toMatchObject({
      distanceKm: 10,
      notes: "Warm-up and cool-down included",
      intervals: [
        { reps: 6, work: { distanceKm: 1 }, target: { paceSecPerKm: { min: 290, max: 290 } }, recovery: { durationSec: 120, mode: "jog" } },
      ],
    });
    expect(intervals!.target).toBeUndefined();
    expect(strides).toMatchObject({ distanceKm: 5, intervals: [{ reps: 6, work: { distanceKm: 0.1 }, recovery: { durationSec: 60, mode: "walk" } }] });
    expect(long).toMatchObject({ distanceKm: 14, target: { hrZone: 2 } });
    expect(long!.sourceRef).toEqual({ line: 11, raw: "Sun: long 14km Z2" });
  });

  it("distinguishes session pace from per-rep pace", () => {
    const plan = parseTextPlan(`race: R 2027-01-24\nstart: 2027-01-11\n## Week 1\nThu: intervals 12km @5:30 6x1km @4:50`);
    const session = plan.weeks[0]!.sessions[0]!;
    expect(session.target).toEqual({ paceSecPerKm: { min: 330, max: 330 } });
    expect(session.intervals?.[0]?.target).toEqual({ paceSecPerKm: { min: 290, max: 290 } });
  });

  it("parses Italian keywords and headers", () => {
    const plan = parseTextPlan(`
gara: Mezza di Esempio 2027-04-04 obiettivo 1:50:00
inizio: 2027-01-11
## Settimana 1 [scarico]
Lun: riposo
Mar: corsa lenta 8km
Mer: medio 6km
Gio: ripetute 6x1km @4:50 rec 90s
Ven: ritmo gara 10km
Sab: allunghi 5km
Dom: lungo 1h30
`);
    expect(plan.race.name).toBe("Mezza di Esempio");
    expect(plan.race.goalTimeSec).toBe(6600);
    expect(plan.weeks[0]!.phase).toBe("taper");
    expect(plan.weeks[0]!.sessions.map((s) => s.type)).toEqual([
      "rest", "easy", "tempo", "intervals", "race_pace", "strides", "long",
    ]);
    expect(plan.weeks[0]!.sessions[6]!.durationSec).toBe(5400);
  });

  it("treats unlisted days as implicit rest (no session created)", () => {
    const plan = parseTextPlan(`race: R 2027-01-24\nstart: 2027-01-11\n## Week 1\nSun: long 14km`);
    expect(plan.weeks[0]!.sessions).toHaveLength(1);
  });

  it("ignores blank lines and comments, including inline comments", () => {
    const plan = parseTextPlan(`# header comment\nrace: R 2027-01-24\n\nstart: 2027-01-11 # monday\n## Week 1\nTue: easy 8km # easy day`);
    expect(plan.weeks[0]!.sessions[0]).toMatchObject({ type: "easy", distanceKm: 8 });
  });

  it("collects all issues with line numbers instead of stopping at the first", () => {
    const issues = parseIssues(`race: R 2027-01-24\nstart: 2027-01-11\n## Week 1\nTue: easy 8km banana\nThu: fartlek 5km\nFoo: bar`);
    expect(issues.map((i) => i.line)).toEqual([4, 5, 6]);
    expect(issues[0]!.message).toContain("banana");
  });

  it("reports missing headers and weeks as file-level issues", () => {
    const messages = parseIssues("").map((i) => i.message);
    expect(messages).toEqual(["Missing 'race:' header", "Missing 'start:' header", "No week sections found ('## Week N')"]);
  });

  it("reports sessions before a week header and duplicate week headers", () => {
    const issues = parseIssues(`race: R 2027-01-24\nstart: 2027-01-11\nTue: easy 8km\n## Week 1\n## Week 1`);
    expect(issues.map((i) => [i.line, i.message])).toEqual([
      [3, "Session line before any week header"],
      [5, "Duplicate week header for week 1"],
    ]);
  });

  it("reports invalid dates, unknown phases and duplicate quantities", () => {
    const issues = parseIssues(`race: R 2027-02-30\nstart: 2027-01-11\n## Week 1 [fast]\n## Week 2\nTue: easy 8km 9km`);
    expect(issues.map((i) => i.line)).toEqual([1, 3, 5]);
  });

  it("does not report a missing race header when the header exists but is invalid", () => {
    const messages = parseIssues(`race: no date here\nstart: 2027-01-11\n## Week 1\nSun: long 14km`).map((i) => i.message);
    expect(messages).toEqual(["Race header must contain a date (YYYY-MM-DD)"]);
  });
});

describe("parseQuantity", () => {
  it.each([
    ["14km", { distanceKm: 14 }],
    ["12,5km", { distanceKm: 12.5 }],
    ["21.097km", { distanceKm: 21.097 }],
    ["400m", { distanceKm: 0.4 }],
    ["50min", { durationSec: 3000 }],
    ["90s", { durationSec: 90 }],
    ["1h10", { durationSec: 4200 }],
    ["1h", { durationSec: 3600 }],
  ])("parses %s", (token, expected) => {
    expect(parseQuantity(token)).toEqual(expected);
  });

  it("rejects colon formats and unknown units", () => {
    expect(parseQuantity("5:00")).toBeUndefined();
    expect(parseQuantity("10mi")).toBeUndefined();
  });
});

describe("parsePace", () => {
  it("parses single paces and ranges in min/km", () => {
    expect(parsePace("@4:50")).toEqual({ min: 290, max: 290 });
    expect(parsePace("@5:45-6:05")).toEqual({ min: 345, max: 365 });
    expect(parsePace("@5:75")).toBeUndefined();
    expect(parsePace("4:50")).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/plan-intelligence/parsers/text.test.ts`
Expected: FAIL. The module can't be resolved.

- [ ] **Step 3: Implement `src/plan-intelligence/parsers/text.ts`**

```ts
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
  if (line.trimStart().startsWith("##")) return line;
  const hash = line.indexOf("#");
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
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run tests/plan-intelligence/parsers/text.test.ts && npx tsc --noEmit`
Expected: PASS. If an assertion on columns or messages fails, fix the implementation, not the test. The messages in the test are the contract the CLI prints.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(plan-intelligence): add structured-text plan parser (EN/IT)"
```

### Task 7: JSON parser

**Files:**
- Create: `src/plan-intelligence/parsers/json.ts`
- Test: `tests/plan-intelligence/parsers/json.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { ParseErrors, SchemaError } from "../../../src/errors.js";
import { parseJsonPlan } from "../../../src/plan-intelligence/parsers/json.js";

const VALID = JSON.stringify({
  schemaVersion: 1,
  race: { name: "R", date: "2027-01-24", distanceKm: 21.097 },
  startDate: "2027-01-11",
  weeks: [{ index: 1, sessions: [{ date: "2027-01-12", type: "easy", distanceKm: 8 }] }],
});

describe("parseJsonPlan", () => {
  it("parses canonical JSON", () => {
    expect(parseJsonPlan(VALID).weeks[0]!.sessions[0]!.type).toBe("easy");
  });

  it("throws ParseErrors on malformed JSON", () => {
    expect(() => parseJsonPlan("{ not json")).toThrow(ParseErrors);
  });

  it("throws SchemaError when the shape is wrong", () => {
    expect(() => parseJsonPlan(JSON.stringify({ schemaVersion: 2 }))).toThrow(SchemaError);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/plan-intelligence/parsers/json.test.ts`
Expected: FAIL. The module can't be resolved.

- [ ] **Step 3: Implement `src/plan-intelligence/parsers/json.ts`**

```ts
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
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run tests/plan-intelligence/parsers/json.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(plan-intelligence): add canonical JSON plan parser"
```

---

## Chunk 3: Normalize, analyze, validate, pipeline

### Task 8: Normalization and test helpers

**Files:**
- Create: `src/plan-intelligence/normalize.ts`, `tests/helpers.ts`
- Test: `tests/plan-intelligence/normalize.test.ts`

- [ ] **Step 1: Create `tests/helpers.ts`**

The helper builds `PlanInput` from compact weekly session specs (day offset 0 = Monday) and normalizes it. Later tasks reuse it.

```ts
import { addDays } from "../src/plan-intelligence/dates.js";
import { normalizePlan } from "../src/plan-intelligence/normalize.js";
import {
  HALF_MARATHON_KM,
  type PhaseName,
  type PlanInput,
  type PlanOrigin,
  type SessionInput,
  type TrainingPlan,
} from "../src/plan-intelligence/schema.js";

export const START = "2027-01-11";

export type DaySession = Omit<SessionInput, "date"> & { day: number };

export interface TestPlanOptions {
  start?: string;
  raceDate?: string;
  phases?: (PhaseName | undefined)[];
  origin?: PlanOrigin;
}

export function buildInput(weeks: DaySession[][], options: TestPlanOptions = {}): PlanInput {
  const start = options.start ?? START;
  return {
    schemaVersion: 1,
    race: { name: "Test Half", date: options.raceDate ?? addDays(start, weeks.length * 7 - 1), distanceKm: HALF_MARATHON_KM },
    startDate: start,
    weeks: weeks.map((sessions, i) => {
      const phase = options.phases?.[i];
      return {
        index: i + 1,
        ...(phase ? { phase } : {}),
        sessions: sessions.map(({ day, ...session }) => ({ date: addDays(start, i * 7 + day), ...session })),
      };
    }),
  };
}

export function makeTestPlan(weeks: DaySession[][], options: TestPlanOptions = {}): TrainingPlan {
  return normalizePlan(buildInput(weeks, options), options.origin ?? "structured");
}

/** Tuesday easy run + Sunday long run. */
export function easyLong(easyKm: number, longKm: number): DaySession[] {
  return [
    { day: 1, type: "easy", distanceKm: easyKm },
    { day: 6, type: "long", distanceKm: longKm },
  ];
}

/** Race week: one easy run; the race session is auto-inserted on Sunday by normalization. */
export const RACE_WEEK: DaySession[] = [{ day: 1, type: "easy", distanceKm: 6 }];

/**
 * A plan that produces zero validation issues:
 * volumes 32, 34, 36, 38, 41, 43 (peak, week 6), 34 (taper, week 7), race week 8.
 */
export const GOOD_WEEKS: DaySession[][] = [
  easyLong(20, 12),
  easyLong(21, 13),
  easyLong(22, 14),
  easyLong(23, 15),
  easyLong(25, 16),
  easyLong(26, 17),
  easyLong(22, 12),
  RACE_WEEK,
];
```

- [ ] **Step 2: Write the failing test**

`tests/plan-intelligence/normalize.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { normalizePlan } from "../../src/plan-intelligence/normalize.js";
import { buildInput, START } from "../helpers.js";

describe("normalizePlan", () => {
  it("computes week start dates from the plan start", () => {
    const plan = normalizePlan(buildInput([[], [], []]), "structured");
    expect(plan.weeks.map((w) => w.startDate)).toEqual(["2027-01-11", "2027-01-18", "2027-01-25"]);
  });

  it("sorts sessions by date (stable) and assigns deterministic ids", () => {
    const plan = normalizePlan(
      buildInput([
        [
          { day: 6, type: "long", distanceKm: 14 },
          { day: 1, type: "easy", distanceKm: 8 },
          { day: 1, type: "strides", distanceKm: 2 },
        ],
      ]),
      "structured",
    );
    expect(plan.weeks[0]!.sessions.map((s) => [s.id, s.type])).toEqual([
      ["2027-01-12-1", "easy"],
      ["2027-01-12-2", "strides"],
      ["2027-01-17-1", "long"],
      ["2027-01-17-2", "race"],
    ]);
  });

  it("inserts the race session on race day when missing", () => {
    const plan = normalizePlan(buildInput([[{ day: 1, type: "easy", distanceKm: 8 }]]), "structured");
    expect(plan.weeks[0]!.sessions.at(-1)).toEqual({ id: "2027-01-17-1", date: "2027-01-17", type: "race", distanceKm: 21.097 });
  });

  it("does not insert a race session when one exists or when race day is outside the plan", () => {
    const withRace = normalizePlan(buildInput([[{ day: 6, type: "race" }]]), "structured");
    expect(withRace.weeks[0]!.sessions.filter((s) => s.type === "race")).toHaveLength(1);

    const outside = normalizePlan(buildInput([[{ day: 1, type: "easy", distanceKm: 8 }]], { raceDate: "2027-03-01" }), "structured");
    expect(outside.weeks[0]!.sessions.some((s) => s.type === "race")).toBe(false);
  });

  it("sets provenance from origin", () => {
    expect(normalizePlan(buildInput([[]]), "structured")).toMatchObject({ origin: "structured", confirmedByAthlete: true });
    expect(normalizePlan(buildInput([[]]), "ai")).toMatchObject({ origin: "ai", confirmedByAthlete: false });
  });

  it("rounds distances to 3 decimals", () => {
    const plan = normalizePlan(
      buildInput([[{ day: 1, type: "intervals", distanceKm: 0.1 + 0.2, intervals: [{ reps: 3, work: { distanceKm: 0.1 + 0.2 } }] }]]),
      "structured",
    );
    const session = plan.weeks[0]!.sessions[0]!;
    expect(session.distanceKm).toBe(0.3);
    expect(session.intervals?.[0]?.work.distanceKm).toBe(0.3);
  });

  it("keeps declared phases and never infers", () => {
    const plan = normalizePlan(buildInput([[], []], { phases: ["base", undefined] }), "structured");
    expect(plan.weeks.map((w) => w.phase)).toEqual(["base", undefined]);
    expect(plan.startDate).toBe(START);
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run tests/plan-intelligence/normalize.test.ts`
Expected: FAIL. The `normalize.js` module can't be resolved.

- [ ] **Step 4: Implement `src/plan-intelligence/normalize.ts`**

```ts
import { addDays, daysBetween } from "./dates.js";
import { round3 } from "./numbers.js";
import {
  HALF_MARATHON_KM,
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

  const hasRaceSession = weeks.some((w) => w.sessions.some((s) => s.type === "race"));
  if (!hasRaceSession) {
    const raceWeek = weeks.find((w) => {
      const offset = daysBetween(w.startDate, input.race.date);
      return offset >= 0 && offset <= 6;
    });
    raceWeek?.sessions.push({ date: input.race.date, type: "race", distanceKm: HALF_MARATHON_KM });
  }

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
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run tests/plan-intelligence/normalize.test.ts && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(plan-intelligence): add plan normalization and test helpers"
```

### Task 9: Analysis

**Files:**
- Create: `src/plan-intelligence/analyze.ts`
- Test: `tests/plan-intelligence/analyze.test.ts`

The definitions are in spec §7:
- **Weekly volume** counts running sessions only (everything except rest, cross and race).
- **The race week** is excluded from the peak-week search and from taper detection.
- **Phase inference** only applies when no week declares a phase.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import {
  analyzePlan,
  detectTaper,
  findPeakWeek,
  inferPhases,
  sessionDistance,
  weeklyStats,
} from "../../src/plan-intelligence/analyze.js";
import { easyLong, GOOD_WEEKS, makeTestPlan, RACE_WEEK } from "../helpers.js";

describe("weeklyStats", () => {
  it("computes volume, long run, share and run days excluding the race", () => {
    const stats = weeklyStats(makeTestPlan([easyLong(20, 12), RACE_WEEK]));
    expect(stats[0]).toMatchObject({
      weekIndex: 1,
      volumeKm: 32,
      estimated: false,
      runDays: 2,
      restDays: 5,
      longRunKm: 12,
      longRunShare: 0.375,
      qualitySessions: 0,
      isRaceWeek: false,
    });
    expect(stats[1]).toMatchObject({ volumeKm: 6, runDays: 1, isRaceWeek: true, longRunKm: undefined });
  });

  it("estimates distance from interval work and counts unknown distances", () => {
    const stats = weeklyStats(
      makeTestPlan([
        [
          { day: 1, type: "intervals", intervals: [{ reps: 6, work: { distanceKm: 1 } }] },
          { day: 3, type: "easy", durationSec: 3000 },
          { day: 5, type: "cross", durationSec: 2400 },
        ],
      ]),
    );
    expect(stats[0]).toMatchObject({
      volumeKm: 6,
      estimated: true,
      unknownDistanceSessions: 1,
      plannedDurationSec: 3000,
      runDays: 2,
      restDays: 4,
      qualitySessions: 1,
    });
  });

  it("sessionDistance prefers the explicit total", () => {
    const plan = makeTestPlan([[{ day: 1, type: "intervals", distanceKm: 10, intervals: [{ reps: 6, work: { distanceKm: 1 } }] }]]);
    expect(sessionDistance(plan.weeks[0]!.sessions[0]!)).toEqual({ km: 10, estimated: false });
  });
});

describe("findPeakWeek / detectTaper", () => {
  it("finds the highest-volume non-race week (earliest on ties)", () => {
    const stats = weeklyStats(makeTestPlan([easyLong(20, 12), easyLong(22, 12), easyLong(22, 12), RACE_WEEK]));
    expect(findPeakWeek(stats)).toBe(2);
  });

  it("detects taper weeks after the peak, excluding the race week", () => {
    const stats = weeklyStats(makeTestPlan(GOOD_WEEKS));
    expect(findPeakWeek(stats)).toBe(6);
    expect(detectTaper(stats, 6)).toEqual([7]);
  });

  it("returns no taper when the last pre-race week is near peak volume", () => {
    const stats = weeklyStats(makeTestPlan([easyLong(20, 12), easyLong(22, 13), easyLong(21, 13), RACE_WEEK]));
    expect(detectTaper(stats, findPeakWeek(stats)!)).toEqual([]);
  });

  it("caps taper detection at 3 weeks", () => {
    const stats = weeklyStats(
      makeTestPlan([easyLong(30, 18), easyLong(25, 14), easyLong(24, 13), easyLong(23, 12), easyLong(22, 12), RACE_WEEK]),
    );
    expect(detectTaper(stats, 1)).toEqual([3, 4, 5]);
  });
});

describe("inferPhases", () => {
  it("infers base/build/peak/taper when no phases are declared", () => {
    const plan = makeTestPlan(GOOD_WEEKS);
    const stats = weeklyStats(plan);
    const phases = inferPhases(plan, stats, 6, [7]);
    expect(phases.map((p) => [p.weekIndex, p.name, p.source])).toEqual([
      [1, "base", "inferred"],
      [2, "base", "inferred"],
      [3, "build", "inferred"],
      [4, "build", "inferred"],
      [5, "peak", "inferred"],
      [6, "peak", "inferred"],
      [7, "taper", "inferred"],
      [8, "taper", "inferred"],
    ]);
  });

  it("returns only declared phases when any week declares one", () => {
    const plan = makeTestPlan(GOOD_WEEKS, { phases: ["base"] });
    expect(inferPhases(plan, weeklyStats(plan), 6, [7])).toEqual([{ weekIndex: 1, name: "base", source: "declared" }]);
  });
});

describe("analyzePlan", () => {
  it("summarizes the plan", () => {
    const analysis = analyzePlan(makeTestPlan(GOOD_WEEKS));
    expect(analysis.peakWeekIndex).toBe(6);
    expect(analysis.peakVolumeKm).toBe(43);
    expect(analysis.taperWeeks).toEqual([7]);
    expect(analysis.longRuns.peakKm).toBe(17);
    expect(analysis.longRuns.series).toHaveLength(7);
    expect(analysis.summary).toMatchObject({
      totalWeeks: 8,
      totalKm: 264,
      raceWeekIndex: 8,
      sessionsByType: { easy: 8, long: 7, race: 1 },
    });
  });

  it("honours a custom taper ratio", () => {
    expect(analyzePlan(makeTestPlan(GOOD_WEEKS), { taperRatio: 0.7 }).taperWeeks).toEqual([]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/plan-intelligence/analyze.test.ts`
Expected: FAIL. The module can't be resolved.

- [ ] **Step 3: Implement `src/plan-intelligence/analyze.ts`**

```ts
import { daysBetween } from "./dates.js";
import { round3 } from "./numbers.js";
import type { PhaseName, Session, SessionType, TrainingPlan, Week } from "./schema.js";

const NON_RUNNING: ReadonlySet<SessionType> = new Set(["rest", "cross", "race"]);
const QUALITY: ReadonlySet<SessionType> = new Set(["tempo", "intervals", "race_pace"]);

export const DEFAULT_TAPER_RATIO = 0.9;
const MAX_TAPER_WEEKS = 3;

export interface WeekStats {
  weekIndex: number;
  startDate: string;
  volumeKm: number;
  estimated: boolean;
  unknownDistanceSessions: number;
  plannedDurationSec: number;
  runDays: number;
  restDays: number;
  longRunKm?: number;
  longRunShare?: number;
  qualitySessions: number;
  isRaceWeek: boolean;
}

export interface PhaseAssignment {
  weekIndex: number;
  name: PhaseName;
  source: "declared" | "inferred";
}

export interface PlanAnalysis {
  weeks: WeekStats[];
  peakWeekIndex?: number;
  peakVolumeKm?: number;
  taperWeeks: number[];
  longRuns: { series: { weekIndex: number; km: number }[]; peakKm?: number };
  phases: PhaseAssignment[];
  summary: {
    totalWeeks: number;
    totalKm: number;
    sessionsByType: Partial<Record<SessionType, number>>;
    raceWeekIndex?: number;
  };
}

export function isRunningSession(session: Session): boolean {
  return !NON_RUNNING.has(session.type);
}

export function weekContains(week: Pick<Week, "startDate">, date: string): boolean {
  const offset = daysBetween(week.startDate, date);
  return offset >= 0 && offset <= 6;
}

/** Sum of reps × work distance over blocks that declare a work distance. */
export function intervalWorkKm(session: Session): number | undefined {
  let total = 0;
  let known = false;
  for (const block of session.intervals ?? []) {
    if (block.work.distanceKm !== undefined) {
      total += block.reps * block.work.distanceKm;
      known = true;
    }
  }
  return known ? round3(total) : undefined;
}

export function sessionDistance(session: Session): { km: number; estimated: boolean } | undefined {
  if (session.distanceKm !== undefined) return { km: session.distanceKm, estimated: false };
  const work = intervalWorkKm(session);
  return work === undefined ? undefined : { km: work, estimated: true };
}

export function weeklyStats(plan: TrainingPlan): WeekStats[] {
  return plan.weeks.map((week) => {
    const running = week.sessions.filter(isRunningSession);
    let volume = 0;
    let estimated = false;
    let unknown = 0;
    let duration = 0;
    for (const session of running) {
      const distance = sessionDistance(session);
      if (distance) {
        volume += distance.km;
        estimated ||= distance.estimated;
      } else {
        unknown++;
      }
      if (session.durationSec !== undefined) duration += session.durationSec;
    }
    const runDates = new Set(running.map((s) => s.date));
    const crossOnlyDates = new Set(week.sessions.filter((s) => s.type === "cross" && !runDates.has(s.date)).map((s) => s.date));
    const longs = running
      .filter((s) => s.type === "long")
      .map((s) => sessionDistance(s)?.km)
      .filter((km): km is number => km !== undefined);
    const longRunKm = longs.length > 0 ? Math.max(...longs) : undefined;
    const volumeKm = round3(volume);
    return {
      weekIndex: week.index,
      startDate: week.startDate,
      volumeKm,
      estimated,
      unknownDistanceSessions: unknown,
      plannedDurationSec: duration,
      runDays: runDates.size,
      restDays: 7 - runDates.size - crossOnlyDates.size,
      longRunKm,
      longRunShare: longRunKm !== undefined && volumeKm > 0 ? round3(longRunKm / volumeKm) : undefined,
      qualitySessions: running.filter((s) => QUALITY.has(s.type)).length,
      isRaceWeek: weekContains(week, plan.race.date),
    };
  });
}

export function findPeakWeek(stats: readonly WeekStats[]): number | undefined {
  let best: WeekStats | undefined;
  for (const week of stats) {
    if (!week.isRaceWeek && (!best || week.volumeKm > best.volumeKm)) best = week;
  }
  return best?.weekIndex;
}

export function detectTaper(stats: readonly WeekStats[], peakWeekIndex: number, taperRatio = DEFAULT_TAPER_RATIO): number[] {
  const peak = stats.find((w) => w.weekIndex === peakWeekIndex);
  if (!peak || peak.volumeKm <= 0) return [];
  const candidates = stats.filter((w) => !w.isRaceWeek);
  const taper: number[] = [];
  for (let i = candidates.length - 1; i >= 0 && taper.length < MAX_TAPER_WEEKS; i--) {
    const week = candidates[i]!;
    if (week.weekIndex <= peakWeekIndex || week.volumeKm > taperRatio * peak.volumeKm) break;
    taper.unshift(week.weekIndex);
  }
  return taper;
}

export function inferPhases(
  plan: TrainingPlan,
  stats: readonly WeekStats[],
  peakWeekIndex: number | undefined,
  taperWeeks: readonly number[],
): PhaseAssignment[] {
  const declared = plan.weeks.filter((w) => w.phase !== undefined);
  if (declared.length > 0) {
    return declared.map((w) => ({ weekIndex: w.index, name: w.phase!, source: "declared" }));
  }
  if (peakWeekIndex === undefined) return [];

  const phases = new Map<number, PhaseName>();
  for (const week of stats) {
    if (week.isRaceWeek || taperWeeks.includes(week.weekIndex)) phases.set(week.weekIndex, "taper");
  }
  for (const week of stats) {
    const isPeakOrBefore = week.weekIndex === peakWeekIndex || week.weekIndex === peakWeekIndex - 1;
    if (!phases.has(week.weekIndex) && (isPeakOrBefore || week.weekIndex > peakWeekIndex)) {
      phases.set(week.weekIndex, "peak");
    }
  }
  const before = stats.filter((w) => !phases.has(w.weekIndex)).map((w) => w.weekIndex);
  const baseCount = Math.ceil(before.length / 3);
  before.forEach((weekIndex, i) => phases.set(weekIndex, i < baseCount ? "base" : "build"));

  return [...phases.entries()]
    .sort(([a], [b]) => a - b)
    .map(([weekIndex, name]) => ({ weekIndex, name, source: "inferred" }));
}

export function analyzePlan(plan: TrainingPlan, options: { taperRatio?: number } = {}): PlanAnalysis {
  const weeks = weeklyStats(plan);
  const peakWeekIndex = findPeakWeek(weeks);
  const taperWeeks = peakWeekIndex === undefined ? [] : detectTaper(weeks, peakWeekIndex, options.taperRatio);
  const series = weeks
    .filter((w) => w.longRunKm !== undefined)
    .map((w) => ({ weekIndex: w.weekIndex, km: w.longRunKm! }));
  const sessionsByType: Partial<Record<SessionType, number>> = {};
  for (const session of plan.weeks.flatMap((w) => w.sessions)) {
    sessionsByType[session.type] = (sessionsByType[session.type] ?? 0) + 1;
  }
  return {
    weeks,
    peakWeekIndex,
    peakVolumeKm: weeks.find((w) => w.weekIndex === peakWeekIndex)?.volumeKm,
    taperWeeks,
    longRuns: { series, peakKm: series.length > 0 ? Math.max(...series.map((s) => s.km)) : undefined },
    phases: inferPhases(plan, weeks, peakWeekIndex, taperWeeks),
    summary: {
      totalWeeks: plan.weeks.length,
      totalKm: round3(weeks.reduce((sum, w) => sum + w.volumeKm, 0)),
      sessionsByType,
      raceWeekIndex: weeks.find((w) => w.isRaceWeek)?.weekIndex,
    },
  };
}
```

Note: `detectTaper` is called with `options.taperRatio`, which may be `undefined`. The default parameter then applies.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run tests/plan-intelligence/analyze.test.ts && npx tsc --noEmit`
Expected: PASS. Sanity-check `totalKm`: 32+34+36+38+41+43+34+6 = 264.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(plan-intelligence): add deterministic plan analysis"
```

### Task 10: Validation

**Files:**
- Create: `src/plan-intelligence/validate.ts`
- Test: `tests/plan-intelligence/validate.test.ts`

Rules and thresholds are defined in spec §8. Each rule gets at least one test that triggers it and one that doesn't. The non-triggering case for every rule is the `GOOD_WEEKS` plan, which yields zero issues.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { analyzePlan } from "../../src/plan-intelligence/analyze.js";
import { addDays } from "../../src/plan-intelligence/dates.js";
import type { IssueCode } from "../../src/plan-intelligence/issues.js";
import type { TrainingPlan } from "../../src/plan-intelligence/schema.js";
import { validatePlan, type ValidationConfig } from "../../src/plan-intelligence/validate.js";
import { type DaySession, easyLong, GOOD_WEEKS, makeTestPlan, RACE_WEEK, START, type TestPlanOptions } from "../helpers.js";

function issuesOf(plan: TrainingPlan, config: Partial<ValidationConfig> = {}, today?: string) {
  return validatePlan(plan, analyzePlan(plan), config, today);
}
function codesOf(plan: TrainingPlan, config: Partial<ValidationConfig> = {}, today?: string): IssueCode[] {
  return issuesOf(plan, config, today).map((i) => i.code);
}
function codes(weeks: DaySession[][], options: TestPlanOptions = {}): IssueCode[] {
  return codesOf(makeTestPlan(weeks, options));
}
function good(): TrainingPlan {
  return makeTestPlan(GOOD_WEEKS);
}

describe("validatePlan — baseline", () => {
  it("reports nothing for a well-formed plan", () => {
    expect(issuesOf(good())).toEqual([]);
  });
});

describe("validatePlan — errors", () => {
  it("NO_SESSIONS", () => {
    expect(codes([[{ day: 0, type: "rest" }]])).toContain("NO_SESSIONS");
  });

  it("START_NOT_MONDAY", () => {
    expect(codes(GOOD_WEEKS, { start: "2027-01-12" })).toContain("START_NOT_MONDAY");
  });

  it("START_AFTER_RACE", () => {
    const plan = good();
    plan.race.date = "2027-01-01";
    expect(codesOf(plan)).toContain("START_AFTER_RACE");
  });

  it("WEEK_INDEX_INVALID", () => {
    const plan = good();
    plan.weeks[2]!.index = 9;
    expect(codesOf(plan)).toContain("WEEK_INDEX_INVALID");
  });

  it("SESSION_OUTSIDE_WEEK", () => {
    const plan = good();
    plan.weeks[0]!.sessions[0]!.date = addDays(START, 10);
    expect(codesOf(plan)).toContain("SESSION_OUTSIDE_WEEK");
  });

  it("SESSION_AFTER_RACE", () => {
    const plan = good();
    plan.weeks.at(-1)!.sessions.push({ id: "x", date: addDays(plan.race.date, 1), type: "easy", distanceKm: 5 });
    expect(codesOf(plan)).toContain("SESSION_AFTER_RACE");
  });

  it("RACE_OUTSIDE_PLAN when race day is not in the last week", () => {
    expect(codes(GOOD_WEEKS, { raceDate: addDays(START, 8 * 7 + 6) })).toContain("RACE_OUTSIDE_PLAN");
    expect(codes([...GOOD_WEEKS, []])).not.toContain("RACE_OUTSIDE_PLAN");
    expect(codes([...GOOD_WEEKS, []], { raceDate: addDays(START, 8 * 7 - 1) })).toContain("RACE_OUTSIDE_PLAN");
  });

  it("RACE_SESSION_INVALID for duplicates or wrong date", () => {
    const duplicate = good();
    duplicate.weeks.at(-1)!.sessions.push({ id: "x", date: duplicate.race.date, type: "race" });
    expect(codesOf(duplicate)).toContain("RACE_SESSION_INVALID");

    const wrongDay = makeTestPlan([...GOOD_WEEKS.slice(0, 7), [{ day: 5, type: "race" }]]);
    expect(codesOf(wrongDay)).toContain("RACE_SESSION_INVALID");
  });

  it("DUPLICATE_DAY ignores rest sessions", () => {
    expect(codes([[{ day: 1, type: "easy", distanceKm: 8 }, { day: 1, type: "strides", distanceKm: 2 }]])).toContain("DUPLICATE_DAY");
    expect(codes([[{ day: 1, type: "easy", distanceKm: 8 }, { day: 1, type: "rest" }]])).not.toContain("DUPLICATE_DAY");
  });

  it("PACE_OUT_OF_RANGE and PACE_RANGE_INVERTED (session and per-rep targets)", () => {
    expect(codes([[{ day: 1, type: "easy", distanceKm: 8, target: { paceSecPerKm: { min: 100, max: 120 } } }]])).toContain(
      "PACE_OUT_OF_RANGE",
    );
    expect(
      codes([[{ day: 1, type: "intervals", distanceKm: 8, intervals: [{ reps: 4, work: { distanceKm: 1 }, target: { paceSecPerKm: { min: 700, max: 700 } } }] }]]),
    ).toContain("PACE_OUT_OF_RANGE");
    expect(codes([[{ day: 1, type: "easy", distanceKm: 8, target: { paceSecPerKm: { min: 360, max: 300 } } }]])).toContain(
      "PACE_RANGE_INVERTED",
    );
  });

  it("NON_POSITIVE_QUANTITY for distances, durations and reps", () => {
    expect(codes([[{ day: 1, type: "easy", distanceKm: 0 }]])).toContain("NON_POSITIVE_QUANTITY");
    expect(codes([[{ day: 1, type: "easy", durationSec: -60 }]])).toContain("NON_POSITIVE_QUANTITY");
    expect(codes([[{ day: 1, type: "intervals", distanceKm: 8, intervals: [{ reps: 0, work: { distanceKm: 1 } }] }]])).toContain(
      "NON_POSITIVE_QUANTITY",
    );
  });

  it("errors carry severity 'error' and session context", () => {
    const issue = issuesOf(makeTestPlan([[{ day: 1, type: "easy", distanceKm: 0 }]])).find((i) => i.code === "NON_POSITIVE_QUANTITY")!;
    expect(issue).toMatchObject({ severity: "error", weekIndex: 1, sessionId: "2027-01-12-1" });
  });
});

describe("validatePlan — warnings", () => {
  it("VOLUME_JUMP against the max of the previous 3 weeks, above the floor", () => {
    expect(codes([easyLong(20, 12), easyLong(26, 14), RACE_WEEK])).toContain("VOLUME_JUMP");
    expect(codes([easyLong(5, 3), easyLong(8, 4), RACE_WEEK])).not.toContain("VOLUME_JUMP");
    // 32 → 34 → 26 (recovery) → 36: baseline is max(32, 34, 26) = 34, limit 37.4.
    expect(codes([easyLong(20, 12), easyLong(21, 13), easyLong(16, 10), easyLong(22, 14), RACE_WEEK])).not.toContain("VOLUME_JUMP");
  });

  it("VOLUME_JUMP respects config overrides", () => {
    const plan = makeTestPlan([easyLong(20, 12), easyLong(26, 14), RACE_WEEK]);
    expect(codesOf(plan, { volumeJumpRatio: 1.5 })).not.toContain("VOLUME_JUMP");
  });

  it("LONG_RUN_MISSING skips the peak rules", () => {
    const result = codes([[{ day: 1, type: "easy", distanceKm: 8 }], RACE_WEEK]);
    expect(result).toContain("LONG_RUN_MISSING");
    expect(result).not.toContain("LONG_RUN_PEAK_LOW");
  });

  it("LONG_RUN_PEAK_LOW and LONG_RUN_PEAK_HIGH", () => {
    expect(codes([easyLong(20, 12), RACE_WEEK])).toContain("LONG_RUN_PEAK_LOW");
    expect(codes([easyLong(45, 26), RACE_WEEK])).toContain("LONG_RUN_PEAK_HIGH");
  });

  it("LONG_RUN_SHARE_HIGH", () => {
    expect(codes([easyLong(10, 16), RACE_WEEK])).toContain("LONG_RUN_SHARE_HIGH");
  });

  it("NO_TAPER", () => {
    expect(codes([easyLong(20, 16), easyLong(21, 16), RACE_WEEK])).toContain("NO_TAPER");
  });

  it("NO_REST_DAY", () => {
    const everyDay = [0, 1, 2, 3, 4, 5, 6].map((day): DaySession => ({ day, type: "easy", distanceKm: 5 }));
    expect(codes([everyDay, RACE_WEEK])).toContain("NO_REST_DAY");
  });

  it("PHASES_PARTIAL", () => {
    const issues = issuesOf(makeTestPlan(GOOD_WEEKS, { phases: ["base"] })).filter((i) => i.code === "PHASES_PARTIAL");
    expect(issues).toHaveLength(7);
  });

  it("UNKNOWN_DISTANCE for running sessions only", () => {
    expect(codes([[{ day: 1, type: "easy", durationSec: 3000 }], RACE_WEEK])).toContain("UNKNOWN_DISTANCE");
    expect(codes([[{ day: 1, type: "cross", durationSec: 3000 }], RACE_WEEK])).not.toContain("UNKNOWN_DISTANCE");
  });

  it("TOTAL_BELOW_INTERVALS", () => {
    expect(
      codes([[{ day: 1, type: "intervals", distanceKm: 2, intervals: [{ reps: 6, work: { distanceKm: 1 } }] }], RACE_WEEK]),
    ).toContain("TOTAL_BELOW_INTERVALS");
  });

  it("AI_UNCONFIRMED", () => {
    expect(codes(GOOD_WEEKS, { origin: "ai" })).toEqual(["AI_UNCONFIRMED"]);
  });

  it("RACE_DATE_IN_PAST only when today is provided", () => {
    expect(codesOf(good(), {}, "2030-01-01")).toEqual(["RACE_DATE_IN_PAST"]);
    expect(codesOf(good(), {}, "2027-01-01")).toEqual([]);
    expect(codesOf(good())).toEqual([]);
  });

  it("warnings carry severity 'warning'", () => {
    const issue = issuesOf(makeTestPlan(GOOD_WEEKS, { origin: "ai" }))[0]!;
    expect(issue.severity).toBe("warning");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/plan-intelligence/validate.test.ts`
Expected: FAIL. The module can't be resolved.

- [ ] **Step 3: Implement `src/plan-intelligence/validate.ts`**

```ts
import { intervalWorkKm, isRunningSession, type PlanAnalysis, sessionDistance, weekContains } from "./analyze.js";
import { isoWeekday } from "./dates.js";
import type { ErrorCode, ValidationIssue, WarningCode } from "./issues.js";
import { formatPace } from "./numbers.js";
import type { PaceRange, Session, TrainingPlan, Week } from "./schema.js";

export interface ValidationConfig {
  paceMinSecPerKm: number;
  paceMaxSecPerKm: number;
  volumeJumpRatio: number;
  volumeJumpFloorKm: number;
  longRunMinKm: number;
  longRunMaxKm: number;
  longRunShareMax: number;
  taperRatio: number;
}

export const DEFAULT_VALIDATION_CONFIG: Readonly<ValidationConfig> = Object.freeze({
  paceMinSecPerKm: 150,
  paceMaxSecPerKm: 600,
  volumeJumpRatio: 1.1,
  volumeJumpFloorKm: 15,
  longRunMinKm: 16,
  longRunMaxKm: 24,
  longRunShareMax: 0.4,
  taperRatio: 0.9,
});

interface IssueContext {
  weekIndex?: number;
  session?: Session;
}

const pct = (ratio: number) => `${Math.round(ratio * 100)}%`;

export function validatePlan(
  plan: TrainingPlan,
  analysis: PlanAnalysis,
  config: Partial<ValidationConfig> = {},
  today?: string,
): ValidationIssue[] {
  const cfg: ValidationConfig = { ...DEFAULT_VALIDATION_CONFIG, ...config };
  const issues: ValidationIssue[] = [];
  const push = (severity: "error" | "warning", code: ErrorCode | WarningCode, message: string, ctx: IssueContext) => {
    issues.push({
      code,
      severity,
      message,
      ...(ctx.weekIndex !== undefined ? { weekIndex: ctx.weekIndex } : {}),
      ...(ctx.session ? { sessionId: ctx.session.id } : {}),
      ...(ctx.session?.sourceRef ? { sourceRef: ctx.session.sourceRef } : {}),
    });
  };
  const error = (code: ErrorCode, message: string, ctx: IssueContext = {}) => push("error", code, message, ctx);
  const warn = (code: WarningCode, message: string, ctx: IssueContext = {}) => push("warning", code, message, ctx);

  const entries: { week: Week; session: Session }[] = plan.weeks.flatMap((week) =>
    week.sessions.map((session) => ({ week, session })),
  );
  const { race } = plan;

  // ---- Errors ----
  if (!entries.some(({ session }) => isRunningSession(session))) {
    error("NO_SESSIONS", "The plan contains no running sessions.");
  }
  if (isoWeekday(plan.startDate) !== 0) {
    error("START_NOT_MONDAY", `Plan start date ${plan.startDate} is not a Monday.`);
  }
  if (plan.startDate >= race.date) {
    error("START_AFTER_RACE", `Plan start date ${plan.startDate} is not before race day ${race.date}.`);
  }
  const indices = plan.weeks.map((w) => w.index).sort((a, b) => a - b);
  if (indices.some((value, i) => value !== i + 1)) {
    error("WEEK_INDEX_INVALID", `Week numbers must run 1..${indices.length} without gaps or duplicates (found ${indices.join(", ")}).`);
  }
  for (const { week, session } of entries) {
    const ctx = { weekIndex: week.index, session };
    if (!weekContains(week, session.date)) {
      error("SESSION_OUTSIDE_WEEK", `Session on ${session.date} is outside week ${week.index} (${week.startDate} + 6 days).`, ctx);
    }
    if (session.type !== "race" && session.date > race.date) {
      error("SESSION_AFTER_RACE", `Session on ${session.date} is scheduled after race day ${race.date}.`, ctx);
    }
  }
  const lastWeek = plan.weeks.at(-1);
  if (!lastWeek || !weekContains(lastWeek, race.date)) {
    error("RACE_OUTSIDE_PLAN", `Race day ${race.date} must fall in the last week of the plan.`);
  }
  const raceSessions = entries.filter(({ session }) => session.type === "race");
  if (raceSessions.length > 1) {
    error("RACE_SESSION_INVALID", `The plan contains ${raceSessions.length} race sessions; only one is allowed.`);
  }
  for (const { week, session } of raceSessions) {
    if (session.date !== race.date) {
      error("RACE_SESSION_INVALID", `Race session on ${session.date} does not match race day ${race.date}.`, { weekIndex: week.index, session });
    }
  }
  const byDate = new Map<string, { week: Week; session: Session }[]>();
  for (const entry of entries) {
    if (entry.session.type === "rest") continue;
    byDate.set(entry.session.date, [...(byDate.get(entry.session.date) ?? []), entry]);
  }
  for (const [date, list] of byDate) {
    if (list.length > 1) {
      const second = list[1]!;
      error("DUPLICATE_DAY", `${list.length} sessions are scheduled on ${date}; double sessions are not supported.`, {
        weekIndex: second.week.index,
        session: second.session,
      });
    }
  }
  for (const { week, session } of entries) {
    const ctx = { weekIndex: week.index, session };
    const paces: PaceRange[] = [session.target?.paceSecPerKm, ...(session.intervals ?? []).map((b) => b.target?.paceSecPerKm)].filter(
      (p): p is PaceRange => p !== undefined,
    );
    for (const pace of paces) {
      if ([pace.min, pace.max].some((v) => v < cfg.paceMinSecPerKm || v > cfg.paceMaxSecPerKm)) {
        error(
          "PACE_OUT_OF_RANGE",
          `Pace ${formatPace(pace.min)}-${formatPace(pace.max)} min/km is outside ${formatPace(cfg.paceMinSecPerKm)}-${formatPace(cfg.paceMaxSecPerKm)} min/km.`,
          ctx,
        );
      }
      if (pace.min > pace.max) {
        error("PACE_RANGE_INVERTED", `Pace range ${formatPace(pace.min)}-${formatPace(pace.max)} is inverted (min > max).`, ctx);
      }
    }
    const quantities: [string, number | undefined][] = [
      ["distance", session.distanceKm],
      ["duration", session.durationSec],
      ...(session.intervals ?? []).flatMap((b): [string, number | undefined][] => [
        ["reps", b.reps],
        ["interval distance", b.work.distanceKm],
        ["interval duration", b.work.durationSec],
        ["recovery distance", b.recovery?.distanceKm],
        ["recovery duration", b.recovery?.durationSec],
      ]),
    ];
    const bad = quantities.filter(([, v]) => v !== undefined && v <= 0).map(([name]) => name);
    if (bad.length > 0) {
      error("NON_POSITIVE_QUANTITY", `Session on ${session.date} has non-positive ${[...new Set(bad)].join(", ")}.`, ctx);
    }
  }
  if (race.goalTimeSec !== undefined && race.goalTimeSec <= 0) {
    error("NON_POSITIVE_QUANTITY", "Race goal time must be positive.");
  }

  // ---- Warnings ----
  const trainingWeeks = analysis.weeks.filter((w) => !w.isRaceWeek);
  trainingWeeks.forEach((week, i) => {
    if (i === 0) return;
    const baseline = Math.max(...trainingWeeks.slice(Math.max(0, i - 3), i).map((w) => w.volumeKm));
    if (baseline >= cfg.volumeJumpFloorKm && week.volumeKm > cfg.volumeJumpRatio * baseline) {
      warn(
        "VOLUME_JUMP",
        `Week ${week.weekIndex} volume ${week.volumeKm} km is ${pct(week.volumeKm / baseline - 1)} above the recent baseline of ${baseline} km.`,
        { weekIndex: week.weekIndex },
      );
    }
  });

  const peakLong = analysis.longRuns.peakKm;
  if (peakLong === undefined) {
    warn("LONG_RUN_MISSING", "The plan has no long runs; long-run progression cannot be evaluated.");
  } else if (peakLong < cfg.longRunMinKm) {
    warn("LONG_RUN_PEAK_LOW", `The longest long run is ${peakLong} km, below ${cfg.longRunMinKm} km.`);
  } else if (peakLong > cfg.longRunMaxKm) {
    warn("LONG_RUN_PEAK_HIGH", `The longest long run is ${peakLong} km, above ${cfg.longRunMaxKm} km.`);
  }

  for (const week of analysis.weeks) {
    if (week.longRunShare !== undefined && week.longRunShare > cfg.longRunShareMax) {
      warn(
        "LONG_RUN_SHARE_HIGH",
        `Week ${week.weekIndex}: the long run is ${pct(week.longRunShare)} of weekly volume (max ${pct(cfg.longRunShareMax)}).`,
        { weekIndex: week.weekIndex },
      );
    }
    if (week.runDays === 7) {
      warn("NO_REST_DAY", `Week ${week.weekIndex} has no rest day.`, { weekIndex: week.weekIndex });
    }
  }

  if (analysis.taperWeeks.length === 0) {
    warn("NO_TAPER", "No taper detected: the weeks before race week do not reduce volume below the peak.");
  }

  const declared = plan.weeks.filter((w) => w.phase !== undefined).length;
  if (declared > 0 && declared < plan.weeks.length) {
    for (const week of plan.weeks.filter((w) => w.phase === undefined)) {
      warn("PHASES_PARTIAL", `Week ${week.index} has no phase while other weeks declare one.`, { weekIndex: week.index });
    }
  }

  for (const { week, session } of entries) {
    if (!isRunningSession(session)) continue;
    const ctx = { weekIndex: week.index, session };
    if (!sessionDistance(session)) {
      warn("UNKNOWN_DISTANCE", `Session on ${session.date} has no distance; weekly volume may be underestimated.`, ctx);
    }
    const work = intervalWorkKm(session);
    if (session.distanceKm !== undefined && work !== undefined && session.distanceKm < work) {
      warn("TOTAL_BELOW_INTERVALS", `Session on ${session.date}: total ${session.distanceKm} km is less than interval work ${work} km.`, ctx);
    }
  }

  if (plan.origin === "ai" && !plan.confirmedByAthlete) {
    warn("AI_UNCONFIRMED", "This plan was extracted by AI and has not been confirmed by the athlete yet.");
  }
  if (today !== undefined && race.date < today) {
    warn("RACE_DATE_IN_PAST", `Race day ${race.date} is before ${today}.`);
  }

  return issues;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run tests/plan-intelligence/validate.test.ts && npx tsc --noEmit`
Expected: PASS. If the baseline test fails, print the issues and fix the rule. Don't change `GOOD_WEEKS`: it's tuned to satisfy every rule.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(plan-intelligence): add deterministic plan validation rules"
```

### Task 11: Pipeline

**Files:**
- Create: `src/plan-intelligence/pipeline.ts`
- Test: `tests/plan-intelligence/pipeline.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { ParseErrors, SchemaError } from "../../src/errors.js";
import { buildPlan, evaluatePlan } from "../../src/plan-intelligence/pipeline.js";

const TEXT = `race: Test Half 2027-01-24\nstart: 2027-01-11\n## Week 1\nTue: easy 8km\nSun: long 14km\n## Week 2\nTue: easy 6km`;

describe("pipeline", () => {
  it("builds, analyzes and validates a text plan", () => {
    const result = buildPlan(TEXT, "text", { origin: "structured" });
    expect(result.plan.origin).toBe("structured");
    expect(result.plan.weeks[1]!.sessions.at(-1)!.type).toBe("race");
    expect(result.analysis.summary.totalWeeks).toBe(2);
    expect(result.issues.map((i) => i.code)).toContain("LONG_RUN_PEAK_LOW");
  });

  it("builds a JSON plan with AI origin", () => {
    const json = JSON.stringify(buildPlanInputFromText());
    const result = buildPlan(json, "json", { origin: "ai" });
    expect(result.plan.confirmedByAthlete).toBe(false);
    expect(result.issues.map((i) => i.code)).toContain("AI_UNCONFIRMED");
  });

  it("propagates parse and schema errors", () => {
    expect(() => buildPlan("nonsense", "text", { origin: "structured" })).toThrow(ParseErrors);
    expect(() => buildPlan("{}", "json", { origin: "structured" })).toThrow(SchemaError);
  });

  it("passes today and config to validation", () => {
    const { plan } = buildPlan(TEXT, "text", { origin: "structured" });
    expect(evaluatePlan(plan, { today: "2030-01-01" }).issues.map((i) => i.code)).toContain("RACE_DATE_IN_PAST");
    expect(evaluatePlan(plan, { config: { longRunMinKm: 10 } }).issues.map((i) => i.code)).not.toContain("LONG_RUN_PEAK_LOW");
  });
});

function buildPlanInputFromText() {
  return {
    schemaVersion: 1,
    race: { name: "Test Half", date: "2027-01-24", distanceKm: 21.097 },
    startDate: "2027-01-11",
    weeks: [
      { index: 1, sessions: [{ date: "2027-01-12", type: "easy", distanceKm: 8 }] },
      { index: 2, sessions: [{ date: "2027-01-19", type: "easy", distanceKm: 6 }] },
    ],
  };
}
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/plan-intelligence/pipeline.test.ts`
Expected: FAIL. The module can't be resolved.

- [ ] **Step 3: Implement `src/plan-intelligence/pipeline.ts`**

```ts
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
```

- [ ] **Step 4: Run all tests to verify they pass**

Run: `npx vitest run && npx tsc --noEmit && npx eslint .`
Expected: PASS. Lint is clean.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(plan-intelligence): add build/evaluate pipeline"
```

---

## Chunk 4: Examples, storage, service, CLI, docs

### Task 12: Example plans

**Files:**
- Create: `examples/half-marathon-12w-en.txt`, `examples/half-marathon-12w-it.txt`, `examples/half-marathon-12w.json`
- Test: `tests/examples.test.ts`

All examples are fictional. Every example must produce **zero issues**, errors or warnings, when evaluated with `today = 2027-01-01`.

The weekly design is the same in every example: Mon rest, Tue easy, Thu quality, Sat easy, Sun long.
- **Weekly volumes:** 36, 38, 40, 33, 43, 46, 48, 38, 50, 51 (peak), 38 (taper), then race week.
- **Long runs:** 12, 14, 15, 12, 16, 17, 18, 14, 19, 20, 14 km. The peak long run is 20 km and every long run stays under 40% of its week.

- [ ] **Step 1: Write the failing test** `tests/examples.test.ts`

```ts
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseJsonPlan } from "../src/plan-intelligence/parsers/json.js";
import { parseTextPlan } from "../src/plan-intelligence/parsers/text.js";
import { buildPlan } from "../src/plan-intelligence/pipeline.js";

const DIR = fileURLToPath(new URL("../examples/", import.meta.url));
const read = (name: string) => readFileSync(`${DIR}${name}`, "utf8");
const files = readdirSync(DIR).filter((f) => /\.(txt|json)$/.test(f));

describe("examples", () => {
  it("contains the three reference plans", () => {
    expect(files.sort()).toEqual(["half-marathon-12w-en.txt", "half-marathon-12w-it.txt", "half-marathon-12w.json"]);
  });

  it.each(files)("%s produces zero issues", (file) => {
    const result = buildPlan(read(file), file.endsWith(".json") ? "json" : "text", { origin: "structured", today: "2027-01-01" });
    expect(result.issues).toEqual([]);
    expect(result.analysis.summary.totalWeeks).toBe(12);
    expect(result.analysis.peakWeekIndex).toBe(10);
    expect(result.analysis.taperWeeks).toEqual([11]);
    expect(result.analysis.longRuns.peakKm).toBe(20);
  });

  it("the Italian example infers phases; the English one declares them", () => {
    const it_ = buildPlan(read("half-marathon-12w-it.txt"), "text", { origin: "structured" });
    expect(it_.analysis.phases.every((p) => p.source === "inferred")).toBe(true);
    const en = buildPlan(read("half-marathon-12w-en.txt"), "text", { origin: "structured" });
    expect(en.analysis.phases.map((p) => p.name)).toEqual([
      "base", "base", "base", "base", "build", "build", "build", "build", "peak", "peak", "taper", "taper",
    ]);
  });

  it("the JSON example mirrors the English text example", () => {
    const text = parseTextPlan(read("half-marathon-12w-en.txt"));
    const expected = {
      ...text,
      race: { ...text.race, name: "Example City Half (JSON)" },
      weeks: text.weeks.map((w) => ({ ...w, sessions: w.sessions.map(({ sourceRef: _sourceRef, ...s }) => s) })),
    };
    expect(parseJsonPlan(read("half-marathon-12w.json"))).toEqual(expected);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/examples.test.ts`
Expected: FAIL. `examples/` does not exist.

- [ ] **Step 3: Create `examples/half-marathon-12w-en.txt`**

```text
# HALFONE example plan (fictional) — 12 weeks, English keywords.
race: Example City Half 2027-04-04 goal 1:45:00
start: 2027-01-11

## Week 1 [base]
Mon: rest
Tue: easy 8km @5:45-6:05
Thu: intervals 10km 6x1km @4:35 rec 2min jog -- warm-up and cool-down included
Sat: easy 6km
Sun: long 12km Z2

## Week 2 [base]
Mon: rest
Tue: easy 8km
Thu: tempo 10km @5:05-5:15
Sat: easy 6km
Sun: long 14km Z2

## Week 3 [base]
Mon: rest
Tue: easy 9km
Thu: intervals 10km 5x1200m @4:35 rec 90s jog
Sat: easy 6km
Sun: long 15km Z2

## Week 4 [base]
# Recovery week
Mon: rest
Tue: easy 7km
Thu: tempo 8km @5:10
Sat: easy 6km
Sun: long 12km Z2

## Week 5 [build]
Mon: rest
Tue: easy 9km
Thu: intervals 11km 8x800m @4:30 rec 400m jog
Sat: easy 7km
Sun: long 16km Z2

## Week 6 [build]
Mon: rest
Tue: easy 10km
Thu: race pace 12km @4:55-5:00
Sat: easy 7km
Sun: long 17km Z2

## Week 7 [build]
Mon: rest
Tue: easy 10km
Thu: intervals 12km 6x1km @4:35 rec 2min jog
Sat: easy 8km
Sun: long 18km Z2

## Week 8 [build]
# Recovery week
Mon: rest
Tue: easy 8km
Thu: tempo 10km @5:05-5:15
Sat: easy 6km
Sun: long 14km Z2

## Week 9 [peak]
Mon: rest
Tue: easy 10km
Thu: race pace 13km @4:55-5:00
Sat: easy 8km
Sun: long 19km Z2

## Week 10 [peak]
Mon: rest
Tue: easy 10km
Thu: intervals 13km 5x2km @4:45 rec 3min jog
Sat: easy 8km
Sun: long 20km Z2

## Week 11 [taper]
Mon: rest
Tue: easy 8km
Thu: race pace 10km @4:55-5:00
Sat: easy 6km
Sun: long 14km Z2

## Week 12 [taper]
Mon: rest
Tue: easy 6km
Thu: race pace 6km @4:55-5:00
Fri: strides 4km 4x100m rec 60s walk
Sun: race 21.097km -- race day
```

- [ ] **Step 4: Create `examples/half-marathon-12w-it.txt`**

This has the same numbers as the English example, with Italian keywords and **no declared phases**, so analysis infers them.

```text
# Piano di esempio HALFONE (fittizio) — 12 settimane, parole chiave in italiano.
# Nessuna fase dichiarata: HALFONE le deduce.
gara: Mezza di Esempio 2027-04-04 obiettivo 1:45:00
inizio: 2027-01-11

## Settimana 1
Lun: riposo
Mar: corsa lenta 8km @5:45-6:05
Gio: ripetute 10km 6x1km @4:35 rec 2min jog -- riscaldamento e defaticamento inclusi
Sab: facile 6km
Dom: lungo 12km Z2

## Settimana 2
Lun: riposo
Mar: corsa lenta 8km
Gio: medio 10km @5:05-5:15
Sab: facile 6km
Dom: lungo 14km Z2

## Settimana 3
Lun: riposo
Mar: corsa lenta 9km
Gio: ripetute 10km 5x1200m @4:35 rec 90s jog
Sab: facile 6km
Dom: lungo 15km Z2

## Settimana 4
Lun: riposo
Mar: corsa lenta 7km
Gio: medio 8km @5:10
Sab: facile 6km
Dom: lungo 12km Z2

## Settimana 5
Lun: riposo
Mar: corsa lenta 9km
Gio: ripetute 11km 8x800m @4:30 rec 400m jog
Sab: facile 7km
Dom: lungo 16km Z2

## Settimana 6
Lun: riposo
Mar: corsa lenta 10km
Gio: ritmo gara 12km @4:55-5:00
Sab: facile 7km
Dom: lungo 17km Z2

## Settimana 7
Lun: riposo
Mar: corsa lenta 10km
Gio: ripetute 12km 6x1km @4:35 rec 2min jog
Sab: facile 8km
Dom: lungo 18km Z2

## Settimana 8
Lun: riposo
Mar: corsa lenta 8km
Gio: medio 10km @5:05-5:15
Sab: facile 6km
Dom: lungo 14km Z2

## Settimana 9
Lun: riposo
Mar: corsa lenta 10km
Gio: ritmo gara 13km @4:55-5:00
Sab: facile 8km
Dom: lunghissimo 19km Z2

## Settimana 10
Lun: riposo
Mar: corsa lenta 10km
Gio: ripetute 13km 5x2km @4:45 rec 3min jog
Sab: facile 8km
Dom: lunghissimo 20km Z2

## Settimana 11
Lun: riposo
Mar: corsa lenta 8km
Gio: ritmo gara 10km @4:55-5:00
Sab: facile 6km
Dom: lungo 14km Z2

## Settimana 12
Lun: riposo
Mar: corsa lenta 6km
Gio: ritmo gara 6km @4:55-5:00
Ven: allunghi 4km 4x100m rec 60s walk
Dom: gara 21.097km -- giorno di gara
```

- [ ] **Step 5: Generate `examples/half-marathon-12w.json` from the English example**

The JSON example is derived, never hand-edited. Generate it with a throwaway script:

```bash
cat > /tmp/halfone-gen.ts <<'TS'
import { readFileSync, writeFileSync } from "node:fs";
import { parseTextPlan } from "./src/plan-intelligence/parsers/text.js";
const text = parseTextPlan(readFileSync("examples/half-marathon-12w-en.txt", "utf8"));
const json = {
  ...text,
  race: { ...text.race, name: "Example City Half (JSON)" },
  weeks: text.weeks.map((w) => ({ ...w, sessions: w.sessions.map(({ sourceRef: _s, ...s }) => s) })),
};
writeFileSync("examples/half-marathon-12w.json", `${JSON.stringify(json, null, 2)}\n`);
TS
cp /tmp/halfone-gen.ts ./halfone-gen.ts && npx tsx ./halfone-gen.ts; rm -f ./halfone-gen.ts /tmp/halfone-gen.ts
```

Expected: `examples/half-marathon-12w.json` exists and starts with `"schemaVersion": 1`.

- [ ] **Step 6: Run the test to verify it passes**

Run: `npx vitest run tests/examples.test.ts`
Expected: PASS. If an example reports an issue, fix the **example**, not the rules. The numbers above were checked against every threshold in spec §8.

- [ ] **Step 7: Commit (two commits)**

```bash
git add examples/half-marathon-12w-en.txt examples/half-marathon-12w-it.txt
git commit -m "docs(examples): add fictional 12-week plans in English and Italian"
git add examples/half-marathon-12w.json tests/examples.test.ts
git commit -m "test(examples): verify example plans produce zero issues"
```

### Task 13: Plan store

**Files:**
- Create: `src/storage/plan-store.ts`
- Test: `tests/storage/plan-store.test.ts`

The layout and rules are in spec §9:
- **Immutable files** (source, versions, analyses) are written exclusively. The data goes to a tmp file first, which is then `link`ed into place, so an existing target fails with `EEXIST`.
- **Pointer files** (`current.json`, `active.json`) are replaced atomically: write a tmp file, then `rename` it over the target.
- **`createPlan`** builds `plans/<id>.tmp/` and renames the whole directory into place.
- **Plan ids** must match `^[a-z0-9][a-z0-9-]*$`. This also blocks path traversal from CLI arguments.

- [ ] **Step 1: Write the failing test**

```ts
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { IntegrityError, PlanStateError, VersionConflictError, VersionExistsError } from "../../src/errors.js";
import { evaluatePlan } from "../../src/plan-intelligence/pipeline.js";
import type { TrainingPlan } from "../../src/plan-intelligence/schema.js";
import { sha256Hex } from "../../src/storage/canonical-json.js";
import { createVersionRecord, type NewPlan, PlanStore } from "../../src/storage/plan-store.js";
import { GOOD_WEEKS, makeTestPlan } from "../helpers.js";

const ID = "2027-03-06-test-half";
const SOURCE = new Uint8Array([0xef, 0xbb, 0xbf, 0x72, 0x61, 0x63, 0x65, 0xff]);

let dir: string;
let store: PlanStore;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "halfone-store-"));
  store = new PlanStore(dir);
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function newPlan(plan: TrainingPlan = makeTestPlan(GOOD_WEEKS)): NewPlan {
  const { analysis, issues } = evaluatePlan(plan);
  return {
    source: { filename: "plan.txt", bytes: SOURCE },
    meta: { filename: "plan.txt", sha256: sha256Hex(SOURCE), importedAt: "2027-01-01T00:00:00.000Z", format: "text" },
    version: createVersionRecord({ version: 1, parentVersion: null, createdBy: "import", createdAt: "2027-01-01T00:00:00.000Z", plan }),
    analysis: { analysis, issues, evaluatedOn: "2027-01-01" },
  };
}

function nextVersion(plan: TrainingPlan, version: number) {
  const { analysis, issues } = evaluatePlan(plan);
  return {
    record: createVersionRecord({ version, parentVersion: version - 1, createdBy: "confirmation", createdAt: "2027-01-02T00:00:00.000Z", plan }),
    analysis: { analysis, issues },
  };
}

describe("PlanStore — create and read", () => {
  it("round-trips the first version, analysis and source metadata", async () => {
    const data = newPlan();
    await store.createPlan(ID, data);
    const record = await store.readCurrent(ID);
    expect(record).toEqual(JSON.parse(JSON.stringify(data.version)));
    expect(await store.currentVersion(ID)).toBe(1);
    expect((await store.readAnalysis(ID, 1)).evaluatedOn).toBe("2027-01-01");
    expect(await store.readSourceMeta(ID)).toEqual(data.meta);
  });

  it("preserves the original source byte-for-byte", async () => {
    await store.createPlan(ID, newPlan());
    expect(new Uint8Array(await readFile(join(dir, "plans", ID, "source", "plan.txt")))).toEqual(SOURCE);
  });

  it("refuses to create a plan that already exists", async () => {
    await store.createPlan(ID, newPlan());
    await expect(store.createPlan(ID, newPlan())).rejects.toBeInstanceOf(VersionExistsError);
  });

  it("cleans up stale tmp directories and ignores them when listing", async () => {
    await mkdir(join(dir, "plans", `${ID}.tmp`, "junk"), { recursive: true });
    await mkdir(join(dir, "plans", "other.tmp"), { recursive: true });
    await store.createPlan(ID, newPlan());
    expect(await store.listPlans()).toEqual([ID]);
  });

  it("rejects invalid plan ids", async () => {
    await expect(store.createPlan("../evil", newPlan())).rejects.toBeInstanceOf(PlanStateError);
    await expect(store.readCurrent("../evil")).rejects.toBeInstanceOf(PlanStateError);
  });

  it("reports unknown plans as PlanStateError", async () => {
    await expect(store.readCurrent("missing")).rejects.toBeInstanceOf(PlanStateError);
  });
});

describe("PlanStore — integrity", () => {
  it("detects a tampered version file", async () => {
    await store.createPlan(ID, newPlan());
    const path = join(dir, "plans", ID, "versions", "v1.json");
    const record = JSON.parse(await readFile(path, "utf8"));
    record.plan.weeks[0].sessions[0].distanceKm = 99;
    await writeFile(path, JSON.stringify(record));
    await expect(store.readVersion(ID, 1)).rejects.toBeInstanceOf(IntegrityError);
  });

  it("treats an unparseable or invalid version file as an integrity failure", async () => {
    await store.createPlan(ID, newPlan());
    const path = join(dir, "plans", ID, "versions", "v1.json");
    await writeFile(path, "{ broken");
    await expect(store.readVersion(ID, 1)).rejects.toBeInstanceOf(IntegrityError);
    await writeFile(path, JSON.stringify({ version: 1 }));
    await expect(store.readVersion(ID, 1)).rejects.toBeInstanceOf(IntegrityError);
  });
});

describe("PlanStore — versions", () => {
  it("appends the next version without touching earlier ones", async () => {
    const data = newPlan(makeTestPlan(GOOD_WEEKS, { origin: "ai" }));
    await store.createPlan(ID, data);
    const { record, analysis } = nextVersion({ ...data.version.plan, confirmedByAthlete: true }, 2);
    await store.appendVersion(ID, record, analysis);
    expect(await store.currentVersion(ID)).toBe(2);
    expect((await store.readCurrent(ID)).plan.confirmedByAthlete).toBe(true);
    expect((await store.readVersion(ID, 1)).plan.confirmedByAthlete).toBe(false);
  });

  it("rejects out-of-sequence versions", async () => {
    const data = newPlan();
    await store.createPlan(ID, data);
    const { record, analysis } = nextVersion(data.version.plan, 3);
    await expect(store.appendVersion(ID, record, analysis)).rejects.toBeInstanceOf(VersionConflictError);
  });

  it("never overwrites an existing version file", async () => {
    const data = newPlan();
    await store.createPlan(ID, data);
    await writeFile(join(dir, "plans", ID, "versions", "v2.json"), "{}");
    const { record, analysis } = nextVersion(data.version.plan, 2);
    await expect(store.appendVersion(ID, record, analysis)).rejects.toBeInstanceOf(VersionExistsError);
    expect(await store.currentVersion(ID)).toBe(1);
  });
});

describe("PlanStore — active plan and lookup", () => {
  it("gets and sets the active plan", async () => {
    expect(await store.getActive()).toBeUndefined();
    await store.createPlan(ID, newPlan());
    await store.setActive(ID);
    expect(await store.getActive()).toBe(ID);
  });

  it("refuses to activate an unknown plan", async () => {
    await expect(store.setActive("missing")).rejects.toBeInstanceOf(PlanStateError);
  });

  it("finds plans by source hash", async () => {
    await store.createPlan(ID, newPlan());
    expect(await store.findBySourceHash(sha256Hex(SOURCE))).toBe(ID);
    expect(await store.findBySourceHash("0".repeat(64))).toBeUndefined();
  });

  it("allocates a suffixed id on collision", async () => {
    expect(await store.allocatePlanId(ID)).toBe(ID);
    await store.createPlan(ID, newPlan());
    expect(await store.allocatePlanId(ID)).toBe(`${ID}-2`);
  });

  it("lists nothing for an empty data directory", async () => {
    expect(await store.listPlans()).toEqual([]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/storage/plan-store.test.ts`
Expected: FAIL. The module can't be resolved.

- [ ] **Step 3: Implement `src/storage/plan-store.ts`**

```ts
import { randomUUID } from "node:crypto";
import { link, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { z } from "zod";
import { IntegrityError, PlanStateError, VersionConflictError, VersionExistsError } from "../errors.js";
import type { PlanAnalysis } from "../plan-intelligence/analyze.js";
import type { ValidationIssue } from "../plan-intelligence/issues.js";
import { TrainingPlan } from "../plan-intelligence/schema.js";
import { hashCanonical } from "./canonical-json.js";

const Sha256 = z.string().regex(/^[0-9a-f]{64}$/);

export const VersionRecord = z.strictObject({
  version: z.number().int().positive(),
  parentVersion: z.number().int().positive().nullable(),
  createdBy: z.enum(["import", "confirmation"]),
  createdAt: z.string(),
  sha256: Sha256,
  plan: TrainingPlan,
});
export type VersionRecord = z.infer<typeof VersionRecord>;

export const SourceMeta = z.strictObject({
  filename: z.string().min(1),
  sha256: Sha256,
  importedAt: z.string(),
  format: z.enum(["json", "text"]),
});
export type SourceMeta = z.infer<typeof SourceMeta>;

export interface AnalysisRecord {
  analysis: PlanAnalysis;
  issues: ValidationIssue[];
  evaluatedOn?: string;
}

/** Loose structural check; analysis content is derived data, not hashed. */
const AnalysisRecordShape = z.object({
  analysis: z.looseObject({ weeks: z.array(z.unknown()), phases: z.array(z.unknown()) }),
  issues: z.array(z.looseObject({ code: z.string(), severity: z.enum(["error", "warning"]), message: z.string() })),
  evaluatedOn: z.string().optional(),
});

const Pointer = z.strictObject({ version: z.number().int().positive() });
const ActivePointer = z.strictObject({ planId: z.string().min(1) });

export interface NewPlan {
  source: { filename: string; bytes: Uint8Array };
  meta: SourceMeta;
  version: VersionRecord;
  analysis: AnalysisRecord;
}

const TMP_SUFFIX = ".tmp";
const PLAN_ID = /^[a-z0-9][a-z0-9-]*$/;

export function createVersionRecord(input: Omit<VersionRecord, "sha256">): VersionRecord {
  return { ...input, sha256: hashCanonical(input.plan) };
}

function isErrno(error: unknown, code: string): boolean {
  return error instanceof Error && (error as NodeJS.ErrnoException).code === code;
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (isErrno(error, "ENOENT")) return false;
    throw error;
  }
}

const toJson = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/** Writes `path` only if it does not exist yet; never overwrites (VersionExistsError). */
async function writeExclusive(path: string, data: string | Uint8Array): Promise<void> {
  const tmp = `${path}.${randomUUID()}${TMP_SUFFIX}`;
  await writeFile(tmp, data, { flag: "wx" });
  try {
    await link(tmp, path);
  } catch (error) {
    if (isErrno(error, "EEXIST")) throw new VersionExistsError(path);
    throw error;
  } finally {
    await rm(tmp, { force: true });
  }
}

/** Atomically replaces a pointer file (tmp + rename). */
async function writeReplace(path: string, data: string): Promise<void> {
  const tmp = `${path}.${randomUUID()}${TMP_SUFFIX}`;
  await writeFile(tmp, data, { flag: "wx" });
  await rename(tmp, path);
}

export class PlanStore {
  constructor(readonly dataDir: string) {}

  private get plansDir(): string {
    return join(this.dataDir, "plans");
  }

  private planDir(planId: string): string {
    if (!PLAN_ID.test(planId)) throw new PlanStateError(planId, "invalid plan id");
    return join(this.plansDir, planId);
  }

  async assertPlanExists(planId: string): Promise<void> {
    if (!(await exists(this.planDir(planId)))) throw new PlanStateError(planId, "plan not found");
  }

  async createPlan(planId: string, data: NewPlan): Promise<void> {
    if (data.version.version !== 1 || data.version.parentVersion !== null) {
      throw new VersionConflictError(planId, 1, data.version.version);
    }
    const dir = this.planDir(planId);
    if (await exists(dir)) throw new VersionExistsError(dir);
    const tmpDir = `${dir}${TMP_SUFFIX}`;
    await rm(tmpDir, { recursive: true, force: true });
    await mkdir(join(tmpDir, "source"), { recursive: true });
    await mkdir(join(tmpDir, "versions"));
    await mkdir(join(tmpDir, "analysis"));
    await writeExclusive(join(tmpDir, "source", basename(data.source.filename)), data.source.bytes);
    await writeExclusive(join(tmpDir, "source.meta.json"), toJson(data.meta));
    await writeExclusive(join(tmpDir, "versions", "v1.json"), toJson(data.version));
    await writeExclusive(join(tmpDir, "analysis", "v1.json"), toJson(data.analysis));
    await writeExclusive(join(tmpDir, "current.json"), toJson({ version: 1 }));
    try {
      await rename(tmpDir, dir);
    } catch (error) {
      if (isErrno(error, "EEXIST") || isErrno(error, "ENOTEMPTY")) throw new VersionExistsError(dir);
      throw error;
    }
  }

  async appendVersion(planId: string, record: VersionRecord, analysis: AnalysisRecord): Promise<void> {
    const current = await this.currentVersion(planId);
    if (record.version !== current + 1) throw new VersionConflictError(planId, current + 1, record.version);
    if (record.parentVersion !== current) throw new VersionConflictError(planId, current, record.parentVersion ?? 0);
    const dir = this.planDir(planId);
    await writeExclusive(join(dir, "versions", `v${record.version}.json`), toJson(record));
    await writeExclusive(join(dir, "analysis", `v${record.version}.json`), toJson(analysis));
    await writeReplace(join(dir, "current.json"), toJson({ version: record.version }));
  }

  async currentVersion(planId: string): Promise<number> {
    return (await this.readJson(planId, "current.json", Pointer, 0)).version;
  }

  async readVersion(planId: string, version: number): Promise<VersionRecord> {
    const record = await this.readJson(planId, join("versions", `v${version}.json`), VersionRecord, version);
    if (record.version !== version) throw new IntegrityError(planId, version, `version ${version}`, `version ${record.version}`);
    const actual = hashCanonical(record.plan);
    if (actual !== record.sha256) throw new IntegrityError(planId, version, `sha256 ${record.sha256}`, `sha256 ${actual}`);
    return record;
  }

  async readCurrent(planId: string): Promise<VersionRecord> {
    return this.readVersion(planId, await this.currentVersion(planId));
  }

  async readAnalysis(planId: string, version: number): Promise<AnalysisRecord> {
    const data = await this.readJson(planId, join("analysis", `v${version}.json`), AnalysisRecordShape, version);
    return data as unknown as AnalysisRecord;
  }

  async readSourceMeta(planId: string): Promise<SourceMeta> {
    return this.readJson(planId, "source.meta.json", SourceMeta, 0);
  }

  async getActive(): Promise<string | undefined> {
    const path = join(this.dataDir, "active.json");
    let text: string;
    try {
      text = await readFile(path, "utf8");
    } catch (error) {
      if (isErrno(error, "ENOENT")) return undefined;
      throw error;
    }
    const parsed = ActivePointer.safeParse(safeJsonParse(text));
    if (!parsed.success) throw new IntegrityError("active.json", 0, "a valid active-plan pointer", "invalid content");
    return parsed.data.planId;
  }

  async setActive(planId: string): Promise<void> {
    await this.assertPlanExists(planId);
    await mkdir(this.dataDir, { recursive: true });
    await writeReplace(join(this.dataDir, "active.json"), toJson({ planId }));
  }

  async listPlans(): Promise<string[]> {
    try {
      const entries = await readdir(this.plansDir, { withFileTypes: true });
      return entries
        .filter((e) => e.isDirectory() && !e.name.endsWith(TMP_SUFFIX))
        .map((e) => e.name)
        .sort();
    } catch (error) {
      if (isErrno(error, "ENOENT")) return [];
      throw error;
    }
  }

  async findBySourceHash(sha256: string): Promise<string | undefined> {
    for (const planId of await this.listPlans()) {
      if ((await this.readSourceMeta(planId)).sha256 === sha256) return planId;
    }
    return undefined;
  }

  async allocatePlanId(base: string): Promise<string> {
    let candidate = base;
    for (let n = 2; await exists(this.planDir(candidate)); n++) candidate = `${base}-${n}`;
    return candidate;
  }

  private async readJson<T>(planId: string, relativePath: string, schema: z.ZodType<T>, version: number): Promise<T> {
    await this.assertPlanExists(planId);
    const path = join(this.planDir(planId), relativePath);
    let text: string;
    try {
      text = await readFile(path, "utf8");
    } catch (error) {
      if (isErrno(error, "ENOENT")) throw new PlanStateError(planId, `missing ${relativePath}`);
      throw error;
    }
    const result = schema.safeParse(safeJsonParse(text));
    if (!result.success) throw new IntegrityError(planId, version, `a valid ${relativePath}`, "invalid or unparseable content");
    return result.data;
  }
}

function safeJsonParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run tests/storage/plan-store.test.ts && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit (split by capability)**

```bash
git add src/storage/plan-store.ts tests/storage/plan-store.test.ts
git commit -m "feat(storage): add file-based plan store with immutable versions and integrity checks"
```

If you implement this step by step (create/read, then integrity, then versions, then active), commit each part separately:
- `feat(storage): create and read plans atomically`
- `feat(storage): verify version integrity on read`
- `feat(storage): append versions without overwriting`
- `feat(storage): track the active plan and look up by source hash`

### Task 14: Plan service

**Files:**
- Create: `src/app/plan-service.ts`
- Test: `tests/app/plan-service.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  confirmPlan,
  detectFormat,
  getPlan,
  importPlan,
  slugify,
  validatePlanFile,
} from "../../src/app/plan-service.js";
import { NoActivePlanError, PlanStateError, PlanValidationError, UsageError } from "../../src/errors.js";
import { PlanStore } from "../../src/storage/plan-store.js";

const EXAMPLES = fileURLToPath(new URL("../../examples/", import.meta.url));
const EN = join(EXAMPLES, "half-marathon-12w-en.txt");
const IT = join(EXAMPLES, "half-marathon-12w-it.txt");
const JSON_PLAN = join(EXAMPLES, "half-marathon-12w.json");
const NOW = new Date("2027-01-01T12:00:00Z");

let dir: string;
let store: PlanStore;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "halfone-service-"));
  store = new PlanStore(join(dir, "data"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("importPlan", () => {
  it("imports a structured plan as v1 and activates it", async () => {
    const result = await importPlan(store, EN, { origin: "structured" }, NOW);
    expect(result).toMatchObject({ planId: "2027-04-04-example-city-half", duplicate: false });
    expect(result.record).toMatchObject({ version: 1, parentVersion: null, createdBy: "import", createdAt: NOW.toISOString() });
    expect(result.analysis.issues).toEqual([]);
    expect(result.analysis.evaluatedOn).toBe("2027-01-01");
    expect(await store.getActive()).toBe(result.planId);
    expect(await store.readSourceMeta(result.planId)).toMatchObject({ filename: "half-marathon-12w-en.txt", format: "text" });
  });

  it("returns the existing plan for a duplicate source and reactivates it", async () => {
    const first = await importPlan(store, EN, { origin: "structured" }, NOW);
    await importPlan(store, IT, { origin: "structured" }, NOW);
    const again = await importPlan(store, EN, { origin: "ai" }, NOW);
    expect(again).toMatchObject({ planId: first.planId, duplicate: true });
    expect(again.record.plan.origin).toBe("structured");
    expect(await store.getActive()).toBe(first.planId);
    expect(await store.listPlans()).toHaveLength(2);
  });

  it("suffixes the plan id when a different file targets the same race", async () => {
    const copy = join(dir, "copy.txt");
    await cp(EN, copy);
    await writeFile(copy, "\n# a different file\n", { flag: "a" });
    await importPlan(store, EN, { origin: "structured" }, NOW);
    const second = await importPlan(store, copy, { origin: "structured" }, NOW);
    expect(second.planId).toBe("2027-04-04-example-city-half-2");
  });

  it("persists nothing when validation reports errors", async () => {
    const bad = join(dir, "bad.txt");
    await writeFile(bad, "race: Bad 2027-01-24\nstart: 2027-01-12\n## Week 1\nTue: easy 8km\n");
    await expect(importPlan(store, bad, { origin: "structured" }, NOW)).rejects.toBeInstanceOf(PlanValidationError);
    expect(await store.listPlans()).toEqual([]);
    expect(await store.getActive()).toBeUndefined();
  });
});

describe("confirmPlan", () => {
  it("confirms an AI-extracted plan as a new version", async () => {
    const imported = await importPlan(store, JSON_PLAN, { origin: "ai" }, NOW);
    expect(imported.analysis.issues.map((i) => i.code)).toEqual(["AI_UNCONFIRMED"]);
    const confirmed = await confirmPlan(store, undefined, NOW);
    expect(confirmed.record).toMatchObject({ version: 2, parentVersion: 1, createdBy: "confirmation" });
    expect(confirmed.record.plan.confirmedByAthlete).toBe(true);
    expect(confirmed.analysis.issues).toEqual([]);
    expect((await store.readVersion(imported.planId, 1)).plan.confirmedByAthlete).toBe(false);
    await expect(confirmPlan(store, imported.planId, NOW)).rejects.toBeInstanceOf(PlanStateError);
  });

  it("refuses to confirm a structured plan", async () => {
    const imported = await importPlan(store, EN, { origin: "structured" }, NOW);
    await expect(confirmPlan(store, imported.planId, NOW)).rejects.toBeInstanceOf(PlanStateError);
  });
});

describe("getPlan / validatePlanFile", () => {
  it("throws NoActivePlanError when nothing is active", async () => {
    await expect(getPlan(store)).rejects.toBeInstanceOf(NoActivePlanError);
    await expect(confirmPlan(store, undefined, NOW)).rejects.toBeInstanceOf(NoActivePlanError);
  });

  it("returns the current version and its analysis", async () => {
    const imported = await importPlan(store, EN, { origin: "structured" }, NOW);
    const view = await getPlan(store);
    expect(view.planId).toBe(imported.planId);
    expect(view.analysis.analysis.peakWeekIndex).toBe(10);
  });

  it("validates a file without persisting anything", async () => {
    const result = await validatePlanFile(EN, {}, NOW);
    expect(result.issues).toEqual([]);
    expect(await store.listPlans()).toEqual([]);
  });
});

describe("detectFormat / slugify", () => {
  it("detects formats from extensions, with an explicit override", () => {
    expect(detectFormat("plan.json")).toBe("json");
    expect(detectFormat("plan.TXT")).toBe("text");
    expect(detectFormat("plan.md")).toBe("text");
    expect(detectFormat("plan.halfone")).toBe("text");
    expect(detectFormat("plan.pdf", "json")).toBe("json");
    expect(() => detectFormat("plan.pdf")).toThrow(UsageError);
  });

  it("slugifies race names", () => {
    expect(slugify("Mezza di Ésempio!")).toBe("mezza-di-esempio");
    expect(slugify("  Example City Half (JSON) ")).toBe("example-city-half-json");
    expect(slugify("!!!")).toBe("plan");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/app/plan-service.test.ts`
Expected: FAIL. The module can't be resolved.

- [ ] **Step 3: Implement `src/app/plan-service.ts`**

```ts
import { readFile } from "node:fs/promises";
import { basename, extname } from "node:path";
import { NoActivePlanError, PlanStateError, PlanValidationError, UsageError } from "../errors.js";
import { todayIso } from "../plan-intelligence/dates.js";
import { hasErrors } from "../plan-intelligence/issues.js";
import { buildPlan, evaluatePlan, type PlanEvaluation, type PlanFormat } from "../plan-intelligence/pipeline.js";
import type { PlanOrigin } from "../plan-intelligence/schema.js";
import { sha256Hex } from "../storage/canonical-json.js";
import { type AnalysisRecord, createVersionRecord, type PlanStore, type VersionRecord } from "../storage/plan-store.js";

export interface PlanView {
  planId: string;
  record: VersionRecord;
  analysis: AnalysisRecord;
}

export interface ImportResult extends PlanView {
  duplicate: boolean;
}

const TEXT_EXTENSIONS: ReadonlySet<string> = new Set([".txt", ".md", ".halfone"]);

export function detectFormat(file: string, explicit?: PlanFormat): PlanFormat {
  if (explicit) return explicit;
  const ext = extname(file).toLowerCase();
  if (ext === ".json") return "json";
  if (TEXT_EXTENSIONS.has(ext)) return "text";
  throw new UsageError(`Cannot detect the format of '${basename(file)}'. Use --format json|text.`);
}

export function slugify(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "plan";
}

async function readSource(file: string): Promise<{ bytes: Uint8Array; text: string }> {
  const bytes = new Uint8Array(await readFile(file));
  return { bytes, text: new TextDecoder("utf-8").decode(bytes) };
}

async function resolvePlanId(store: PlanStore, planId?: string): Promise<string> {
  const id = planId ?? (await store.getActive());
  if (!id) throw new NoActivePlanError();
  return id;
}

/** Parse, analyze and validate a file without persisting anything. */
export async function validatePlanFile(file: string, options: { format?: PlanFormat }, now: Date): Promise<PlanEvaluation> {
  const format = detectFormat(file, options.format);
  const { text } = await readSource(file);
  return buildPlan(text, format, { origin: "structured", today: todayIso(now) });
}

export async function importPlan(
  store: PlanStore,
  file: string,
  options: { format?: PlanFormat; origin: PlanOrigin },
  now: Date,
): Promise<ImportResult> {
  const format = detectFormat(file, options.format);
  const { bytes, text } = await readSource(file);
  const sourceHash = sha256Hex(bytes);

  const existing = await store.findBySourceHash(sourceHash);
  if (existing) {
    await store.setActive(existing);
    return { ...(await getPlan(store, existing)), duplicate: true };
  }

  const today = todayIso(now);
  const { plan, analysis, issues } = buildPlan(text, format, { origin: options.origin, today });
  if (hasErrors(issues)) throw new PlanValidationError(issues);

  const planId = await store.allocatePlanId(`${plan.race.date}-${slugify(plan.race.name)}`);
  const createdAt = now.toISOString();
  const record = createVersionRecord({ version: 1, parentVersion: null, createdBy: "import", createdAt, plan });
  const analysisRecord: AnalysisRecord = { analysis, issues, evaluatedOn: today };
  const filename = basename(file);
  await store.createPlan(planId, {
    source: { filename, bytes },
    meta: { filename, sha256: sourceHash, importedAt: createdAt, format },
    version: record,
    analysis: analysisRecord,
  });
  await store.setActive(planId);
  return { planId, record, analysis: analysisRecord, duplicate: false };
}

export async function getPlan(store: PlanStore, planId?: string): Promise<PlanView> {
  const id = await resolvePlanId(store, planId);
  const record = await store.readCurrent(id);
  return { planId: id, record, analysis: await store.readAnalysis(id, record.version) };
}

/** Athlete confirmation of an AI-extracted plan: creates a new version, never mutates. */
export async function confirmPlan(store: PlanStore, planId: string | undefined, now: Date): Promise<PlanView> {
  const id = await resolvePlanId(store, planId);
  const current = await store.readCurrent(id);
  if (current.plan.origin !== "ai") throw new PlanStateError(id, "only AI-extracted plans need athlete confirmation");
  if (current.plan.confirmedByAthlete) throw new PlanStateError(id, "the plan is already confirmed");

  const today = todayIso(now);
  const { plan, analysis, issues } = evaluatePlan({ ...current.plan, confirmedByAthlete: true }, { today });
  const record = createVersionRecord({
    version: current.version + 1,
    parentVersion: current.version,
    createdBy: "confirmation",
    createdAt: now.toISOString(),
    plan,
  });
  const analysisRecord: AnalysisRecord = { analysis, issues, evaluatedOn: today };
  await store.appendVersion(id, record, analysisRecord);
  return { planId: id, record, analysis: analysisRecord };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run tests/app/plan-service.test.ts && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit (two commits)**

```bash
git add src/app/plan-service.ts tests/app/plan-service.test.ts
git commit -m "feat(app): import and validate plan files with duplicate detection"
```

If you implemented `confirmPlan` in a separate TDD pass, commit it separately as `feat(app): confirm AI-extracted plans as a new version`.

### Task 15: CLI

**Files:**
- Create: `src/cli/format.ts`, `src/cli/halfone.ts`
- Test: `tests/cli/halfone.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { main } from "../../src/cli/halfone.js";

const EXAMPLES = fileURLToPath(new URL("../../examples/", import.meta.url));
const EN = join(EXAMPLES, "half-marathon-12w-en.txt");
const IT = join(EXAMPLES, "half-marathon-12w-it.txt");
const JSON_PLAN = join(EXAMPLES, "half-marathon-12w.json");
const NOW = new Date("2027-01-01T12:00:00Z");

let dir: string;
let dataDir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "halfone-cli-"));
  dataDir = join(dir, "data");
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function cli(...args: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main(args, {
    io: { out: (l) => out.push(l), err: (l) => err.push(l) },
    env: { HALFONE_DATA_DIR: dataDir },
    now: NOW,
    cwd: dir,
  });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

describe("halfone CLI", () => {
  it("prints help with no arguments or --help", async () => {
    for (const args of [[], ["--help"]]) {
      const result = await cli(...args);
      expect(result.code).toBe(0);
      expect(result.out).toContain("halfone plan import <file>");
    }
  });

  it("rejects unknown commands and options with exit code 2", async () => {
    expect((await cli("race", "show")).code).toBe(2);
    expect((await cli("plan", "delete")).code).toBe(2);
    expect((await cli("plan", "show", "--verbose")).code).toBe(2);
    expect((await cli("plan", "validate", EN, "--format", "xml")).code).toBe(2);
    expect((await cli("plan", "validate")).code).toBe(2);
  });

  it("validates without persisting", async () => {
    const result = await cli("plan", "validate", EN);
    expect(result.code).toBe(0);
    expect(result.out).toContain("Valid plan: 12 weeks");
    expect(result.out).toContain("No issues found.");
    await expect(readFile(join(dataDir, "active.json"))).rejects.toThrow();
  });

  it("reports parse errors with line numbers and exit code 1", async () => {
    const bad = join(dir, "bad.txt");
    await writeFile(bad, "race: R 2027-01-24\nstart: 2027-01-11\n## Week 1\nTue: easy 8km banana\n");
    const result = await cli("plan", "validate", bad);
    expect(result.code).toBe(1);
    expect(result.err).toContain("line 4:");
    expect(result.err).toContain("banana");
  });

  it("reports validation errors with exit code 1 and saves nothing", async () => {
    const bad = join(dir, "bad.txt");
    await writeFile(bad, "race: R 2027-01-24\nstart: 2027-01-12\n## Week 1\nTue: easy 8km\n");
    const result = await cli("plan", "import", bad);
    expect(result.code).toBe(1);
    expect(result.err).toContain("START_NOT_MONDAY");
    expect((await cli("plan", "show")).code).toBe(2);
  });

  it("reports a missing file with exit code 2", async () => {
    expect((await cli("plan", "validate", join(dir, "missing.txt"))).code).toBe(2);
  });

  it("imports, shows and shows as JSON", async () => {
    const imported = await cli("plan", "import", EN);
    expect(imported.code).toBe(0);
    expect(imported.out).toContain("Imported 2027-04-04-example-city-half (v1)");

    const shown = await cli("plan", "show");
    expect(shown.code).toBe(0);
    expect(shown.out).toContain("Example City Half");
    expect(shown.out).toContain("13 weeks, 2 days until race");
    expect(shown.out).toContain("Week  Phase");

    const json = JSON.parse((await cli("plan", "show", "--json")).out);
    expect(json).toMatchObject({ planId: "2027-04-04-example-city-half", version: 1, issues: [] });

    const again = await cli("plan", "import", EN);
    expect(again.out).toContain("Already imported as 2027-04-04-example-city-half");
  });

  it("marks inferred phases in the weekly table", async () => {
    await cli("plan", "import", IT);
    expect((await cli("plan", "show")).out).toContain("* phase inferred by HALFONE");
  });

  it("confirms AI-extracted plans and refuses structured ones", async () => {
    await cli("plan", "import", EN);
    expect((await cli("plan", "confirm")).code).toBe(2);

    expect((await cli("plan", "import", JSON_PLAN, "--ai-extracted")).code).toBe(0);
    const confirmed = await cli("plan", "confirm");
    expect(confirmed.code).toBe(0);
    expect(confirmed.out).toContain("created v2");
    expect(JSON.parse((await cli("plan", "show", "--json")).out).version).toBe(2);
  });

  it("exits with 3 when the store fails its integrity check", async () => {
    await cli("plan", "import", EN);
    const path = join(dataDir, "plans", "2027-04-04-example-city-half", "versions", "v1.json");
    const record = JSON.parse(await readFile(path, "utf8"));
    record.plan.race.goalTimeSec = 1;
    await writeFile(path, JSON.stringify(record));
    const result = await cli("plan", "show");
    expect(result.code).toBe(3);
    expect(result.err).toContain("Integrity check failed");
  });

  it.each([EN, IT, JSON_PLAN])("imports example %s with exit code 0", async (file) => {
    expect((await cli("plan", "import", file)).code).toBe(0);
  });
});
```

The countdown check: from 2027-01-01 to 2027-04-04 is 93 days, which is 13 weeks and 2 days.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/cli/halfone.test.ts`
Expected: FAIL. The module can't be resolved.

- [ ] **Step 3: Implement `src/cli/format.ts`**

```ts
import type { PlanView } from "../app/plan-service.js";
import { HalfoneError, ParseErrors, PlanValidationError, SchemaError } from "../errors.js";
import { daysBetween } from "../plan-intelligence/dates.js";
import type { ValidationIssue } from "../plan-intelligence/issues.js";
import { formatDuration } from "../plan-intelligence/numbers.js";

export function formatIssues(issues: readonly ValidationIssue[]): string[] {
  if (issues.length === 0) return ["No issues found."];
  return issues.map((issue) => {
    const where = [
      issue.weekIndex !== undefined ? `week ${issue.weekIndex}` : undefined,
      issue.sourceRef ? `line ${issue.sourceRef.line}` : undefined,
    ]
      .filter(Boolean)
      .join(", ");
    const label = issue.severity === "error" ? "ERROR  " : "WARNING";
    return `  ${label} ${issue.code}: ${issue.message}${where ? ` (${where})` : ""}`;
  });
}

export function formatError(error: unknown): string[] {
  if (error instanceof ParseErrors) {
    return [
      error.message,
      ...error.issues.flatMap((i) => (i.line === 0 ? [`  file: ${i.message}`] : [`  line ${i.line}:${i.column}: ${i.message}`, `      ${i.raw}`])),
    ];
  }
  if (error instanceof SchemaError) {
    return [error.message, ...error.zodIssues.map((i) => `  ${i.path || "(root)"}: ${i.message}`)];
  }
  if (error instanceof PlanValidationError) return [error.message, ...formatIssues(error.issues)];
  if (error instanceof HalfoneError) return [error.message];
  if (error instanceof Error && "code" in error && typeof error.code === "string") return [`File error: ${error.message}`];
  return [`Unexpected error: ${error instanceof Error ? error.message : String(error)}`];
}

function countdown(today: string, raceDate: string): string {
  const days = daysBetween(today, raceDate);
  if (days < 0) return "Race day has passed.";
  if (days === 0) return "Race day is today.";
  return `${Math.floor(days / 7)} weeks, ${days % 7} days until race`;
}

export function formatPlan(view: PlanView, today: string): string[] {
  const { plan } = view.record;
  const { analysis, issues, evaluatedOn } = view.analysis;
  const phases = new Map(analysis.phases.map((p) => [p.weekIndex, p]));
  const goal = plan.race.goalTimeSec !== undefined ? ` (goal ${formatDuration(plan.race.goalTimeSec)})` : "";
  const taper = analysis.taperWeeks.length > 0 ? `taper weeks ${analysis.taperWeeks.join(", ")}` : "no taper detected";
  const lines = [
    `${plan.race.name} — ${plan.race.distanceKm} km on ${plan.race.date}${goal}`,
    `Plan ${view.planId} · v${view.record.version} · origin ${plan.origin} · ${plan.confirmedByAthlete ? "confirmed" : "NOT confirmed by athlete"}`,
    `${analysis.summary.totalWeeks} weeks from ${plan.startDate} · ${analysis.summary.totalKm} km planned · peak week ${analysis.peakWeekIndex ?? "-"} (${analysis.peakVolumeKm ?? 0} km) · ${taper}`,
    countdown(today, plan.race.date),
    "",
    "Week  Phase     Km       Long   Runs  Quality",
    ...analysis.weeks.map((w) => {
      const p = phases.get(w.weekIndex);
      const phase = p ? `${p.name}${p.source === "inferred" ? "*" : ""}` : "-";
      const km = `${w.volumeKm}${w.estimated ? "~" : ""}`;
      return [
        String(w.weekIndex).padStart(4),
        phase.padEnd(8),
        km.padEnd(7),
        String(w.longRunKm ?? "-").padEnd(5),
        String(w.runDays).padEnd(4),
        `${w.qualitySessions}${w.isRaceWeek ? "        race week" : ""}`,
      ].join("  ");
    }),
  ];
  if (analysis.phases.some((p) => p.source === "inferred")) lines.push("* phase inferred by HALFONE");
  lines.push("", `Issues (evaluated ${evaluatedOn ?? "without a reference date"}):`, ...formatIssues(issues));
  return lines;
}
```

- [ ] **Step 4: Implement `src/cli/halfone.ts`**

```ts
#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { confirmPlan, getPlan, importPlan, validatePlanFile } from "../app/plan-service.js";
import {
  IntegrityError,
  ParseErrors,
  PlanValidationError,
  SchemaError,
  UsageError,
  VersionConflictError,
  VersionExistsError,
} from "../errors.js";
import { todayIso } from "../plan-intelligence/dates.js";
import { hasErrors } from "../plan-intelligence/issues.js";
import type { PlanFormat } from "../plan-intelligence/pipeline.js";
import { PlanStore } from "../storage/plan-store.js";
import { formatError, formatIssues, formatPlan } from "./format.js";

export interface CliIo {
  out: (line: string) => void;
  err: (line: string) => void;
}

export interface CliContext {
  io: CliIo;
  env: Readonly<Record<string, string | undefined>>;
  now: Date;
  cwd?: string;
}

export const HELP = [
  "HALFONE — Half Marathon Plan Guardian (Phase 1: Plan Intelligence)",
  "",
  "Usage:",
  "  halfone plan import <file> [--format json|text] [--ai-extracted]",
  "  halfone plan validate <file> [--format json|text]",
  "  halfone plan confirm [planId]",
  "  halfone plan show [planId] [--json]",
  "",
  "Data directory: $HALFONE_DATA_DIR (default ./data)",
].join("\n");

export function exitCodeFor(error: unknown): number {
  if (error instanceof ParseErrors || error instanceof SchemaError || error instanceof PlanValidationError) return 1;
  if (error instanceof IntegrityError || error instanceof VersionExistsError || error instanceof VersionConflictError) return 3;
  return 2;
}

function parseCli(argv: string[]) {
  try {
    return parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: {
        format: { type: "string" },
        "ai-extracted": { type: "boolean" },
        json: { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    throw new UsageError(`${(error as Error).message}\n\n${HELP}`);
  }
}

function parseFormat(value: string | undefined): PlanFormat | undefined {
  if (value === undefined || value === "json" || value === "text") return value;
  throw new UsageError(`Unknown format '${value}'. Use --format json|text.`);
}

async function run(argv: string[], ctx: CliContext): Promise<number> {
  const { values, positionals } = parseCli(argv);
  const { io, now } = ctx;
  if (values.help || positionals.length === 0) {
    io.out(HELP);
    return 0;
  }
  const [group, command, arg, ...extra] = positionals;
  if (group !== "plan" || extra.length > 0) throw new UsageError(`Unknown command '${positionals.join(" ")}'.\n\n${HELP}`);

  const cwd = ctx.cwd ?? process.cwd();
  const format = parseFormat(values.format);
  const store = new PlanStore(resolve(cwd, ctx.env.HALFONE_DATA_DIR ?? "data"));
  const requireFile = () => {
    if (!arg) throw new UsageError(`Missing <file> argument.\n\n${HELP}`);
    return resolve(cwd, arg);
  };
  const print = (lines: string[]) => lines.forEach((line) => io.out(line));

  switch (command) {
    case "validate": {
      const { analysis, issues } = await validatePlanFile(requireFile(), { format }, now);
      const invalid = hasErrors(issues);
      io.out(`${invalid ? "Invalid" : "Valid"} plan: ${analysis.summary.totalWeeks} weeks, ${analysis.summary.totalKm} km planned. Nothing was saved.`);
      print(formatIssues(issues));
      return invalid ? 1 : 0;
    }
    case "import": {
      const origin = values["ai-extracted"] ? "ai" : "structured";
      const result = await importPlan(store, requireFile(), { format, origin }, now);
      io.out(
        result.duplicate
          ? `Already imported as ${result.planId} (v${result.record.version}); it is now the active plan.`
          : `Imported ${result.planId} (v1) and set it as the active plan.`,
      );
      print(formatIssues(result.analysis.issues));
      return 0;
    }
    case "confirm": {
      const view = await confirmPlan(store, arg, now);
      io.out(`Confirmed ${view.planId}: created v${view.record.version}.`);
      return 0;
    }
    case "show": {
      const view = await getPlan(store, arg);
      if (values.json) {
        const { record, analysis } = view;
        io.out(
          JSON.stringify(
            {
              planId: view.planId,
              version: record.version,
              createdBy: record.createdBy,
              createdAt: record.createdAt,
              plan: record.plan,
              analysis: analysis.analysis,
              issues: analysis.issues,
              evaluatedOn: analysis.evaluatedOn,
            },
            null,
            2,
          ),
        );
      } else {
        print(formatPlan(view, todayIso(now)));
      }
      return 0;
    }
    default:
      throw new UsageError(`Unknown command '${positionals.join(" ")}'.\n\n${HELP}`);
  }
}

export async function main(argv: string[], ctx: CliContext): Promise<number> {
  try {
    return await run(argv, ctx);
  } catch (error) {
    formatError(error).forEach((line) => ctx.io.err(line));
    return exitCodeFor(error);
  }
}

function isEntryPoint(): boolean {
  const invoked = process.argv[1];
  if (!invoked) return false;
  try {
    return realpathSync(invoked) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  const io: CliIo = {
    out: (line) => process.stdout.write(`${line}\n`),
    err: (line) => process.stderr.write(`${line}\n`),
  };
  process.exitCode = await main(process.argv.slice(2), { io, env: process.env, now: new Date() });
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run tests/cli && npx tsc --noEmit && npx eslint .`
Expected: PASS.

- [ ] **Step 6: Verify the real entry points**

Run:
```bash
npm run halfone -- plan validate examples/half-marathon-12w-it.txt
npm run build && node dist/cli/halfone.js --help
HALFONE_DATA_DIR=$(mktemp -d) node dist/cli/halfone.js plan import examples/half-marathon-12w-en.txt
```
Expected:
- The first command prints `Valid plan: 12 weeks, 477 km planned.` and `No issues found.`, then exits 0. The 477 km is 461 km over weeks 1–11 plus 16 km in race week.
- The second command prints the help text.
- The third prints `Imported 2027-04-04-example-city-half (v1) ...`.

- [ ] **Step 7: Commit (two commits)**

```bash
git add src/cli/format.ts
git commit -m "feat(cli): add human-readable formatting for plans, issues and errors"
git add src/cli/halfone.ts tests/cli/halfone.test.ts
git commit -m "feat(cli): add halfone plan import/validate/confirm/show commands"
```

### Task 16: Documentation and final verification

**Files:**
- Create: `README.md`, `CHANGELOG.md`, `docs/architecture.md`

- [ ] **Step 1: Write `README.md`**

It must contain these sections, in this order:
1. **Title and tagline:** `# HALFONE — Half Marathon Plan Guardian`, then *Your Half Marathon. Your AI Coach.*, then one paragraph on what HALFONE is. It is scoped to a single half marathon (21.097 km). The core principle is *"The plan must adapt to the athlete's life, not the athlete's life to the plan."*
2. **Status:** Phase 1, the Plan Intelligence Engine. Also list what is **not** built yet: Strava/Garmin, Plan Guardian, MCP server and weekly reviews.
3. **Requirements:** Node ≥ 22.12.
4. **Install:** `git clone https://github.com/infantesimone/halfone-plan-guardian && cd halfone-plan-guardian && npm install`.
5. **Usage:** every CLI command with an example, using `npm run halfone -- plan …`, plus the exit-code table from spec §10. Mention `HALFONE_DATA_DIR` and `node --env-file=.env`.
6. **Plan format:** a short structured-text example (copy Week 1 of the English example), plus a keyword table with English and Italian columns, taken from spec §5. Link to `examples/`.
7. **AI-extracted plans:** PDF and Excel are not parsed directly. An AI client converts them to canonical JSON, which you import with `--ai-extracted`. The plan stays unconfirmed until `plan confirm`.
8. **Storage and versioning:** the data layout. Explain that the original file and every version are immutable and SHA-256-verified, and that data is never committed.
9. **Development:** `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`. Link to `docs/architecture.md` and the spec.
10. **Safety and scope:** HALFONE doesn't give medical advice and doesn't guarantee race outcomes.
11. **License:** MIT.

- [ ] **Step 2: Write `CHANGELOG.md`**

```markdown
# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Canonical Zod schema for half-marathon training plans (race distance fixed at 21.097 km).
- Structured-text plan parser with English and Italian keywords, and line-numbered errors.
- Canonical JSON plan parser for structured and AI-extracted plans.
- Deterministic normalization, analysis (weekly volume, long-run progression, peak, taper, phase inference) and validation rules.
- File-based plan store with immutable, SHA-256-verified versions and byte-for-byte source preservation.
- Plan service: import with duplicate detection, validation without persistence, and athlete confirmation of AI-extracted plans.
- `halfone` CLI: `plan import`, `plan validate`, `plan confirm`, `plan show`.
- Fictional 12-week example plans (English text, Italian text, JSON).
- CI workflow: lint, typecheck, test, build.
```

- [ ] **Step 3: Write `docs/architecture.md`**

It must cover:
- **The three layers** from the product vision (AI reasoning, HALFONE intelligence, HALFONE memory) and where Phase 1 code sits in them.
- **A module diagram** showing `cli → app → (plan-intelligence, storage)`, with one line on each file's responsibility. Reuse the file map from this plan.
- **The data flow of `plan import`:** bytes → hash → duplicate check → parse → schema → normalize → analyze → validate → (errors block) → store v1 → activate.
- **The determinism rules:** pure functions, an explicit `today`, inferred phases kept only in the analysis, and the canonical-JSON hash.
- **Versioning:** immutable files, pointer files, `appendVersion` sequencing. Note that Phase 3 adaptations will reuse `appendVersion`.
- **Extension points for later phases:** MCP tools wrapping `plan-service`, activity import, and the Plan Guardian.

- [ ] **Step 4: Run the full verification**

Run: `npm run lint && npm run typecheck && npm test && npm run build`
Expected: every command exits 0 and no test fails.

- [ ] **Step 5: Commit (three commits)**

```bash
git add README.md
git commit -m "docs: add README with usage, plan format and storage model"
git add CHANGELOG.md
git commit -m "docs: add changelog"
git add docs/architecture.md
git commit -m "docs: add architecture overview"
```

- [ ] **Step 6: Push and open a PR**

```bash
git push -u origin feat/plan-intelligence
gh pr create --base main --title "feat: Phase 1 — Plan Intelligence Engine" --body "Implements docs/superpowers/specs/2026-12-26-plan-intelligence-design.md"
```
