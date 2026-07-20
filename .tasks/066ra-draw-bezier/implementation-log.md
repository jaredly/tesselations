# Editable SVG path implementation log

## Phase 1: Cubic path model and geometry

* Started by preserving the existing freehand helpers and extending the shared
  structured path representation with cubic commands.
* Added validated cubic nodes, evaluation and closest-parameter helpers, exact
  De Casteljau subdivision, immutable anchor/handle edits, simple node splicing,
  and direct curve reshaping with a near-endpoint stability guard.
* Extended transforms, serialization, and preview bounds for cubic controls.
  `npm run test:draw` passes 23 tests (the original 16 plus 7 cubic tests).
* No Phase 1 bugs or workarounds were required.

## Phase 2: Exact editable SVG import

* Started a dedicated parser for the agreed absolute/relative `M/L/Q/C`
  command subset; unsupported SVG commands will fail instead of being sampled
  into an inaccurately editable path.
* The first quadratic-equivalence test used an incorrect editor-space expected
  Y coordinate: normalized perpendicular coordinates scale by the 240-unit A/B
  baseline. Corrected the test expectation from `-10` to `230`; the parser and
  conversion formula were unchanged.
* Added exact parsing and cubic conversion for absolute/relative `M/L/Q/C`,
  repeated parameter groups, SVG numeric forms, and angled/reversed baselines.
  Unsupported commands, closed/multiple subpaths, incomplete coordinates, and
  coincident endpoints fail explicitly.
* Updated `test:draw` to run geometry and parser tests. All 29 tests pass.

## Phase 3: Mode-aware state, history, and editor rendering

* Started restructuring the document and browser state around default Path and
  optional Draw modes, with reset-on-switch semantics and shared previews.
* A concurrent workspace edit changed the SVG view box from `320x220` to
  `320x420`. Preserved it and aligned the exported geometry constant, background
  hit area, and CSS aspect ratio so the lower canvas remains visible and
  interactive instead of becoming dead input space.
* Browser verification found that stationary Path pointer-ups rebuilt the
  segment hit layer. The browser therefore treated the two clicks of a double
  click as targeting different DOM nodes and never emitted `dblclick`. Removed
  the no-op rerender; edits and drags still render normally.
* Editor-level pointer capture also retargeted the completed click sequence to
  the SVG, so `dblclick` did not carry the segment target. Kept capture for
  robust drags and resolved the segment again with `elementFromPoint()` at the
  double-click coordinates.
* Direct curve dragging can reactivate a collapsed handle close to A or B.
  Browser checks showed the decorative endpoint group intercepting that handle's
  modifier-click because it renders later in the SVG. Made fixed endpoint
  decorations noninteractive so handle hit targets consistently win.
* Added default Path and optional Draw mode state, reset-on-switch behavior,
  active-model derivation, per-operation snapshot history, standard undo/redo
  shortcuts, and mode-specific editor/dialog descriptions.

## Phase 4: Editable SVG rendering

* Added stable SVG groups for per-segment hit paths, handle connectors, control
  circles, and interior anchors. Path overlays are rebuilt from canonical nodes
  and removed entirely in Draw mode.
* Added larger transparent hit targets while keeping visible marker dimensions
  stable. The visible path and fixed endpoint decorations do not intercept
  editing events.

## Phase 5: Desktop and touch path interactions

* Added delegated editor-level pointer capture for anchor, independent handle,
  and direct curve dragging. All drag geometry derives from the pointer-down
  snapshot and commits one history entry on completion.
* Added exact desktop double-click and touch double-tap subdivision,
  Command/Control-click deletion, and a coarse-pointer/touch-discovered latched
  Delete mode. Delete mode blocks drag/add gestures until toggled off.
* The double-click and endpoint precedence bugs found during browser testing are
  documented above with their fixes.

## Phase 6: Draw mode and path data

* Preserved the original raw-point freehand pipeline and sampled native SVG
  import in Draw mode. Path mode uses the exact parser and exports cubic data;
  both modes continue to share normalization, preview framing, clipboard, Clear,
  and error-preserving import behavior.
* Mode switches intentionally reset both representations and history, as
  requested; no lossy conversion is attempted.

## Phase 7: Styling and accessibility

* Added a compact Path/Draw segmented control, familiar undo/redo buttons,
  visible Delete state, mode-specific cursors, control/anchor styling, disabled
  states, and operation-level live status updates.
* Updated narrow layouts so mode and action controls wrap without shrinking hit
  targets. Coarse pointers receive wider curve hit strokes; `touch-action` stays
  scoped to the SVG.

## Phase 8: Integration and verification

* Bun successfully bundles the HTML, CSS, and five JavaScript modules. The live
  app serves through `Bun.serve` at `http://localhost:3101/`.
* The in-app browser plugin failed during its own bootstrap with `Cannot redefine
  property: process`, matching the prior draw-task environment issue. Used a
  disposable `/tmp` Playwright harness instead, without adding dependencies or
  repository test artifacts.
* The harness passes desktop and touch scenarios for insertion, anchor/curve
  drag, immutable anchors during curve reshape, undo/redo, modifier deletion,
  Draw mode, valid/invalid import, touch Delete visibility/latching, touch
  double-tap insertion, and touch deletion. No page errors were reported.
* Final verification: all 29 draw tests pass (388 expectations), all 47 existing
  Node tests pass, the production Bun bundle succeeds, and `git diff --check`
  is clean.
* Inspected `1440x900`, `390x844` touch, and minimum-width `320x800`
  screenshots. Controls wrap cleanly, editor text and markers do not overlap,
  all previews are nonblank and unclipped, and the edited preview framing stays
  consistent.
* Removed the disposable `/tmp` interaction harness after verification; no
  Playwright dependency or browser-test artifact was added to the repository.

## Follow-up: Equilateral path bounds

* Centered the fixed A/B baseline vertically in the existing `320x420` editor
  and added a faint, noninteractive diamond guide. Its upper and lower halves
  are exact equilateral triangles sharing A-to-B as their base.
* The guide is visual only; drawing and path editing remain unconstrained.
* All 29 draw tests still pass. Desktop `1440x900` and mobile `390x844`
  screenshots confirm both triangle outlines are visible without clipping or
  overlap.
