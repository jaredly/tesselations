# Upstream prerequisites implementation plan

## Goal

Prepare `tessellations@0.2.0` and `tessellations-studio@0.2.0` for the Umkehr
jigsaw integration by:

1. making Studio shape and rhombus angle independently controlled or
   uncontrolled;
2. keeping every Studio preview synchronized with controlled paths and geometry;
3. replacing the solver's 20-cell per-axis cap with a configurable total-cell
   resource budget; and
4. producing tested, documented, pack-ready artifacts under the corrected npm
   package names.

The user will publish the packages and update Umkehr after this repository work
is complete. This task therefore stops at release-ready tarballs and reports the
exact prepared names and versions.

## Settled decisions

The task, research, and inline answers establish these contracts:

* Publish under the corrected names `tessellations` and
  `tessellations-studio`, not the existing single-`l` npm names.
* Prepare both corrected packages at version `0.2.0`.
* Keep the solver's conservative default at 2,000 total cells, but allow callers
  to provide a larger explicit per-call budget.
* A supplied controlled Studio value without its callback is read-only.
* Clamp Studio rhombus angles rather than throwing or showing invalid controlled
  geometry.
* Use a Studio UI range of `1..179` degrees. This matches the current range
  control, remains strictly inside `(0, 180)`, and gives both angle inputs one
  unambiguous displayed value.
* Refresh an open generated-board preview when paths, shape, or rhombus angle
  changes.
* Preserve the last rhombus angle while switching through hex and square.
* Controlled shape/angle prop changes must not reset paths, active editing state,
  or any undo/redo history.

## Target public contracts

### Studio

Extend the existing props and export `TileShape` from the Studio package root:

```ts
export interface TessellationsStudioProps {
    readonly value: TessellationsStudioPaths;
    readonly onChange: (value: TessellationsStudioPaths) => void;
    readonly className?: string;
    readonly shape?: TileShape;
    readonly onShapeChange?: (shape: TileShape) => void;
    readonly rhombusAngleDegrees?: number;
    readonly onRhombusAngleDegreesChange?: (angle: number) => void;
}

export type {TileShape} from "tessellations";
```

`shape` and `rhombusAngleDegrees` are controlled independently. Omitting either
value retains the existing internal state and controls for that field. Supplying
a value makes that field controlled; without the matching callback, user input
cannot change it.

Studio normalizes every controlled prop and user-entered angle to the inclusive
UI range `1..179`. Callbacks receive the exact normalized number shown in both
angle inputs. `NaN` falls back to the default 60 degrees; positive and negative
infinity clamp to 179 and 1 respectively.

### Solver

Add a public resource-budget option:

```ts
export interface SolveBoardOptions {
    // existing fields
    readonly maxCellCount?: number;
}
```

Use the same field in internal `GenerateOptions` so the public API, CLI,
enumeration, varied generation, and Studio board preview all pass through one
validation path.

The behavior is:

* `maxCellCount` defaults to `2_000`;
* it must be a positive integer;
* width and height remain positive integers;
* any width/height pair is accepted when its product is within the resolved
  budget;
* exceeding the budget throws synchronously before per-cell allocation; and
* raising the budget is an explicit caller opt-in to greater memory use and
  potentially much slower search.

The error must report the resolved limit and supplied dimensions. The budget is
an allocation guard, not a promise that every allowed board solves before its
timeout or internal decision limit.

## Phase 1: Replace the solver dimension cap

### 1.1 Add a total-cell budget

Update `src/solver/constraints.ts`:

* add an internal `DEFAULT_MAX_CELL_COUNT = 2_000` constant;
* add optional `maxCellCount` to `GenerateOptions`;
* add resolved `maxCellCount` to `NormalizedOptions` if downstream diagnostics
  or tests benefit from retaining it;
* keep the existing positive-integer width/height validation first;
* validate `maxCellCount` as a positive integer;
* compare dimensions with a division guard such as
  `width > Math.floor(maxCellCount / height)` to avoid multiplication overflow;
* calculate `cellCount` only after the budget check; and
* perform the check before tile-system/topology creation and before
  `new Array<bigint>(cellCount)`.

Use a clear error such as:

```text
Board dimensions exceed the 2,000-cell limit (2001 x 1)
```

Do not add a remaining per-axis cap. Long narrow boards are the motivating use
case.

### 1.2 Expose and forward the option

Update `src/solve-board.ts` to add `maxCellCount` to `SolveBoardOptions`. The
existing structural call into `generateBoard` should then forward it without a
second validation implementation.

Update CLI generation option parsing in `src/cli/tessera.ts`:

* support `maxCellCount` in JSON config;
* add `--max-cells <n>` for generate and enumerate;
* let the explicit flag override config, following current option precedence;
* include the resolved budget in generated settings/summary output where other
  generation settings are reported; and
* update usage text.

Confirm varied generation and enumeration preserve the option when they clone or
forward `GenerateOptions`. Studio's fixed 10-by-10 preview should use the default
and needs no explicit override.

### 1.3 Add solver and CLI tests

Replace the old `21 x 1 throws` test in `test/csp.test.ts` with:

* fixed-seed 21-by-1 hex solve;
* fixed-seed 21-by-1 square solve;
* fixed-seed 21-by-1 rhombus solve with a controlled angle;
* a long narrow fixed-seed case such as 100-by-1;
* exact-default-boundary acceptance using a fast fixture/shape;
* 2,001-by-1 rejection with an error containing `2,000` and the dimensions;
* successful opt-in above 2,000 using `maxCellCount` and a fast shape;
* rejection when dimensions exceed the caller-supplied budget;
* rejection of zero, negative, fractional, `NaN`, and infinite budgets; and
* rejection of an extremely large dimension before allocation.

Add or extend public facade tests in `test/solve-board.test.ts` to prove
`maxCellCount` is part of the supported root API and preserves deterministic
results for the same shape, dimensions, options, seed, and package version.

Extend CLI tests for flag/config precedence and resource-limit diagnostics. Use
small or propagation-friendly boards so the suite tests the contract without
adding the research benchmark's worst-case runtime.

### Phase 1 acceptance

* No per-axis cap remains.
* Default calls allocate at most 2,000 cells.
* Explicit callers can opt into a larger total-cell budget.
* Invalid or exceeded budgets fail synchronously before cell-sized arrays exist.
* Hex, square, and rhombus boards immediately above the old axis limit solve.
* Existing valid inputs retain deterministic results.

## Phase 2: Add controlled Studio geometry

### 2.1 Share the public shape type

Remove Studio's duplicate public-facing `TileShape` ownership:

* import the type from `tessellations` in Studio modules as they are touched;
* retain local geometry types that are not package contracts;
* export `TileShape` from `draw/src/index.ts`; and
* verify emitted Studio declarations resolve the core dependency without
  reaching into internal source paths.

If removing the local alias creates a broad mechanical diff, it is acceptable to
keep a private alias temporarily, but the exported Studio type must be the core
package's `TileShape`.

### 2.2 Add angle normalization

Add one Studio-specific normalization helper, preferably in `draw/src/geometry.ts`:

```ts
export const MIN_STUDIO_RHOMBUS_ANGLE_DEGREES = 1;
export const MAX_STUDIO_RHOMBUS_ANGLE_DEGREES = 179;

export function normalizeStudioRhombusAngleDegrees(value: number): number;
```

The helper must:

* return 60 for `NaN`;
* clamp all other numeric values into `1..179`;
* preserve valid fractional values inside that range; and
* produce a value accepted by the core/geometry strict `(0, 180)` validator.

Use this helper for initial controlled props, prop changes, range changes, and
number-input changes. Align both input elements to `min="1"`, `max="179"`, and
compatible steps so browser constraint behavior agrees with React state.

### 2.3 Derive controlled values without syncing state

Extend `TessellationsStudioProps` and destructure the new props in
`draw/src/TesselationsStudio.tsx`.

Keep reducer-owned `state.shape` and `state.rhombusAngleDegrees` as uncontrolled
fallbacks. Derive render values on every render:

```ts
const resolvedShape = shape ?? state.shape;
const resolvedRhombusAngleDegrees = normalizeStudioRhombusAngleDegrees(
    rhombusAngleDegrees ?? state.rhombusAngleDegrees,
);
```

Replace every geometry/read site with resolved values:

* shape segmented control;
* angle control visibility and values;
* `previewSystem`;
* `previewViewBox`;
* square/hex/rhombus editor guide;
* `TilePreviews`; and
* generated-board preview snapshots.

Do not add a prop-synchronization reducer effect. In particular, never dispatch
`external-value` for shape or angle because it clears path histories.

### 2.4 Implement controlled/uncontrolled handlers

For shape changes:

1. cancel any in-progress pointer interaction;
2. dispatch `switch-shape` only when `shape` is absent;
3. always call `onShapeChange` when supplied; and
4. leave the rendered value unchanged in controlled mode until the parent
   supplies a new prop.

For angle changes:

1. normalize the proposed numeric value;
2. cancel any in-progress interaction;
3. dispatch `set-rhombus-angle` only when `rhombusAngleDegrees` is absent;
4. call `onRhombusAngleDegreesChange` with the normalized displayed value; and
5. retain the controlled prop when the parent does not respond.

Preserve internal angle state when switching away from and back to rhombus. Shape
changes must not reset angle, paths, history, mode, or active color.

### 2.5 Add component coverage

Extend `draw/src/TesseraStudio.test.tsx` with tests for:

* omitted props retaining current hex/60 defaults;
* uncontrolled shape and angle interactions changing the UI;
* uncontrolled values also notifying optional callbacks;
* controlled shape and angle remaining read-only without callbacks;
* controlled values with callbacks emitting requests but not drifting until a
  parent rerender;
* prop changes after mount immediately changing catalogs, editor guide, tile
  bounds, and angle controls;
* a controlled 60-degree rhombus rendering two tile types and both inputs at 60;
* low/high controlled values clamping to 1/179;
* `NaN` normalizing to 60;
* fractional in-range values being preserved and emitted exactly; and
* controlled prop rerenders preserving an existing path edit and its enabled
  Undo action.

Add focused geometry tests for the normalization helper. Reducer tests should
confirm existing shape/angle actions still preserve paths and histories in
uncontrolled mode.

### Phase 2 acceptance

* Existing consumers that omit new props behave as before.
* Shape and angle can be controlled independently.
* Controlled values never drift to reducer defaults after edits or rerenders.
* All rendered geometry uses the same resolved shape and angle.
* Shape/angle changes do not alter path values or undo histories.
* Studio's root declaration exports `TileShape` and all four new props.

## Phase 3: Keep generated previews live

### 3.1 Separate preview inputs from preview commands

Refactor the generated-board preview state just enough to distinguish:

* whether the dialog has an active preview;
* the latest input snapshot;
* the seed currently used for that preview;
* generated SVG/status; and
* explicit regeneration, which requests a new seed.

Build the latest snapshot from resolved shape, resolved angle, and normalized red
and blue paths. Memoize it or compare its scalar fields so effects do not run
from object identity alone.

### 3.2 Refresh while the dialog is active

Add an effect that regenerates when any snapshot field changes while the preview
dialog is open/active:

* shape;
* rhombus angle when applicable;
* normalized red path; or
* normalized/derived blue path.

Automatic refresh must reuse the current seed, keeping the board layout stable
while geometry changes. Opening the dialog creates its first preview. The
existing Regenerate button deliberately requests a new seed and then stores it
for later automatic refreshes.

Guard against duplicate generation loops:

* do not include generated SVG/status in the effect dependencies;
* do not regenerate while no preview is active;
* use functional state updates or explicit seed parameters rather than stale
  closure state; and
* ensure React development/Strict Mode repetition cannot corrupt the preview.

The solver is synchronous, so no request cancellation mechanism is necessary for
the current 10-by-10 preview. Preserve existing error handling and download
behavior.

### 3.3 Test preview synchronization

Add component tests that spy on `renderBoardPreview` or use a focused module seam
to assert:

* opening uses the current resolved shape, angle, and paths;
* controlled shape/angle rerenders refresh an open preview;
* external path rerenders refresh an open preview;
* Studio-emitted path edits refresh an open preview after the parent echo;
* automatic refresh reuses the existing seed;
* Regenerate requests and then retains a new seed; and
* changes while the dialog is closed do not solve hidden previews.

Retain the current board-preview unit tests and Playwright preview/download test.
Extend the browser test only if component coverage cannot prove dialog-open
refresh behavior reliably.

### Phase 3 acceptance

* Tile previews, editor geometry, and an open generated-board SVG remain aligned.
* Paths and controlled geometry refresh the generated preview immediately.
* Automatic refresh preserves the seed; explicit regeneration changes it.
* Closed dialogs do not trigger background solving.

## Phase 4: Documentation and release metadata

### 4.1 Update package documentation

Update `draw/Readme.md`:

* expand the usage example to control paths, shape, and angle;
* add all four props to the props table;
* document independent controlled/uncontrolled behavior;
* describe value-without-callback as read-only;
* state the Studio normalization range `1..179` and callback behavior; and
* list `TileShape` among exported types.

Update root `README.md`:

* add `maxCellCount` to the public solve example or option discussion;
* document the 2,000-cell default and positive-integer validation;
* show that long narrow boards are valid within the budget;
* show an explicit larger opt-in;
* explain that a larger budget permits allocation but does not guarantee solve
  time or success; and
* document `--max-cells` and JSON config precedence for CLI users.

Keep terminology consistently spelled `Tessellations`.

### 4.2 Prepare changelogs and versions

Update both package manifests from `0.1.0` to `0.2.0`. Update the workspace
lockfile entries without unrelated dependency churn.

Because this task explicitly prepares a release, convert the accumulated
`Unreleased` outcomes into concise `0.2.0` release sections at the final release
step:

* root: configurable total-cell budget and support for long narrow boards;
* Studio: controlled shape/angle props, normalization, and live preview refresh;
* both: corrected package identity/release preparation where useful to consumers.

Leave a fresh empty `Unreleased` section above `0.2.0` for future work. Do not
rewrite the historical `0.1.0` feature summaries.

Confirm root `package.json`, `draw/package.json`, READMEs, repository URLs,
exports, binary name, workspace filters, Vite externals, and internal package
dependency all use the corrected double-`l` names.

### 4.3 Inspect emitted declarations and tarballs

Build both packages and inspect:

* `dist/src/index.d.ts` for `SolveBoardOptions.maxCellCount`;
* `draw/dist/index.d.ts` for `TileShape` and the new Studio props;
* the packed Studio dependency on the corrected core name/version;
* root tarball README, changelog, CLI, JavaScript, and declarations; and
* Studio tarball README, changelog, styles, JavaScript, and declarations.

Install both tarballs into a clean temporary React/TypeScript consumer. Compile a
small controlled 60-degree rhombus example and a `solveBoard` call using an
above-default `maxCellCount`. This catches declaration-resolution and workspace
protocol issues that repository-local builds can hide.

### Phase 4 acceptance

* Both manifests and the lockfile identify version `0.2.0`.
* Documentation describes every new public prop/option and its normalization or
  resource implications.
* Changelogs accurately describe the release and retain a new `Unreleased`
  section.
* Packed declarations expose only resolvable public types.
* A clean consumer installs and typechecks both tarballs by corrected name.

## Phase 5: Full verification and handoff

Run the repository's focused and full checks from a consistent pnpm install:

```sh
CI=true pnpm install --frozen-lockfile
CI=true pnpm run build
node --test dist/test/*.test.js
pnpm --filter tessellations-studio typecheck
pnpm --filter tessellations-studio test
pnpm --filter tessellations-studio build
pnpm --filter tessellations-studio test:e2e
pnpm pack --dry-run
pnpm --filter tessellations-studio pack --dry-run
git diff --check
```

If `pnpm pack --dry-run` does not expose a reusable tarball for clean-consumer
testing, run `pnpm pack` into a temporary directory and install those archives.
Do not commit generated `dist/`, tarballs, test results, or temporary consumer
files.

Review the final diff for:

* no accidental edits to released `0.1.0` descriptions;
* no reintroduction of the legacy single-`l` package names;
* no reducer history reset tied to shape/angle props;
* no per-axis solver restriction;
* no per-cell allocation before the budget check;
* no hidden-preview regeneration loop; and
* no unrelated dependency or formatting churn.

Report the prepared release identifiers exactly as:

```text
tessellations@0.2.0
tessellations-studio@0.2.0
```

Also report test/pack results and any publication caveats. Do not run
`pnpm publish` or update Umkehr in this task; the user has reserved those steps.

## Completion criteria

The task is complete when:

* `solveBoard` and CLI generation accept long narrow boards within a default
  2,000-cell budget and support an explicit larger `maxCellCount`;
* resource-limit errors occur before impractical allocation and state the active
  limit;
* Studio supports controlled or uncontrolled shape and rhombus angle with
  normalized callbacks and read-only controlled values without callbacks;
* external geometry and path changes update every active preview without
  resetting paths or history;
* focused and full automated tests pass;
* both corrected packages are versioned, documented, changelogged, built, and
  verified as installable `0.2.0` tarballs; and
* the handoff gives the user the exact package versions needed for publication
  and the subsequent Umkehr dependency update.
