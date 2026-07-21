# Independent blue edge path implementation plan

## Goal

Allow the SVG renderer, CLI, and Tesselations Path Studio to use an independently
authored path for blue edges.

The existing path remains the red path. If no blue path is supplied, blue edges
must continue to use the red path reflected across its baseline. Supplying an
explicit blue path replaces only that fallback; sign reversal, tile matching,
fill contours, bounds, and shared-edge behavior remain unchanged.

Existing renders without explicit blue data must remain byte-for-byte stable.

## Settled behavior

* The library option is `bluePathData`; the existing `pathData` remains red.
* The CLI flag is `--blue-path`; the existing `--path` remains red.
* `--blue-path` is supported by `generate` and `validate`, not `enumerate`.
* `--blue-path` requires `--svg`, but does not require `--path`.
* If only `--blue-path` is supplied, red uses the built-in path.
* If blue is omitted, it is a live reflection of the selected red path,
  including a custom red `--path`.
* Red is the initially active Studio side.
* Studio uses one global Path/Draw mode for both colors.
* Merely viewing or copying derived blue does not make it independent.
* The first modifying blue action materializes an independent blue path.
* Clear while Blue is active restores the live reflected-red fallback.
* Clear remains undoable, so undo can restore the prior explicit blue path.
* Default SVG output, including the existing one-tile hash, remains unchanged
  when `bluePathData` is absent.

## Phase 1: Add explicit-blue production geometry

### 1.1 Add a sign-only edge placement transform

Update `src/svg/geometry.ts` to separate the two concepts currently combined in
`edgePathTransform()`:

* mapping a source path from native `p0`/`p1` coordinates onto an edge with the
  requested sign; and
* reflecting the shared path for blue fallback behavior.

Add an internal/publicly testable helper that maps native path geometry onto an
edge using sign only. It must:

* map `p0` to edge start and `p1` to edge end for sign `+1`;
* reverse the endpoints and perpendicular orientation for sign `-1`;
* work for horizontal, vertical, and angled edges; and
* retain deterministic matrix formatting through the renderer.

Keep `edgePathTransform(start, end, color, sign)` behavior unchanged for
existing callers and fallback renders. It can delegate to shared primitives,
but its numeric result for all current red/blue cases must remain the same.
This preserves default serialization and existing geometry consumers while
giving explicit blue data a transform that does not reflect it a second time.

### 1.2 Extend renderer options and path resolution

Extend `RenderBoardSvgOptions` in `src/svg/render-board.ts`:

```ts
export interface RenderBoardSvgOptions {
  readonly pathData?: string;
  readonly bluePathData?: string;
}
```

Continue resolving `pathData` through the existing parser, normalization,
serialization, reversal, and conservative bounds flow. Resolve
`bluePathData` through the same flow when present.

Do not synthesize a second geometry record when `bluePathData` is absent. The
absence must select the existing single-path rendering branch so the default
SVG text stays unchanged.

### 1.3 Render explicit blue through a second definition

In the explicit-blue branch:

* emit a definition for red and a definition for blue with stable distinct IDs;
* choose the definition from `label.color` for each outline `<use>`;
* choose the matching `EdgePathGeometry` for tile fill sides;
* use the sign-only placement transform for explicit blue;
* retain the existing red placement transform for red;
* use the selected geometry's forward/reversed path according to sign; and
* union the selected geometry's transformed bounds into the final `viewBox`.

Preserve all current metadata attributes, stroke colors, tile fill order,
shared-edge ownership, number formatting, and board-shape behavior.

When `bluePathData` is absent, keep the current single
`tesselations-edge-path` definition and color-aware matrices exactly as emitted
today. A custom red path without explicit blue must therefore continue to
produce its reflected shape on blue edges through the current transform.

### 1.4 Add production geometry tests

Extend `test/svg-geometry.test.ts` to cover the sign-only transform:

* sign `+1` maps native baseline endpoints forward;
* sign `-1` maps them in reverse;
* perpendicular points are not color-reflected;
* matching neighbors with the same color/opposite signs coincide; and
* current `edgePathTransform()` blue reflection tests remain unchanged.

These tests should prove that explicit blue path data is interpreted as its
authored shape, while the legacy helper still implements the fallback mirror.

### 1.5 Add renderer integration tests

Extend `test/svg-renderer.test.ts` with asymmetric red/blue fixtures.

Cover:

* explicit red and blue data produce two distinct definitions;
* red and blue outlines reference the correct definitions;
* explicit blue geometry is not reflected a second time;
* tile fill contours use the same color-specific geometry as outlines;
* both signs retain continuous closed contours;
* a large excursion only in blue expands the `viewBox`;
* explicit blue with omitted red uses the built-in red geometry;
* explicit blue works for both hex and square boards;
* invalid blue data throws with the same parser semantics as invalid red data;
* repeated explicit-blue renders are deterministic;
* custom red without blue retains reflected-red behavior; and
* the existing default SHA-256 snapshot remains unchanged.

## Phase 2: Expose `--blue-path` through the CLI

### 2.1 Read and validate both optional inputs

Extend `svgOutputOptions()` in `src/cli/tesselations.ts` to read:

* `--path <file>` into `RenderBoardSvgOptions.pathData`; and
* `--blue-path <file>` into `RenderBoardSvgOptions.bluePathData`.

Use the existing `fileFlag()` required-value behavior for both. Validate both
files with `parseOpenPathData()` before generation or board validation begins,
matching the current early-input-check behavior.

Dependency rules:

* reject `--path` without `--svg` using the existing message;
* reject `--blue-path` without `--svg` with
  `--blue-path requires --svg`;
* allow `--blue-path` when `--path` is absent; and
* do not read either file when its flag is absent.

Return both raw path strings in `renderOptions`. The renderer remains the
single owner of native-baseline normalization and canonical serialization.

### 2.2 Preserve command behavior

Pass the expanded options through the existing `runGenerate()` and
`runValidate()` call sites.

Do not change:

* generation or validation JSON stdout;
* command exit statuses;
* the rule-invalid-board SVG behavior of `validate`;
* the rule that unsolved generation writes no SVG; or
* enumeration behavior.

Malformed or unreadable blue input must fail before an SVG is created and
before solver work begins.

### 2.3 Update usage and README CLI documentation

Add `[--blue-path <file>]` to the `generate` and `validate` usage lines. Update
the help note to explain that both path flags require `--svg`, `--path` selects
red, and omitted blue mirrors red. Do not advertise either path flag for
`enumerate`.

Update the README command example to show two separate path files and document
that `--blue-path` may be used without `--path`.

### 2.4 Add CLI tests

Extend `test/cli.test.ts` using temporary files.

Cover:

* `generate --svg --path --blue-path` emits distinct red/blue geometry while
  preserving JSON stdout;
* `validate --svg --blue-path` works without `--path`, including on a
  rule-invalid board that still exits with validation failure;
* bare `--blue-path` reports that a file path is required;
* `--blue-path` without `--svg` reports the dependency error;
* a missing blue file fails early and writes no SVG;
* malformed blue data fails early and writes no SVG;
* an otherwise timing-out generation proves blue validation occurs first;
* valid path inputs with unsolved generation still write no SVG; and
* help mentions `--blue-path` only for `generate` and `validate`.

## Phase 3: Refactor Studio geometry for two authored paths

### 3.1 Add editor-baseline reflection helpers

In `draw/geometry.js`, add a helper that reflects a path across an arbitrary
start/end baseline, transforming every anchor and control point. For the
editor, reflecting across `POINT_A`/`POINT_B` must produce the live derived blue
path. For normalized export, the result should be the equivalent reflection
across `(0,0)` to `(1,0)`.

The helper must preserve line, quadratic, and cubic commands. Do not assume the
baseline is the global x-axis in the generic implementation.

Add a node-level reflection helper if that keeps blue materialization exact and
avoids serialize/parse round trips in Path mode.

### 3.2 Add sign-only preview matrices

Refactor preview placement so authored red and authored/derived blue paths are
both mapped using sign only. Preserve `edgeMatrix()` as a compatibility wrapper
if useful, but preview rendering with two source paths must not apply its
current blue reflection after path selection.

The normalized sign variants should become:

```text
sign +1: (x, y) -> (x, y)
sign -1: (x, y) -> (1-x, -y)
```

Color determines the source path, not the matrix.

### 3.3 Calculate bounds from both selected paths

Change `previewViewBox()` to accept red and blue normalized paths, or a
color-keyed record. For each tile edge:

* select its color's path;
* apply the sign-only matrix;
* transform all endpoints and controls; and
* union those points with the tile-system minimum bounds.

Asymmetric blue paths must not be clipped in either hex or square previews.

### 3.4 Update pure Studio geometry tests

Extend `draw/geometry.test.js` for:

* reflection across horizontal and angled baselines;
* reflection of line, quadratic, and cubic controls;
* reflection is involutive;
* sign-only forward/reverse matrices;
* selected explicit blue is not reflected again;
* derived blue matches the old blue appearance; and
* two-path preview bounds expand for a tall blue-only path in both tile systems.

Retain tile catalog and endpoint continuity coverage.

## Phase 4: Add two-side state and controls to Studio

### 4.1 Introduce active color and per-color editing state

Refactor `draw/app.js` so global state contains:

* `activeColor`, initially `"red"`;
* global `mode` and `shape`;
* red editing data and history; and
* nullable explicit blue editing data and its history.

Each independent color state must preserve the data needed by both global
editing modes (`nodes`, `rawPoints`, normalized data, and undo/redo history).
Color switching must not reset either side.

Keep interaction, frame scheduling, touch capability, and dialog dirty state
global because only one side can be active at a time. Snapshot and restore
helpers must include whether blue is derived or explicit so Clear can be
undone.

Undo/redo operates on the active color only. Buttons update when color or mode
changes. A red edit must not enter blue history, even though derived blue will
visually update as a consequence.

### 4.2 Implement live derived-blue behavior

When explicit blue state is absent:

* `currentPath("blue")` returns the current red path reflected across the
  editor baseline;
* normalized blue data is derived from that reflected path on each render;
* every red change immediately updates blue previews and the Blue editor view;
* switching to Blue does not materialize state;
* opening/copying Blue path data does not materialize state; and
* undo/redo remains disabled for derived blue unless its history contains an
  undoable transition such as Clear from an explicit state.

Materialize explicit blue immediately before the first modifying action:

* dragging an anchor, control, or curve;
* inserting/deleting an anchor or control;
* beginning a freehand draw;
* importing Blue path data; or
* any future command that changes Blue geometry.

In Path mode, initialize explicit blue nodes from the currently displayed
derived path so the first drag changes exactly what the user sees. In Draw
mode, beginning a stroke may follow the existing behavior of replacing the
active raw points.

### 4.3 Make Clear restore fallback for Blue

Retain the current red Clear behavior: reset the active red representation to
its mode-appropriate baseline/empty state.

When Blue is active, Clear must:

* cancel an active interaction;
* set explicit blue state to absent;
* immediately display the current reflected red path;
* reset delete/tap state as needed;
* add an undo entry containing the previous explicit blue state; and
* allow redo to restore the fallback state.

Clearing an already-derived blue path is a no-op and should not create a
spurious history entry.

### 4.4 Keep Path/Draw mode global

The Path/Draw selection continues to apply to both colors. Refactor
`switchMode()` so changing the global mode cannot accidentally erase the
inactive color.

Maintain separate mode-compatible data per color. Switching mode should select
that color's data for the new mode and preserve data/history for the other
color and prior mode, rather than applying the current one-path blanket reset.
If a mode has never been edited for a color, initialize it to the same default
the current app uses. Derived blue remains derived in either mode.

Document this behavior in code through focused state helpers rather than
scattering active-color branches through pointer handlers.

### 4.5 Add the Red/Blue toggle above the editor

Update `draw/index.html` with a compact Red/Blue segmented control in the
editor region's heading row, immediately above the SVG drawing area.

Use two buttons with a group label such as “Edge side” and `aria-pressed` state.
Red starts pressed. The control must remain visible and usable at mobile widths.

On color switch:

* cancel any captured pointer interaction safely;
* update `activeColor` without resetting geometry;
* render the selected path and overlays;
* update undo/redo and Clear state;
* update accessible editor title/description; and
* announce a concise Red/Blue status.

Style the editor path in the active side's red or blue stroke color. Keep text
labels and pressed state so color is never the only active-side indicator.

### 4.6 Update previews for separate definitions

Change `createPreviews()` so each preview SVG creates one red and one blue path
definition. Each edge `<use>` references the definition matching
`label.color` and uses a sign-only matrix.

During render:

* update both source definitions;
* calculate one shared `viewBox` from both paths;
* retain tile labels, stroke colors, guide geometry, and shape switching; and
* verify no preview layout shift occurs while toggling active color.

### 4.7 Make Path data operate on the active side

Keep the single-textarea dialog and make it color-aware.

When opened:

* populate it with normalized data for the active side;
* label/title it as Red path data or Blue path data;
* copy exactly the data shown; and
* do not materialize derived blue merely by opening or copying.

On import:

* import into the active red side normally;
* import into Blue as explicit blue state;
* preserve current Path mode exact-command behavior and Draw mode sampling;
* record an undoable edit in the active side's history; and
* close/render using the existing success/error flow.

If the dialog remains open while active color could change, either disable the
side toggle behind the modal naturally or capture the dialog color at open so
import cannot target a different side than its label.

### 4.8 Update Studio styling and responsive behavior

Update `draw/styles.css` to accommodate the side control in the editor heading
without overlapping the status output or shrinking the drawing area.

Use the existing segmented-control visual language. Preserve:

* fixed editor aspect ratio;
* touch hit targets;
* keyboard focus outlines;
* compact mobile wrapping;
* non-overlapping headings/status/control text; and
* current restrained operational-tool appearance.

## Phase 5: Documentation and end-to-end verification

### 5.1 Document the library API

Update README library examples:

```ts
renderBoardSvg(board, {
  pathData: redPathData,
  bluePathData,
});
```

Explain that both values accept the same normalized/open SVG path syntax, and
that omitted `bluePathData` mirrors the resolved red path.

### 5.2 Run automated verification

Run:

```sh
npm test
npm run test:draw
```

Confirm the production build, all Node tests, all CLI subprocess tests, and all
Bun geometry/path-data tests pass. Specifically verify the pre-existing
default SVG snapshot remains unchanged.

### 5.3 Run browser verification

Start the Studio server and verify with browser automation at desktop and
mobile viewports.

Exercise:

1. Red is initially active and Blue initially shows reflected red.
2. Editing red updates derived blue immediately.
3. Switching to Blue alone does not detach it.
4. The first Blue edit starts from the visible derived geometry and no longer
   changes when red changes.
5. Clear Blue restores the current live mirror; undo restores explicit blue;
   redo restores fallback.
6. Color switching preserves each side and its undo/redo stack.
7. Global Path/Draw switching preserves the inactive side.
8. Blue import creates explicit state; Blue copy while derived does not.
9. Hex/square previews use distinct asymmetric paths without clipping.
10. Controls and text do not overlap at narrow widths.

Capture desktop and mobile screenshots after asymmetric red/blue paths are
visible. Inspect the preview SVGs to confirm both definitions are nonblank and
referenced by the correct edges.

### 5.4 Verify Studio-to-CLI round trip

Copy/export red and blue normalized path data from Studio into separate
temporary files. Render both a hex and square board with:

```sh
npm run tesselations -- generate ... \
  --svg board.svg --path red.path --blue-path blue.path
```

Confirm the generated SVG matches Studio's path orientation, uses asymmetric
geometry for the two colors, includes complete fill contours, and has a
non-clipping `viewBox`.

## Completion criteria

The task is complete when:

* CLI and library callers can provide an independent blue path;
* omission of blue preserves the reflected-red fallback for built-in and
  custom red paths;
* default SVG output is byte-for-byte unchanged;
* Studio can switch between persistent red and blue editing states;
* derived blue remains live until modified and Clear restores that fallback;
* outlines, fills, and bounds consistently use color-specific geometry;
* both hex and square workflows work on desktop and mobile;
* documentation describes the new contracts; and
* all automated and browser verification passes.
