# Independent blue edge path implementation log

## Phase 1: Production geometry and renderer

* Added `edgePathPlacementTransform()` for sign-only placement of independently
  authored geometry while retaining `edgePathTransform()` unchanged for the
  reflected-blue fallback.
* Added `RenderBoardSvgOptions.bluePathData` and an explicit-blue rendering
  branch with separate red/blue SVG definitions, color-specific fill paths, and
  color-specific bounds.
* Kept the existing one-definition rendering branch when blue is omitted; the
  canonical default SVG hash remains unchanged.
* Added geometry and renderer tests covering authored orientation, separate
  definitions, fill/bounds selection, malformed blue input, square rendering,
  and deterministic output.
* Verification: `npm test` passed all 90 tests.
* Issue encountered: two new renderer assertions initially failed TypeScript
  compilation due to a missing import and a mixed string/number comparison.
  Both were test-only mistakes and were corrected before the full run.

## Phase 2: CLI and documentation

* Added early `--blue-path` file parsing and validation for `generate` and
  `validate`; it requires `--svg` but works without `--path`.
* Passed blue data through the existing renderer options without changing JSON
  stdout, exit codes, solver behavior, or enumeration.
* Updated CLI help and README CLI/library examples with red/blue naming and the
  reflected-red fallback contract.
* Added CLI coverage for two custom files, blue-only validation, dependency and
  file errors, malformed early input, and help visibility.
* Verification: `npm test` passed all 93 tests.
* Issues/workarounds: none.

## Phase 3: Studio geometry

* Added generic path reflection across arbitrary baselines, preserving line,
  quadratic, and cubic commands.
* Added `edgePlacementMatrix()` for sign-only preview placement.
* Extended `previewViewBox()` to select red/blue source geometry per edge while
  retaining mirrored-red defaults for existing one-path callers.
* Added pure tests for reflection, involution, angled baselines, sign-only
  placement, and asymmetric blue bounds for hex and square previews.
* Verification: `npm run test:draw` passed all 35 tests.
* Issues/workarounds: none.

## Phase 4: Studio state and UI

* Added Red/Blue side controls above the editor with accessible pressed state,
  active-color headings/descriptions, and color-specific editor strokes.
* Refactored state into per-color, per-mode geometry and histories. Nullable
  blue state represents the live reflected-red fallback.
* Implemented first-edit blue materialization, active-color undo/redo, global
  Path/Draw switching without inactive-side loss, and undoable Clear-to-mirror.
* Updated previews to use separate red/blue definitions and sign-only matrices;
  the Path Data dialog now imports/exports and labels the active side.
* Added responsive styling for the side control and verified desktop/mobile
  screenshots with non-overlapping controls.
* Verification: `node --check draw/app.js`, `npm run test:draw`, `npm run build`,
  and the task-local Playwright browser verifier all passed.
* Issue encountered: the in-app browser controller could not initialize because
  its runtime attempted to redefine a protected `process` property. Workaround:
  used the already cached Playwright browser library without changing project
  dependencies.
* Issue encountered: the first standalone verifier tried to import `/app.js`
  directly, but Bun exposes the HTML entry through a bundled module URL.
  Workaround: verified state transitions through the user-visible Path Data
  dialog instead of adding a production debug global.
* Issue encountered: a curve-drag check initially targeted the center of the
  SVG path bounding box, which was not necessarily on the curve. Workaround:
  targeted the actual half-length point transformed into screen coordinates.

## Phase 5: End-to-end verification

* Ran the complete production/CLI suite: `npm test` passed all 93 tests.
* Ran the complete Studio suite: `npm run test:draw` passed all 35 tests.
* Ran the task-local Playwright verifier at desktop and mobile widths; live
  fallback updates, first-drag materialization, explicit independence,
  Clear/undo/redo, global mode persistence, dialog behavior, preview sources,
  and viewport fit all passed with no page errors.
* Saved verified screenshots as `studio-desktop.png` and `studio-mobile.png` in
  the task directory.
* Completed Studio-format two-file CLI round trips for 2x2 hex and square
  boards. Both solved and emitted two definitions, four fill contours, and the
  expected deduplicated outlines (19 hex, 12 square).
* Confirmed the generated definitions retain the authored asymmetric red/blue
  control coordinates and `git diff --check` reports no whitespace errors.
* Issues/workarounds: no additional product issues. Temporary round-trip files
  and generated SVGs were kept under `/tmp` and did not modify the repository.
