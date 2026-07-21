# Upstream prerequisites research

## Summary

Both requested changes fit the current package boundaries without a broader
refactor.

For Studio, keep the existing reducer-owned shape and rhombus angle as the
uncontrolled fallback, but derive the values used for rendering from props when
the corresponding controlled prop is present. User interactions should update
the reducer only in uncontrolled mode and should always call the optional
callback. This avoids prop-to-state synchronization, prevents controlled values
from drifting, and lets external shape or angle changes rerender geometry without
touching path data or undo histories.

For the solver, replace the 20-per-axis guard with an explicit maximum total-cell
budget checked before `initialDomains` or any search arrays are allocated. A
2,000-cell initial limit is recommended. It permits long, narrow source lattices
and is aligned with the solver's existing 2,000-decision-per-restart default.
Local measurements show that boards immediately above the old limit are cheap,
while a 2,500-by-1 hex board can already exhaust the default restart policy.

The implementation affects both publishable packages and therefore needs both
changelogs, both READMEs, both builds, package dry runs, coordinated versioning,
and publication. There is an important release-name question: npm currently has
the legacy single-`l` packages at `0.1.0`, while the repository now names the
packages `tessellations` and `tessellations-studio`, neither of which currently
exists on npm.

## Current Studio behavior

`draw/src/TesselationsStudio.tsx` currently accepts only controlled path data:

```ts
export interface TessellationsStudioProps {
    readonly value: TessellationsStudioPaths;
    readonly onChange: (value: TessellationsStudioPaths) => void;
    readonly className?: string;
}
```

Shape and angle are owned by `StudioState`. `createStudioState` initializes
`shape` to `"hex"` and `rhombusAngleDegrees` to `60`; `switch-shape` and
`set-rhombus-angle` replace those fields. This is the behavior existing consumers
must retain when the new props are omitted.

The state values currently drive all relevant geometry:

* `previewSystem` and `previewViewBox` for tile previews;
* `rhombusEditorGuidePath` or the static square/hex guide for editor bounds;
* the number and geometry of `TilePreviews`;
* visibility and values of the rhombus angle controls; and
* `previewSnapshot`, which is passed to the generated 10-by-10 board preview.

Shape and angle actions do not alter paths or histories today. By contrast, the
`external-value` action is specifically for red/blue paths and reparses paths,
clears all histories, resets delete mode, and changes status. Controlled shape
and angle props must not be routed through that action.

The angle helper already has the correct domain: it accepts finite numbers
strictly between 0 and 180 and otherwise throws a `RangeError`. The UI is less
consistent: the range input advertises `1..179` in half-degree steps, while the
number input advertises inclusive `0..180` even though those endpoints are
rejected. Invalid number input is ignored during change and produces the status
`Angle must be between 0 and 180` on blur.

The generated-board dialog is snapshot based. It captures shape, angle, and paths
when opened, and changes made while it remains open do not currently regenerate
the SVG. Satisfying the requirement that external controlled changes update the
generated preview immediately requires an explicit refresh while that dialog is
active, not merely deriving the main render from props.

## Recommended Studio API and state flow

Extend the public props with the requested optional fields, using the repository's
corrected `Tessellations` spelling:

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
```

Use derived render values rather than copying props into reducer state:

```ts
const resolvedShape = shape ?? state.shape;
const resolvedRhombusAngleDegrees = resolveRhombusAngleDegrees(
    rhombusAngleDegrees ?? state.rhombusAngleDegrees,
);
```

Every geometry and preview call should use these resolved values. Event handlers
should follow normal controlled/uncontrolled semantics:

```ts
function switchShape(next: TileShape) {
    cancelInteraction();
    if (shape === undefined) {
        applyAction({type: "switch-shape", shape: next});
    }
    onShapeChange?.(next);
}
```

The angle handler should first normalize with the same helper used for display.
When valid, update reducer state only if `rhombusAngleDegrees` is absent, then call
`onRhombusAngleDegreesChange` with the normalized number. When invalid, retain the
last valid displayed value, do not call the callback, and show the existing clear
validation status.

This gives the useful mixed modes independently for each field:

* no value prop: internal state remains interactive;
* no value prop plus callback: internal state updates and the parent is notified;
* value plus callback: the parent owns the displayed value;
* value without callback: the control is effectively read-only because an
  attempted edit cannot change the supplied value.

Do not dispatch reducer actions in an effect merely because a controlled prop
changed. Direct derivation updates tile previews and editor geometry on the next
React render and preserves all red/blue, path/draw, undo/redo, active-side, and
mode state.

When a generated-board preview is open, a focused effect should regenerate from
the latest resolved shape, resolved angle, and normalized paths. Preserve its
current seed for an automatic refresh so a prop change does not also introduce a
different random board. The explicit Regenerate command can continue to choose a
new seed. The effect should be gated on an active preview snapshot/dialog so
ordinary editing does not repeatedly solve hidden boards.

## Studio public type ownership

The core package already exports `TileShape` from `src/index.ts`, but Studio
defines an identical private union in `draw/src/geometry.ts` and does not export
it from `draw/src/index.ts`. Consumers should not need a second package import to
type Studio props.

The Studio package root should export `TileShape`. Prefer using and re-exporting
the core package's type rather than maintaining two public unions:

```ts
export type {TileShape} from "tessellations";
```

Studio implementation modules can also import that type from `tessellations` as
they are touched. This makes the dependency explicit in emitted declaration
files and prevents the two shape unions from diverging. No new core export is
needed because `TileShape` is already part of the core public API.

`draw/tsconfig.build.json` already emits declarations into `draw/dist`, and the
Studio package `exports` map points TypeScript consumers to `dist/index.d.ts`.
The normal Studio build is therefore sufficient to include the new declarations.

## Recommended Studio tests

Extend `draw/src/TesseraStudio.test.tsx`; reducer tests are useful only for any
new reducer behavior, not for prop ownership itself.

Component coverage should include:

* omitted props retain initial hex/60 defaults and interactive shape/angle state;
* uncontrolled controls call optional callbacks with the displayed values;
* a controlled shape remains on the supplied shape after a user click when the
  parent does not update it;
* a controlled angle remains on the supplied angle after slider/number input
  when the parent does not update it;
* rerendering after mount from hex to square/rhombus immediately changes catalog
  count, tile geometry, editor guide, and the angle controls;
* rerendering a controlled rhombus angle changes both inputs, the rhombus guide,
  tile preview geometry, and an open generated-board preview;
* a controlled 60-degree rhombus renders two tile types and both angle inputs at
  `60`;
* controlled shape/angle rerenders preserve edited red/blue paths and leave the
  relevant Undo button enabled;
* values at 0, 180, non-finite values, and non-numeric user input are rejected
  with no callback; and
* a valid fractional value is emitted unchanged by the `step="any"` number input.

Use Testing Library's `rerender` or a small parent harness with independent
buttons for prop updates. The generated preview test can spy on
`renderBoardPreview` and assert the refreshed shape, angle, paths, and preserved
seed rather than snapshotting a large SVG.

## Current solver limit and allocation behavior

The old limit is entirely in `src/solver/constraints.ts#validateDimensions`:

```ts
if (width > 20 || height > 20) {
  throw new RangeError("Width and height are currently capped at 20");
}
```

Both `generateBoard` and public `solveBoard` pass through `normalizeOptions`, so
one replacement covers the library, CLI generation, CLI enumeration, Studio's
board preview, and internal callers. Positive-integer validation already occurs
immediately before the cap and should remain unchanged.

After validation, normalization allocates `initialDomains` with one JavaScript
`bigint` entry per cell. Search then clones that array and allocates a one-byte
queued array, an all-cell index array, trail entries during propagation, and
possible-cell arrays for every tile type. Completed boards and validation add
more per-cell objects/arrays. Memory therefore scales linearly with cell count,
while search time can be substantially worse: minimum-domain cell selection
scans all domains for each decision, making long narrow hex/square boards trend
toward quadratic work.

The existing default `decisionLimitPerRestart` is 2,000 and is not exposed by
the public `SolveBoardOptions` facade. A board that needs one decision per cell
can solve at 2,000 cells but will restart rather than complete above that point.

## Resource-budget recommendation

Replace the per-axis cap with an internal named constant:

```ts
const MAX_BOARD_CELLS = 2_000;
```

After positive-integer validation and before creating the tile system, topology,
count bounds, or domain array, reject dimensions whose product exceeds that
budget. Use a division comparison such as
`width > Math.floor(MAX_BOARD_CELLS / height)` so extremely large integers do not
depend on a precise or finite multiplication result.

The error should name the supported budget and supplied dimensions, for example:

```text
Board dimensions support at most 2,000 total cells; received 2,001 (2001 x 1)
```

The received product can be included when it is a safe integer; dimensions are
the authoritative diagnostic for extreme numeric inputs. The constant can remain
internal unless consumers have a concrete need to preflight dimensions. README
documentation is enough for the current API.

This limit allows any positive width and height combination up to 2,000 total
cells: 2,000-by-1, 1-by-2,000, 40-by-50, and similar boards. It also preserves
the solver's existing deterministic search path for every previously accepted
board; changing only preflight validation does not alter RNG consumption,
topology, domains, or search ordering.

### Local measurements

For research, the cap was temporarily relaxed and the real built public
`solveBoard` API was run on Node 24 with fixed seeds and a 5-second timeout. The
source guard was restored afterward.

| Shape | Dimensions | Cells | Result | Approx. solve time | Decisions |
| --- | ---: | ---: | --- | ---: | ---: |
| hex | 21 x 21 | 441 | solved | 27 ms | 128 |
| square | 21 x 21 | 441 | solved | 11 ms | 223 |
| rhombus | 21 x 21 | 441 | solved | 1 ms | 1 |
| hex | 1,000 x 1 | 1,000 | solved | 172 ms | 1,000 |
| square | 1,000 x 1 | 1,000 | solved | 56 ms | 1,000 |
| rhombus | 1,000 x 1 | 1,000 | solved | 1 ms | 1 |
| hex | 2,000 x 1 | 2,000 | solved | 621 ms | 2,000 |
| square | 2,000 x 1 | 2,000 | solved | 228 ms | 2,000 |
| rhombus | 2,000 x 1 | 2,000 | solved | 1 ms | 1 |
| hex | 2,500 x 1 | 2,500 | timeout | 5,000 ms | 12,659 over 7 attempts |

These are directional measurements, not performance guarantees. They support
removing the old axis restriction and setting a conservative total budget that
matches the current public search policy. If Umkehr can demonstrate a legitimate
source lattice above 2,000 cells, the limit and/or public search policy should be
revisited with that fixture rather than choosing a larger arbitrary allocation
ceiling.

## Recommended solver tests

Keep positive-integer cases and replace the old `21 x 1 throws` assertion in
`test/csp.test.ts` with focused public behavior:

* fixed-seed hex `21 x 1` solves and validates;
* fixed-seed square `21 x 1` solves and validates;
* fixed-seed rhombus `21 x 1` (with an explicit valid angle) solves and validates;
* a fixed-seed long narrow board, such as hex `100 x 1`, solves and has exactly
  100 cells;
* dimensions exactly at the total budget are accepted using a fast deterministic
  shape/fixture;
* dimensions one cell over the budget throw a `RangeError` mentioning `2,000`
  and the dimensions; and
* a huge positive integer dimension is rejected by the same pre-allocation guard.

The resource-limit test should instrument or isolate normalization so it proves
the failure occurs before the domain allocation. In normal black-box tests, a
very large dimension combined with a quick synchronous throw also protects
against regressions, but a unit test around `normalizeOptions` gives a clearer
failure location.

Retain the existing deterministic same-options/same-seed test. Add one
above-the-old-limit repeatability assertion if runtime stays modest. Do not use
the 2,000-cell worst-case hex board throughout the suite; one boundary acceptance
test plus smaller shape coverage is enough.

## Documentation changes

Update `draw/README.md` (the tracked file is currently `draw/Readme.md` on this
case-insensitive working tree) to:

* add shape, shape callback, angle, and angle callback rows to the props table;
* export and mention `TileShape` alongside the existing Studio types;
* show a parent controlling paths, shape, and angle in the usage example; and
* state the controlled/uncontrolled behavior and strict `(0, 180)` angle range.

Update the root `README.md` solving section to state:

* width and height must be positive integers;
* a board may contain at most 2,000 total cells, with long narrow examples;
* resource validation throws before solving, while timeout/search-limit remain
  normal solve result statuses; and
* runtime depends on shape, dimensions, and constraints, with long narrow
  hex/square boards being a relevant worst case.

Add outcome-focused bullets to both `Unreleased` changelogs during
implementation. Before publication, build both packages and inspect
`dist/src/index.d.ts` plus `draw/dist/index.d.ts` to confirm the declarations
contain the new API.

## Release and verification

The implementation should be verified with:

```sh
./node_modules/.bin/tsc -p tsconfig.json
pnpm --filter tessellations-studio typecheck
pnpm --filter tessellations-studio test
pnpm --filter tessellations-studio build
node --test dist/test/*.test.js
pnpm pack --dry-run
pnpm --filter tessellations-studio pack --dry-run
```

The root `pnpm run build` currently triggered pnpm's dependency-state check and
aborted in the non-TTY research environment because it wanted to purge
`node_modules`; direct `tsc` succeeded. CI can set `CI=true` or install from the
lockfile before running the normal package scripts.

Publication should happen only after both package tarballs are inspected for
the updated README, changelog, JavaScript, and declarations. Publish the core
package first, then Studio with its dependency rewritten from `workspace:*` to
the released core version by pnpm's pack/publish process. Verify from a clean
temporary consumer that both packages install by exact version and that Studio's
declarations resolve `TileShape`. Umkehr should then pin those exact released
names and versions in its manifest and refresh its lockfile.

## Open questions

1. **Which npm package names are the delivery target?** The task and existing
   npm releases use `tesselations@0.1.0` and `tesselations-studio@0.1.0`, but
   commit `e9b480c` corrected both manifests to `tessellations` and
   `tessellations-studio`. The corrected names return npm 404 today. Publishing
   corrected names creates new packages rather than compatible updates to the
   packages Umkehr originally named.
    - the corrected names, and I'll publish to them and fix umkehr's deps once you're done with this
2. **What versions should be published?** If the legacy names remain canonical,
   a coordinated `0.2.0` is the clearest feature release. If the corrected names
   are intentional new packages, `0.1.0` is available but already appears in the
   local manifests/changelogs; `0.2.0` may still better communicate that this is
   the integration-ready API. The answer must be chosen before changelog release
   sections, package manifests, and Umkehr dependency updates are finalized.
    - 0.2.0
3. **Is 2,000 cells sufficient for Umkehr's largest expected rotated-image
   lattice?** It is well above the old axis cap and matches current search
   defaults, but the host should provide its maximum realistic dimensions or a
   representative worst-case fixture before this becomes a long-term support
   promise.
    - let's make the cap configurable
4. **Should a supplied controlled value without a callback be read-only?** That
   is standard React behavior and is recommended here. An alternative is to
   update hidden fallback state, but that makes later controlled-to-uncontrolled
   transitions surprising and weakens the meaning of “controlled.”
    - sure
5. **Should invalid controlled angle props throw or render a nonfatal Studio
   error?** The core API and current geometry helper throw `RangeError`, so
   failing fast is the consistent recommendation. Invalid user edits should
   remain nonfatal, retain the last valid value, and omit the callback.
    - let's clamp
6. **Must an open generated-board preview auto-refresh only for external
   shape/angle prop changes, or for path changes as well?** Refreshing from all
   resolved inputs is more coherent and avoids distinguishing the source of a
   React render, but it changes the current snapshot behavior and may solve more
   often while the dialog is open.
    - sure for paths as well
7. **Should changing shape normalize or reset the rhombus angle?** Preserving the
   last controlled or uncontrolled angle across hex/square transitions is
   recommended. It retains the existing internal behavior and avoids unrelated
   state loss when returning to rhombus.
    - sounds good
