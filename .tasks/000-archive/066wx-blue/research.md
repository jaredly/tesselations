# Independent blue edge path research

## Summary

The current renderer and Studio both use one authored path for every edge. Red
edges place that path on the tile edge directly; blue edges apply a reflection
across the path baseline as part of their placement transform. This is a
rendering shortcut only. The tiling model already treats red and blue as
independent edge labels, so the solver, board schema, tile catalogs, and
validation logic do not need to change.

The feature should introduce a second optional path at the rendering boundary.
The existing path remains the red path. When no blue path is supplied, blue
must continue to be derived by reflecting red, including when red itself is a
custom `--path`. When blue is supplied, red and blue geometry should be selected
before sign/orientation is applied, and the explicit blue path should not be
reflected again.

A backward-compatible public/CLI shape is:

```ts
renderBoardSvg(board, {
  pathData: redPathData,
  bluePathData,
});
```

```text
tesselations generate ... --svg board.svg --path red.path --blue-path blue.path
```

`--path` should retain its current meaning as the red/fundamental path. An
additive `--blue-path` avoids breaking current scripts and files. Omitting
`--blue-path` preserves today's reflected-red result. `--blue-path` should be
usable without `--path`, in which case red uses the built-in path and blue uses
the supplied file.

Studio needs two editable path states plus an active color. A Red/Blue
segmented toggle immediately above the editor is consistent with its existing
Shape and Editing mode controls. Red remains active on startup. Until an
explicit blue edit/import is made, the blue state should be derived from the
current red path so edits to red continue to update the default blue shape.

## Current production rendering flow

### Path input and normalization

`src/cli/tesselations.ts` supports `--path <file>` for `generate` and `validate`.
`svgOutputOptions()`:

1. reads `--svg` and `--path` with `fileFlag()`;
2. rejects `--path` without `--svg`;
3. reads the path file as UTF-8;
4. validates it with `parseOpenPathData()`; and
5. passes its text to `renderBoardSvg()` as `RenderBoardSvgOptions.pathData`.

Input validation happens before generation/validation. `enumerate` has no SVG
path options and should remain unchanged.

`src/svg/path.ts` parses one open SVG subpath containing `M`, `L`, `Q`, and `C`
commands, including relative variants. Quadratics are converted to cubics.
`normalizeOpenPath()` maps any distinct input start/end baseline onto the
renderer-native `p0`/`p1` baseline. That behavior can be reused independently
for red and blue; no parser or path-file format change is required.

### Shared geometry record

`src/svg/render-board.ts` resolves the one optional `pathData` value into an
`EdgePathGeometry` containing:

* the normalized forward `OpenPath`;
* its reversed form;
* canonical serialized path data; and
* conservative control-point bounds.

The built-in record uses `fundamentalOpenPath`, `fundamentalPath`, and
`fundamentalPathBounds`. Custom records parse and normalize input once per
render. The record drives all three geometry consumers: `<defs>` outlines,
closed tile fill contours, and `viewBox` bounds.

Any two-path implementation must preserve that coupling. Updating only the
visible `<use>` element would leave fills on the old contour and could clip an
explicit blue path with larger excursions.

### Where blue is currently synthesized

`src/svg/geometry.ts:edgePathTransform()` accepts edge endpoints, color, and
sign. It composes:

1. a blue-only `scale(1, -1)` reflection in native path coordinates;
2. a sign `-1` reversal around the source baseline midpoint; and
3. a similarity transform from the source baseline to the tile edge.

For a normalized horizontal source path, the effective variants are:

```text
red,  sign +1: (x, y) -> (x,  y)
red,  sign -1: (x, y) -> (1-x, -y)
blue, sign +1: (x, y) -> (x, -y)
blue, sign -1: (x, y) -> (1-x,  y)
```

The draw app duplicates these formulas in `draw/geometry.js:edgeMatrix()`.
This is the precise shortcut the task removes when explicit blue data exists.

The sign behavior must remain. Matching adjacent edges have the same color and
opposite signs, and sign reversal is what makes both cells describe the same
physical boundary. Only the color reflection becomes conditional fallback
behavior.

## Recommended renderer design

### Resolve red and blue independently

Extend the renderer option without renaming the existing field:

```ts
export interface RenderBoardSvgOptions {
  readonly pathData?: string;
  readonly bluePathData?: string;
}
```

Resolve `pathData` to the current built-in/custom red geometry. If
`bluePathData` exists, parse and normalize it into a second geometry record. If
it does not exist, retain the reflected-red fallback.

There are two viable internal representations:

1. Keep the existing color-aware transform for fallback renders, and use a
   sign-only transform for explicit blue geometry.
2. Materialize a reflected copy of red as the fallback blue geometry, then use
   one sign-only transform for both colors.

The second model is conceptually cleaner: path selection owns color shape and
edge placement owns sign/orientation. It also matches how Studio must reason
about two visible paths. A helper can reflect every point across the path's
start/end baseline, rather than relying on a global x-axis assumption.

However, default rendering currently has a SHA-256 snapshot. Refactoring the
fallback may produce mathematically identical but textually different matrices
or path definitions. Implementation should either preserve current default SVG
serialization or deliberately update the snapshot after proving geometric
equivalence. Keeping the current transform for the no-blue case is the lowest
risk route if byte stability matters.

### Select path data for every edge consumer

For each tile edge, select red or blue `EdgePathGeometry` from `label.color`.
Then use that same selection for:

* transformed bounds;
* forward versus reversed fill side;
* the outline definition referenced by `<use>`; and
* the placement matrix.

With explicit blue data, SVG `<defs>` needs distinct IDs, for example:

```text
tesselations-edge-path-red
tesselations-edge-path-blue
```

Each `<use>` chooses its color's definition. If preserving exact default output
is important, the renderer can retain the current single
`tesselations-edge-path` definition when `bluePathData` is absent and emit two
definitions only for explicit-blue renders.

Bounds must union the selected path's bounds with its matching transform. A
tall blue path should expand the `viewBox` even when the red path is flat.

### Public exports

`src/index.ts` already exports `src/svg/render-board.ts`, so extending
`RenderBoardSvgOptions` automatically exposes the library feature. No new top
level export statement is needed. README examples should show both paths and
state that the blue path falls back to reflected red.

## Recommended CLI contract

Add `--blue-path <file>` to the two commands that already support `--svg` and
`--path`:

```text
tesselations validate <board.json> [--svg <file>] [--path <file>] [--blue-path <file>]
tesselations generate ... [--svg <file>] [--path <file>] [--blue-path <file>]
```

Recommended semantics:

* `--path` continues to set red.
* `--blue-path` sets an explicit blue path.
* `--blue-path` does not require `--path`.
* Both path flags require `--svg` because they only affect SVG output.
* Both inputs are read and parsed early, matching current `--path` behavior.
* Missing, unreadable, empty, or malformed blue files fail through the existing
  `main()` error handler before output is written.
* `enumerate` remains unchanged.

`svgOutputOptions()` can read both optional files, validate each with the same
parser, and build the expanded render options. Keeping validation symmetric
prevents the blue path from having subtly different accepted syntax.

An alternative name such as `--red-path` plus `--blue-path` is more explicit,
but replacing `--path` would break the just-added CLI contract. Supporting both
`--path` and `--red-path` as aliases adds conflict precedence that the task does
not require.

## Studio Draw changes

### Current state shape

`draw/app.js` has one global editing state:

* `mode`, `nodes`, and `rawPoints` hold the active path representation;
* one `history` supplies undo/redo;
* one `normalizedPathData` feeds every tile preview source;
* the Path data dialog imports/exports one path; and
* mode switches reset the current path and history.

`createPreviews()` creates one `<defs><path>` per tile preview. Every red and
blue `<use>` references it, while `edgeMatrix()` reflects blue. `previewViewBox()`
also takes one path and applies all four color/sign transforms to its control
points.

### Two-path state model

Add `activeColor: "red" | "blue"` and store editing data per color. A practical
shape is:

```js
state.paths = {
  red: { nodes, rawPoints, history, normalizedPathData },
  blue: null, // derived by reflecting red until first explicit blue edit
};
```

The exact nesting can follow the existing functions, but color switching must
preserve at least nodes/raw points, mode-compatible data, and undo history for
each side. A single shared history would make undo cross color boundaries and
is harder for users to predict. Shape remains global because it changes only
preview layout. Editing mode could remain global, though the current
`switchMode()` reset behavior needs care with two stored paths.

Blue fallback should remain *derived*, not copied once at startup. Otherwise a
later red edit would leave an untouched blue side based on stale red geometry.
The blue side becomes independent when the user first edits, draws, clears, or
imports while Blue is active. Reflecting the red editor path across the A-B
baseline gives the blue path displayed in the editor and the normalized blue
data expected by a sign-only preview/renderer transform.

The color toggle should cancel any active pointer interaction before switching,
as shape and mode switches already do. Red should be the initial selection.
`aria-pressed`, editor title/description, active path stroke, statuses, and the
dialog label should identify which color is being edited without relying only
on color.

### Preview definitions and transforms

Each preview SVG should have red and blue source paths. Red `<use>` elements
reference the red source; blue elements reference the explicit/derived blue
source. Once the blue source already contains its intended reflected shape,
`edgeMatrix()` should apply sign only rather than reflecting based on color.

`previewViewBox()` should accept both normalized paths (or a color-to-path
record), transform control points from the path selected for each label, and
union both extents. This is needed for asymmetric paths where only blue has a
large excursion.

The pure geometry tests in `draw/geometry.test.js` currently assert the four
color/sign reflection formulas. Those expectations should be reframed around
path selection plus the two sign variants. Tests should separately cover the
reflected-blue fallback helper.

### Import/export dialog

The existing Path data dialog exposes one textarea. At minimum, opening it
should operate on the active color: Red exports/imports red and Blue
exports/imports blue. The dialog title/label should include the active color so
the copied file can be passed to the corresponding CLI flag.

This active-color design fits the requested switch and requires the least UI
expansion. A two-textarea combined export would not match the CLI's two-file
input and would introduce a new bundle format.

Importing while Blue is active creates an explicit blue path. Copying an
untouched derived blue path should copy its reflected normalized data, so it is
valid as a standalone `--blue-path` file.

## Tests and verification

### Production geometry and renderer

Add coverage for:

* explicit blue path data is normalized and emitted separately from red;
* red and blue `<use>` elements reference the correct definitions;
* explicit blue is not reflected a second time;
* signs still reverse path traversal and matching neighbors coincide;
* tile fills select the same color geometry as outlines;
* a large blue-only excursion expands the `viewBox`;
* blue without custom red uses the built-in red path independently;
* omission of blue produces the existing reflected-red result; and
* default output remains deterministic, ideally preserving the current
  one-tile hash unless serialization intentionally changes.

Both hex and square rendering use the same renderer loop and transform helper.
At least one explicit-blue square test is warranted because both shapes are
public CLI options.

### CLI

Extend `test/cli.test.ts` for:

* `generate --svg --path --blue-path` using visibly different files;
* `validate --svg --blue-path` without `--path`;
* bare `--blue-path`;
* `--blue-path` without `--svg`;
* missing and malformed blue files leaving no SVG;
* help text for `generate` and `validate`, but not `enumerate`; and
* unchanged JSON stdout and command exit status.

### Studio

Pure tests should cover baseline reflection, sign-only transforms, and bounds
over two asymmetric paths. The app currently has no DOM interaction tests, so
the color toggle, independent state, dialog behavior, and preview references
need browser verification unless a small testable state helper is extracted.

Manual/browser checks should include desktop and mobile widths:

1. edit red and confirm untouched blue updates as its reflection;
2. switch to blue, make an edit, and confirm red remains unchanged;
3. switch repeatedly and confirm both histories and paths persist;
4. undo/redo affects only the active color;
5. import/copy path data for each active color;
6. clear explicit blue and confirm the chosen clear semantics;
7. inspect asymmetric red/blue previews for clipping; and
8. feed both copied files to the CLI and compare generated SVG geometry.

Run `npm test` and `npm run test:draw`, then run the Studio server for visual
and interaction verification.

## Likely files changed

* `src/svg/geometry.ts`: separate sign/orientation placement from optional blue
  fallback reflection, or add an explicit-path transform variant.
* `src/svg/render-board.ts`: accept/resolve blue data, select geometry by color,
  emit separate definitions, and calculate color-specific fills/bounds.
* `src/cli/tesselations.ts`: parse/read `--blue-path` and update usage.
* `draw/geometry.js`: add path reflection and sign-only placement; calculate
  two-path preview bounds.
* `draw/app.js`: active color, per-color data/history, preview definitions,
  toggle behavior, and active-color import/export.
* `draw/index.html`: Red/Blue toggle above the drawing area and color-aware
  accessible text hooks.
* `draw/styles.css`: compact toggle layout and active path color treatment.
* `test/svg-geometry.test.ts`, `test/svg-renderer.test.ts`, and
  `test/cli.test.ts`: production and CLI regressions.
* `draw/geometry.test.js`: fallback reflection, explicit-blue transforms, and
  two-path bounds.
* `README.md`: CLI and library two-path examples and fallback semantics.

No changes should be needed in `src/model`, `src/solver`, board JSON parsing,
generation config, or validation.

## Open questions

1. **What should the new CLI flag and library field be called?**
   Recommendation: preserve `--path`/`pathData` as red and add
   `--blue-path`/`bluePathData`. This is additive and avoids alias precedence.
    - yeah, blue-path

2. **When does derived blue become independent?**
   Recommendation: keep blue linked as a live reflection of red until the first
   modifying action while Blue is active. Merely switching to Blue or copying
   its derived data should not detach it.
    - yup

3. **What does Clear do while Blue is active?**
   Two reasonable meanings exist: create an explicit straight blue baseline,
   matching Clear's current behavior, or discard explicit blue and restore the
   reflected-red fallback. Recommendation: make Clear create a straight
   explicit blue path because the button consistently clears the active
   drawing. Restoring fallback would benefit from a separate “Use red mirror”
   action if that workflow is needed.
    - clear restores fallback

4. **Are Path/Draw modes global or remembered per color?**
   Recommendation: keep the selected mode global to match the existing toolbar,
   but retain each color's representation/history when switching colors. The
   current `switchMode()` resets data, so the implementation must define
   conversion/reset behavior carefully rather than accidentally erasing both
   sides.
    - global

5. **Must default SVG output remain byte-for-byte stable?**
   The existing renderer snapshot suggests yes. Recommendation: preserve the
   one-definition/current-transform path when no explicit blue is supplied,
   and use the two-definition path only when `bluePathData` exists. If internal
   unification is preferred, geometric equivalence should be tested and the
   snapshot change called out explicitly.
    - yup

6. **Should Studio offer a way to re-link an explicit blue path to red?**
   The task requires a fallback only when no blue is provided, but after an edit
   Studio otherwise has no way to return to that state. Recommendation: decide
   whether Clear restores fallback; if Clear remains a straight-path action,
   add a small reset-to-mirror command near the Red/Blue toggle.
    - clear restores fallback
