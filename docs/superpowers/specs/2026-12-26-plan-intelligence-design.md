# HALFONE Phase 1 — Plan Intelligence Engine: Design

- **Status:** Approved (brainstorming + spec review).
- **Date:** 2026-12-26
- **Scope:** Phase 1 only. Activity Intelligence (Strava/Garmin), Plan Guardian, MCP server and Weekly Review are out of scope; each gets its own spec.

## 1. Goal

Import a half-marathon (21.097 km) training plan and preserve the original document. Then:
- normalize it into a validated, deterministic JSON model;
- analyze its structure (volume, long-run progression, phases, taper);
- report consistency issues.

## 2. Decisions

| Topic | Decision |
|---|---|
| Ingestion | **Hybrid.** Deterministic parsers handle canonical JSON and HALFONE structured text. PDF and Excel are converted to canonical JSON by the AI client (via MCP in Phase 4). HALFONE validates and analyzes them the same way and records `origin: "ai"`; they stay unconfirmed until the athlete confirms. |
| Units | Metric only: km, seconds, seconds per km. `m` is accepted in text and converted to km. |
| Language | Session keywords in English and Italian. |
| Packaging | A pure TypeScript library plus a small dev CLI. There is no MCP server in Phase 1. |
| Persistence | JSON files on disk with immutable versions and SHA-256 hashes. No database. |
| Tenancy | One athlete per data directory, with exactly one **active** plan. Older imports stay on disk as history. |
| Determinism | Parse, normalize, analyze and validate are pure functions. Anything date-relative takes an explicit `today` argument. `PlanAnalysis` never depends on the current date. The only date-relative stored item is the `RACE_DATE_IN_PAST` issue, and it is tagged with `evaluatedOn`. |

## 3. Architecture and module interfaces

```
src/
  plan-intelligence/
    schema.ts        Zod schemas + inferred types (PlanInput, TrainingPlan, …)
    keywords.ts      EN/IT keyword tables
    parsers/json.ts  parseJsonPlan(text): PlanInput            throws SchemaError
    parsers/text.ts  parseTextPlan(text): PlanInput            throws ParseErrors
    normalize.ts     normalizePlan(input, origin): TrainingPlan
    analyze.ts       analyzePlan(plan): PlanAnalysis
                     (exports weeklyStats, detectTaper, findPeakWeek, inferPhases)
    validate.ts      validatePlan(plan, analysis, cfg?, today?): ValidationIssue[]
    pipeline.ts      buildPlan(source, format, { origin, today?, config? }) → { plan, analysis, issues }
  storage/
    canonical-json.ts  stable stringify + sha256
    plan-store.ts      PlanStore class (see §9)
  app/
    plan-service.ts    importPlan, confirmPlan, getPlan, validatePlanFile (pipeline + store)
  cli/
    halfone.ts         argument parsing → plan-service, output formatting
tests/
examples/              fictional plans only
```

**Dependency direction:** `cli → app → (plan-intelligence, storage)`. `plan-intelligence` has no I/O. `storage` knows nothing about training rules.

## 4. Canonical model (Zod)

`PlanInput` is what parsers produce and what external or AI JSON must match. `TrainingPlan` is `PlanInput` after normalization, plus importer-set fields.

```ts
PlanInput {
  schemaVersion: 1
  race: { name: string; date: ISODate; distanceKm: 21.097 /* literal */; goalTimeSec?: int }
  startDate: ISODate
  weeks: { index: int; phase?: PhaseName; sessions: SessionInput[] }[]
}
SessionInput {
  date: ISODate
  type: SessionType
  distanceKm?: number
  durationSec?: number
  target?: Target
  intervals?: IntervalBlock[]
  notes?: string
  sourceRef?: { line: int; raw: string }
}
IntervalBlock {
  reps: int
  work: { distanceKm?: number; durationSec?: number }
  target?: Target                      // per-rep target
  recovery?: { distanceKm?: number; durationSec?: number; mode: "jog"|"walk"|"rest" }
}
Target    { paceSecPerKm?: { min: number; max: number }; hrZone?: 1|2|3|4|5 }
PhaseName   = "base"|"build"|"peak"|"taper"
SessionType = "easy"|"long"|"tempo"|"intervals"|"recovery"|"race_pace"|"strides"|"rest"|"cross"|"race"

TrainingPlan = PlanInput with:
  origin: "structured" | "ai"          // set by importer, never read from input
  confirmedByAthlete: boolean          // structured → true; ai → false until confirmPlan
  weeks[i].startDate: ISODate
  weeks[i].phase?: PhaseName           // declared only; inferred phases live in PlanAnalysis
  sessions[j].id: string
```

**Schema vs. validation boundary:**
- **Zod checks shape only:** types, enums, ISO date format (`YYYY-MM-DD`, a real calendar date), integers, the `21.097` literal, and required fields. A failure raises `SchemaError`.
- **Zod does not check** numeric ranges or relationships between fields. Those belong to `validatePlan` (§8), which produces issues.
- If input JSON contains `origin` or `confirmedByAthlete`, it is rejected (`SchemaError`, strict object). Provenance is controlled only by the importer.

## 5. Structured-text format

The format is line-based and case-insensitive. Blank lines are ignored. `#` starts a comment, except where it begins `##`.

```
race: Milano Half 2027-04-04 goal 1:45:00
start: 2027-01-11

## Week 1 [base]
Mon: rest
Tue: easy 8km @5:45-6:05
Thu: intervals 10km 6x1km @4:50 rec 2min jog -- warm-up and cool-down included
Sat: strides 5km 6x100m rec 60s walk
Sun: long 14km Z2
```

**Header**
- `race:` or `gara:` takes `<name> <YYYY-MM-DD> [goal|obiettivo h:mm:ss]`. The name is all text before the first ISO date token.
- `start:` or `inizio:` takes `<YYYY-MM-DD>`, which must be a Monday (validation rule `START_NOT_MONDAY`).

**Weeks**
- A week line is `## Week N [phase]` or `## Settimana N [fase]`.
- Phase keywords:
  - base: `base`
  - build: `build`, `costruzione`, `sviluppo`
  - peak: `peak`, `picco`
  - taper: `taper`, `scarico`

**Day keys**
- English: `Mon Tue Wed Thu Fri Sat Sun`. Italian: `Lun Mar Mer Gio Ven Sab Dom`.
- A day key is followed by `:`. The session date is the week's start date plus the day offset.
- **Days that are not listed are implicit rest days.** No session is created for them.

**Session line grammar** (tokens are separated by whitespace):

```
<day>: <type> [<total qty>] [<interval>]* [@<pace>] [Z<1-5>] [-- <notes>]
<interval> := <N>x<qty> [@<pace>] [rec <qty> [jog|walk|rest]]
<qty>      := <num>km | <num>m | <num>min | <num>s | <h>h<mm>     (e.g. 14km, 400m, 50min, 90s, 1h10)
<pace>     := m:ss | m:ss-m:ss                                     (only after @, always min/km)
```

- **`@pace` placement.** Directly after an interval it sets that interval's per-rep target. Anywhere else it sets the session target.
- **Colon formats.** `m:ss` is only valid as a pace after `@`. `h:mm:ss` is only valid after `goal`. Durations elsewhere must use `min`, `s` or `h`, which removes ambiguity.
- **Type keywords** are matched by longest match first. English and Italian are interchangeable.
  - easy: `easy`, `facile`, `corsa lenta`
  - long: `long`, `long run`, `lungo`, `lunghissimo`
  - tempo: `tempo`, `medio`
  - intervals: `intervals`, `repeats`, `ripetute`
  - recovery: `recovery`, `rigenerante`, `defaticante`
  - race_pace: `race pace`, `hm pace`, `ritmo gara`
  - strides: `strides`, `allunghi`
  - rest: `rest`, `riposo`
  - cross: `cross training`, `cross`
  - race: `race`, `gara`
- **Implicit race distance:** the parser always sets `race.distanceKm: 21.097`. A missing `race:` or `start:` header, a session line before any week header, or a duplicate week header is a `ParseIssue`. Gaps or bad ordering in week numbers are not parse issues; validation reports them as `WEEK_INDEX_INVALID`.
- **Same validation path for all inputs:** text-parser output is checked against the `PlanInput` Zod schema in `pipeline`, exactly like JSON input.
- **Errors are collected, not thrown one at a time.** Every unrecognized line or token adds a `ParseIssue { line, column, raw, message }`. If any exist, the parser throws a single `ParseErrors` containing all of them. Nothing is silently dropped or guessed.

## 6. Normalization (`normalizePlan`)

- **Week start dates:** `week.startDate = startDate + (index − 1) × 7` days.
- **Sessions:** sorted by date and then by source order. Each gets the id `${date}-${n}`, where `n` is 1-based in source order within that date.
- **Race session:** if no session of type `race` exists, one is inserted on `race.date` with `distanceKm: 21.097`. It goes into the week whose date range contains `race.date`. If no such week exists, nothing is inserted and validation reports `RACE_OUTSIDE_PLAN`.
- **Phases:** declared phases are copied as they are. Normalization never infers phases. Inference results live only in `PlanAnalysis` (§7), so improving the inference logic never changes a version hash.
- **Numbers:** distances are rounded to 3 decimals. No unit conversion is needed after parsing (parsers emit km and seconds).
- **No invented totals:** missing totals are never made up. For example, an intervals session without a total distance keeps `distanceKm` undefined.

## 7. Analysis (`analyzePlan`)

**Definitions** (used by both analysis and validation)
- **Running session:** any type except `rest`, `cross` and `race`. The race is reported separately and is **excluded** from weekly volume, long-run statistics and taper detection.
- **Session distance:**
  - `distanceKm` if present.
  - Otherwise, for interval sessions, the sum of `reps × work.distanceKm`, flagged `estimated`.
  - Otherwise unknown. Duration-only sessions are never converted to km.
- **Weekly volume:** the sum of known running-session distances. `estimated: true` if any contribution was estimated. `unknownDistanceSessions` counts sessions with no distance.
- **Long run:** a session of type `long`. There is no fallback to "the longest run".

**Per week** (`weeklyStats`)
- `volumeKm`, `estimated`, `unknownDistanceSessions`
- `plannedDurationSec`: sum of known durations
- `runDays`: distinct dates with a running session
- `restDays = 7 − runDays − crossOnlyDays`
- `longRunKm`: the largest `long` session in the week
- `longRunShare = longRunKm / volumeKm`, or undefined if volume is 0
- `qualitySessions`: count of `tempo`, `intervals` and `race_pace` sessions

**Plan level**
- **`findPeakWeek`:** the week with the highest `volumeKm`, excluding the race week. On ties, the earliest week wins. Returns undefined when the highest volume is 0, so peak/taper/phase inference requires distance data: without a peak week, no taper or phases are inferred.
- **`detectTaper`:**
  - Start from the week **before** the race week; the race week is excluded because it always looks low.
  - Walk backwards and count consecutive weeks that come after the peak week and have `volumeKm ≤ taperRatio × peakVolume` (default `taperRatio = 0.9`). Stop at 3 weeks.
  - Return `{ weeks: number[] }`. It doesn't include the race week and can be empty.
- **`longRuns`:** the series of `{ weekIndex, km }` and `peakLongRunKm`. Both are undefined if there are no long runs.
- **`inferPhases`:** returns `phases: { weekIndex, name, source: "declared" | "inferred" }[]` inside `PlanAnalysis`. If any week declares a phase, declared phases are returned as they are, nothing is inferred, and validation reports `PHASES_PARTIAL` for weeks without one. Otherwise:
  1. The race week and the `detectTaper` weeks become `taper`.
  2. The peak week and the week right before it (if one exists) become `peak`. Weeks between the peak week and the first taper week also become `peak`.
  3. Let `n` be the number of weeks before the first `peak` week. The first `ceil(n/3)` become `base` and the rest become `build`.
- **Summary:** total weeks, total known km, sessions by type, race week index.

`analyzePlan` returns a `PlanAnalysis` that contains all of the above. It never uses the current date. "Weeks until race" is computed only for display in the CLI.

## 8. Validation (`validatePlan`)

`ValidationIssue = { code, severity: "error"|"warning", message, weekIndex?, sessionId?, sourceRef? }`.

All thresholds live in `ValidationConfig`. Defaults:

| Setting | Default |
|---|---|
| `paceMinSecPerKm` | 150 |
| `paceMaxSecPerKm` | 600 |
| `volumeJumpRatio` | 1.10 |
| `volumeJumpFloorKm` | 15 |
| `longRunMinKm` | 16 |
| `longRunMaxKm` | 24 |
| `longRunShareMax` | 0.40 |
| `taperRatio` | 0.9 |

**Errors (the plan cannot be imported)**

| Code | Rule |
|---|---|
| `NO_SESSIONS` | No running sessions. |
| `START_NOT_MONDAY` | `startDate` is not a Monday. |
| `START_AFTER_RACE` | `startDate` ≥ `race.date`. |
| `WEEK_INDEX_INVALID` | Indices are not exactly 1..N, contiguous and unique. |
| `SESSION_OUTSIDE_WEEK` | A session date falls outside its week's 7-day range. |
| `SESSION_AFTER_RACE` | A non-race session is dated after `race.date`. |
| `RACE_OUTSIDE_PLAN` | `race.date` is not inside the **last** week. A race date outside every week, or weeks after the race week, both trigger it. |
| `RACE_SESSION_INVALID` | More than one `race` session, or a race session not on `race.date`. |
| `DUPLICATE_DAY` | More than one non-rest session on the same date. Double sessions are out of scope. |
| `PACE_OUT_OF_RANGE` | A pace bound is outside `[paceMin, paceMax]`. |
| `PACE_RANGE_INVERTED` | Pace `min > max`. |
| `NON_POSITIVE_QUANTITY` | A distance, duration or `reps` value is ≤ 0. |

**Warnings (stored with the version)**

| Code | Rule |
|---|---|
| `VOLUME_JUMP` | Week N volume > `volumeJumpRatio` × baseline, where baseline = max volume of the previous 3 weeks. Only checked when baseline ≥ `volumeJumpFloorKm`. Using the max of 3 weeks avoids flagging the rebound after a recovery week. |
| `LONG_RUN_MISSING` | No `long` sessions. The two peak rules below are skipped. |
| `LONG_RUN_PEAK_LOW` | `peakLongRunKm` < `longRunMinKm`. |
| `LONG_RUN_PEAK_HIGH` | `peakLongRunKm` > `longRunMaxKm`. |
| `LONG_RUN_SHARE_HIGH` | A week's `longRunShare` > `longRunShareMax`. |
| `NO_TAPER` | `detectTaper` returns no weeks. Skipped when there is no peak week (no distance data). |
| `NO_REST_DAY` | A week has `runDays == 7`. |
| `PHASES_PARTIAL` | Some weeks declare a phase and others don't. |
| `UNKNOWN_DISTANCE` | A running session has neither a distance nor an estimable interval distance. Reported per session. |
| `TOTAL_BELOW_INTERVALS` | A session's `distanceKm` is less than its interval work distance. |
| `AI_UNCONFIRMED` | `origin == "ai"` and `!confirmedByAthlete`. |
| `RACE_DATE_IN_PAST` | Only evaluated when `today` is passed, and `race.date < today`. This is a warning so historical plans can still be imported. The CLI passes `today`, and the stored issue list records `evaluatedOn`. |

## 9. Storage and versioning

The data directory is `HALFONE_DATA_DIR` (default `./data`, gitignored):

```
data/
  active.json                  { planId }
  plans/<planId>/
    source/<original filename> byte-for-byte copy, never modified
    source.meta.json           { filename, sha256 (of raw bytes), importedAt, format }
    versions/v1.json           { version, parentVersion, createdBy, createdAt, sha256, plan }
    analysis/v1.json           { analysis, issues, evaluatedOn? }
    current.json               { version }
```

**Plan ids and active plan**
- `planId = <race.date>-<slug(race.name)>`. If that id already exists, `-2`, `-3`, … is appended.
- A successful import sets `active.json` to the new plan. Earlier plans are kept as history.

**Hashing**
- Version `sha256` is computed over the canonical JSON of the `plan` object. Canonical JSON means recursively sorted keys, no whitespace and UTF-8.
- On every read, the stored hash is recomputed and compared. A mismatch raises `IntegrityError`.

**Write rules**
- Pointer files are written to `*.tmp` and then renamed.
- Version files and `source/` are written exclusively: written to `*.tmp`, then hard-linked into place (`link` fails on an existing file) and the tmp removed. An existing file raises `VersionExistsError`.
- `current.json` and `active.json` are the only files that are ever rewritten.
- `createPlan` writes the whole plan directory into `plans/<planId>.tmp/` and renames it in one step, so a crash never leaves a half-written plan. `listPlans` and the `planId` collision check ignore `*.tmp` directories, and the next `createPlan` deletes any stale one.

**`PlanStore` interface**

| Method | Behaviour |
|---|---|
| `findBySourceHash(sha)` | Returns `planId` or undefined. |
| `createPlan(planId, source, meta, version1, analysis1)` | Writes a new plan with its first version. |
| `appendVersion(planId, version, analysis)` | Requires `version == current + 1`, otherwise raises `VersionConflictError`. Then updates `current.json`. |
| `readVersion(planId, n)` | Reads one version, Zod-validated and hash-verified. |
| `readCurrent(planId)` | Reads the current version. |
| `readAnalysis(planId, n)` | Reads one analysis file. |
| `getActive()` / `setActive(planId)` | Gets or sets the active plan. |
| `listPlans()` | Lists all plans. |

**`plan-service`**

`importPlan(file, { format?, origin, today })`:
1. Hash the raw bytes. If a plan with the same source hash exists, make it active again and return it with `{ duplicate: true }`. Nothing else is written. A different `--ai-extracted` flag is ignored; the earlier plan's origin stays as it was.
2. Otherwise build the plan with `pipeline`.
3. If there are **errors**, throw `PlanValidationError` (nothing is persisted).
4. Otherwise create v1 (`parentVersion: null`, `createdBy: "import"`) and set the plan active.

`confirmPlan(planId, today)`:
- Only allowed when `origin == "ai"` and the plan is not yet confirmed. Otherwise it raises `PlanStateError`.
- Copies the current plan with `confirmedByAthlete: true`, then re-runs analysis and validation.
- Appends v(n+1) (`createdBy: "confirmation"`) with its own analysis file.

## 10. CLI

```
halfone plan import <file> [--format json|text] [--ai-extracted]
halfone plan validate <file> [--format json|text]       # no persistence
halfone plan confirm [planId]                           # default: active plan
halfone plan show [planId] [--json]                     # default: active plan
```

- **Format detection:** `--format` wins if given. Otherwise `.json` → json and `.txt`, `.md`, `.halfone` → text. Anything else is a usage error that suggests `--format`.
- **Origin:** `--ai-extracted` sets `origin: "ai"`. Otherwise origin is `"structured"`.
- **`show`** prints a summary, the weekly table and issues, plus "weeks until race" computed from the current date for display only.

**Exit codes**

| Code | Meaning |
|---|---|
| 0 | Success (warnings allowed, duplicate import included) |
| 1 | `ParseErrors`, `SchemaError` or `PlanValidationError` (a problem with the input plan) |
| 2 | Usage or file-I/O error, no active plan, or `PlanStateError` |
| 3 | `IntegrityError`, `VersionExistsError` or `VersionConflictError` (a problem with the store) |

Errors are checked in order: parse or schema → validation. Validation only runs on input that passes parsing and the schema.

## 11. Error types

| Error | Contents |
|---|---|
| `ParseErrors` | `issues: ParseIssue[]` |
| `SchemaError` | `zodIssues` |
| `PlanValidationError` | `issues: ValidationIssue[]` (errors and warnings) |
| `IntegrityError` | `planId`, `version`, `expected`, `actual` |
| `VersionExistsError` | `path` |
| `VersionConflictError` | `planId`, `expected`, `actual` |
| `PlanStateError` | `planId`, `reason` |

All of them extend `HalfoneError` and carry a stable `code`.

## 12. Testing (Vitest)

| Area | What is tested |
|---|---|
| Schema | Valid and invalid fixtures; the race-distance literal; rejection of `origin` and `confirmedByAthlete` in input. |
| Text parser | EN and IT fixtures; every keyword and longest-match; header forms; `m` and `h` units; per-rep vs. session pace; implicit rest days; collection of multiple errors with line numbers. |
| Normalization | Week start dates, sorting, ids, race-session insertion. |
| Analysis | Each exported function (`weeklyStats`, `findPeakWeek`, `detectTaper`, `inferPhases`) on its own, including no taper, race-week exclusion, no long runs and estimated volumes. |
| Validation | At least one triggering and one non-triggering case per rule; `today` handling. |
| Storage | Round-trip; exclusive writes; hash-mismatch detection; original preserved byte for byte; version append rules. All in tmp directories. |
| Service | Duplicate import; errors block persistence; `confirmPlan` versioning. |
| CLI | Smoke test on every file in `examples/`. **Every example must validate with zero errors.** |

## 13. Repository deliverables

- **Tooling:** `package.json` (Node ≥ 22.12 (required by Vitest 5), ESM), strict `tsconfig`, ESLint, Vitest, and a GitHub Actions CI job (lint, typecheck, test).
- **Config files:** `.gitignore` (includes `data/` and `.env`) and `.env.example` (`HALFONE_DATA_DIR`).
- **Docs:** README, CHANGELOG and `docs/architecture.md`.
- **`examples/`:** fictional 12-week plans, one in English text and one in Italian text, plus one JSON example.
- **Release:** work on branch `feat/plan-intelligence`.

## 14. Out of scope

- Direct PDF and Excel parsing. The AI client produces canonical JSON (Phase 4, MCP).
- Imperial units.
- Double sessions per day.
- Multiple athletes and a database.
- Plan adaptations (Phase 3). `appendVersion` is the only versioning mechanism they will reuse.

Thresholds are conservative defaults. Revisit them with a real plan in Phase 5.
