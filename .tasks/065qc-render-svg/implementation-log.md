# SVG renderer implementation log

## Phase 1: Source path contract

* Corrected `p1` from `(50,0)` to the path's actual final endpoint,
  `(12.82419301,0)`.
* Added a derived native baseline length and conservative bounds covering the
  path's line endpoints and Bezier control points.
* Issue: the task originally described a 50-unit baseline. The inline research
  answer confirmed the shorter endpoint, so the renderer will derive its native
  scale from `p0`/`p1` instead of retaining the stale value.

## Phase 2: Geometry and transforms

* Added pure point, bounds, affine-matrix, flat-top hex, axial placement, and
  edge-transform helpers in `src/svg/geometry.ts`.
* Added numeric tests for all six direction mappings, both signs, blue's
  pre-transform reflection, and conservative transformed bounds.
* Workaround: matrices are composed in code and serialized later as one SVG
  matrix, avoiding SVG transform-list ordering ambiguities.
* Bug encountered: the initial bounds test rounded the path's minimum y value
  by roughly one floating-point unit and failed an exact comparison. The test
  now uses the same `1e-9` tolerance as the transform assertions.

## Phase 3: SVG serialization

* Added a deterministic standalone SVG string renderer using one definition and
  one `<use>` per emitted edge.
* Shared occupied edges use lower-index ownership; null and malformed cells are
  blank, while rule-invalid adjacencies remain renderable.
* The view box unions transformed artwork bounds with the full board footprint,
  preserving partial-board layout and preventing clipping.
* Styling is intentionally internal and minimal: no fill/background, moderate
  rounded strokes, and recognizable red/blue colors.
* The serializer snapshot is stored as a SHA-256 hash so the test locks the full
  output without embedding a long SVG literal in the test source.

## Phase 4: Public library API

* Exported `renderBoardSvg` from the package root.
* Added a README example and documented partial, malformed, mismatched, and
  shared-edge behavior.
* Kept matrix, bounds, and rendering-style details out of the package root API.

## Phase 5: CLI SVG output

* Added `--svg <file>` to `generate` and `validate`; existing JSON stdout and
  validation/generation exit statuses remain unchanged.
* SVG files are written only when a board exists and can be laid out. Missing
  parent directories and other filesystem errors use the existing CLI error
  path.
* Added compiled-CLI subprocess tests for successful generation, invalid-board
  validation, timeout behavior, missing flag values, write failures, and help.
* Deliberate scope: `enumerate` remains unchanged because one file path cannot
  represent its potentially many streamed boards.

## Phase 6: End-to-end verification

* Generated and inspected standalone `1x1` and `6x4` SVGs through the compiled
  CLI. They contain 6 and 91 edge uses respectively, matching single ownership.
* Added a final invariant test proving both sides of a valid adjacency calculate
  the same physical path matrix.
* Browser workaround: the in-app browser runtime failed during initialization
  with `Cannot redefine property: process`. Used the available Playwright CLI
  to render desktop screenshots instead.
* Bug encountered: a pixel-edge check found colored antialiasing on the first
  and last rows of the dense-board screenshot. Half-stroke view-box padding was
  geometrically sufficient but left no rasterization clearance; increased it
  to one full stroke on every side and rechecked the rendered borders.
* Final visual result: both SVGs are nonblank with clear border pixels after the
  padding fix; red/blue reflection, reversed paths, and the axial layout render
  as expected. The supplied path extends far beyond its short baseline, so
  larger boards are visually dense; this follows the confirmed path contract.

## Follow-up: Replacement fundamental path

* Updated the conservative bounds and geometry fixtures for the translated,
  shorter replacement curve supplied after the initial implementation.
* Bug prevented: blue's native x-axis reflection now moves the translated
  baseline from negative to positive y. Generalized edge mapping to use the
  reflected endpoints, preserving the required flip-before-transform order.
* Replaced the remaining hard-coded baseline length in renderer tests with the
  derived `nativePathLength`.
