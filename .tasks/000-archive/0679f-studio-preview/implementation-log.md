# Draw Studio preview implementation log

## Phase 1: Preview adapter and tests

* Added `draw/board-preview.js` as a DOM-free adapter over the production
  solver and SVG renderer. It fixes dimensions at 10 by 10, passes rhombus
  angles only for rhombus boards, and returns the solver's resolved seed.
* Added deterministic coverage for hex, square, rhombus, 100 fills, production
  palette/stroke colors, independent blue geometry, and generated seeds.
* Added the adapter test to `npm run test:draw`.
* Verification: 44 Draw Studio tests pass; the adapter browser bundle builds.
* Issues/workarounds: none. Bun resolves the adapter's production TypeScript
  imports for both tests and browser builds.

## Phase 2: Modal structure and state

* Added the toolbar Preview command and a dedicated native dialog with seed,
  status, preview surface, Regenerate, Download SVG, and close controls.
* Added isolated session seed, SVG, and immutable-snapshot slots to Studio
  state without changing path editing or history behavior.
* Verification: the intermediate Studio HTML bundle builds successfully.
* Issues/workarounds: none.

## Phase 3: Preview behavior

* Wired fresh red/blue path snapshots, shape/angle capture, stable session seed,
  explicit regeneration, and solver failure handling.
* Generated SVG is parsed as XML and verified as an SVG root before insertion;
  stale visible/downloadable output is cleared on every failure.
* Download uses the exact stored renderer string through a temporary Blob URL
  and shape-specific 10x10 filename.
* Verification: 44 Draw Studio tests pass and the complete Studio browser
  bundle builds with the production solver/renderer graph.
* Issues/workarounds: none. The synchronous 10x10 generation remains fast
  enough that a worker/loading state is unnecessary at the current size.

## Phase 4: Responsive presentation

* Added a wide but viewport-constrained preview dialog, stable seed/status
  rows, a scroll-safe white SVG surface, and wrapping action controls.
* Updated the narrow toolbar action row to wrap now that it contains Preview.
* Kept renderer-owned fill, stroke, and view-box styling untouched.
* Verification: the styled Studio bundle builds and `git diff --check` passes.
* Issues/workarounds: none in CSS/build checks.

## Phase 5: Final verification

* Verification: 110 production/CLI tests pass, 44 Draw Studio tests pass, the
  full Studio browser bundle builds, `git diff --check` passes, and the live
  server returns the updated page and bundled assets at
  `http://localhost:3191/`.
* Kept the dev server running on port 3191 for direct inspection.
* Issue: port 3000 was already occupied. Starting a different local port inside
  the command sandbox also reported `EADDRINUSE`; starting port 3191 with the
  approved local-server permission resolved it.
* Issue: automated visual/browser checks could not run because the bundled
  in-app browser connector fails during required setup with `Cannot redefine
  property: process`. A clean connector-session retry reproduced the failure,
  and setup fails before its troubleshooting API becomes available. No
  unsupported alternate browser backend was used.

## Follow-up: Border presentation

* Changed production SVG borders to thin black strokes by default
  (`stroke="#000000"`, `stroke-width="0.35"`).
* Added renderer option `colorBorders` and CLI flag `--color-borders` to opt
  back into red/blue strokes. The CLI flag requires `--svg` and is documented
  in help and README.
* Locked the Studio 10x10 adapter to black borders. A follow-up clarification
  restored red/blue borders for individual tile thumbnails while retaining
  their thinner `stroke-width: 0.02`.
* Added library, CLI, and Studio coverage for black defaults, colored opt-in,
  thin widths, flag validation, and help text.
* Verification: 113 production/CLI tests pass, 44 Draw Studio tests pass, the
  browser bundle builds, and `git diff --check` passes.
* Issue: the canonical SVG hash changed because stroke color, width, padding,
  and serialized output intentionally changed. Updated the snapshot to the new
  deterministic hash; no workaround was required.
