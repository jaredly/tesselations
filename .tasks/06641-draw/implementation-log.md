# Fundamental path drawing app implementation log

## Phase 1: Bun app scaffold

* Added a `Bun.serve` HTML route, semantic editor/gallery shell, initial
  responsive styles, and opt-in `draw`/`test:draw` package scripts.
* Kept the existing Node build/test workflow and dependency files unchanged.
* No implementation issues encountered. The tile gallery is intentionally a
  static placeholder until the geometry phase.

## Phase 2: Pure path and tile geometry

* Added DOM-free helpers for sample filtering, nearest-A orientation,
  midpoint-quadratic smoothing, exact endpoint completion, normalized path
  serialization, tile labels, SVG edge matrices, and shared preview bounds.
* Added Bun tests covering all tile types, input edge cases, color/sign
  transforms, endpoint mapping, deterministic output, and extreme bounds.
* The single-point case needs special handling because one sample cannot be
  snapped independently to both A and B; it is kept as a straight waypoint and
  joined to both endpoints.

## Phase 3: Live SVG editor and previews

* Replaced the static preview placeholders with eight unrotated SVG tiles, each
  containing six transformed uses of the shared normalized path.
* Added pointer capture, coalesced mouse/pen/touch samples, one-render-per-frame
  scheduling, live smoothing/completion, nearest-A orientation, clear/reset,
  and a common dynamic preview view box.
* Preview DOM is created once; live frames update only path data and view-box
  attributes to avoid layout churn.

## Phase 4: Path import and export

* Added a normalized `(0,0)` to `(1,0)` SVG `d` interchange view, clipboard
  copy with a selection fallback, and non-destructive validation errors.
* General SVG imports use the browser's native path parser/length sampling, then
  map the imported start/end baseline onto editor A/B. This supports the current
  cubic/relative source path without adding a parser dependency.
* Import is intentionally geometry-approximate rather than command-lossless;
  the dialog calls this out, and invalid imports preserve the current drawing.

## Phase 5: Responsive styling and accessibility

* Finished the compact desktop/mobile workspace, stable preview grid, bounded
  path-data dialog, focus indicators, accessible control relationships, live
  status sizing, and touch-only scroll suppression on the editor.
* Added a narrow-screen toolbar wrap so the title and commands do not collide at
  the 320px minimum viewport. No decorative assets or dependencies were added;
  the live Tessera SVGs remain the primary visual content.
