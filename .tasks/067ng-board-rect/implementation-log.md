# Rectangular board implementation log

## Phase 1: Board topology

Status: complete.

* Began centralizing finite-region coordinates and neighbors separately from
  tile catalogs.
* Added odd-column-down hex conversion, angle-aware rhombus lattice conversion,
  and a shape-resolved immutable topology API.
* Added direct model coverage for coordinate round trips, parity boundaries,
  reciprocal neighbors, bounded rhombus shear, angle isolation, and unchanged
  square coordinates.

Issues/workarounds:

* Rhombus staggering cannot use a renderer-only fractional row shift without
  breaking full-edge adjacency. The implementation uses integer lattice-row
  correction, which makes finite-region adjacency angle-dependent and requires
  a shared resolved topology.
* Removing finite-region lookup from `TileSystem` intentionally caused an
  intermediate TypeScript build failure in the remaining spatial consumers.
  Solver, validator, metrics, renderer, and topology-dependent tests were then
  migrated together to prevent mixed old/new adjacency semantics.

## Phase 2: Solver, validation, and metrics

Status: complete.

* Bound one resolved topology into normalized generation options and switched
  CSP propagation to it.
* Switched validation and every spatial variety metric to a topology resolved
  from the board shape and angle.
* Updated the periodic hex motif fixture to use resolved axial parity and the
  rhombus generation assertion to use board topology rather than tile catalog
  state.
* Added a narrow rhombus enumeration fixture proving disconnected components
  receive independent checkerboard choices.

Issues/workarounds:

* Offset conversion produces negative axial rows in later columns. The periodic
  motif used JavaScript remainder directly, which returns negative values; it
  now uses mathematical modulo for both parity axes.
* The old `bench-20-2` restart fixture became easy under the new hex constraint
  graph. Replaced it with `rect-20-14`, which deterministically solves on its
  second attempt and continues testing restart recovery.
* Two one-tile renderer expectations were already stale against the palette in
  repository `HEAD`. The color assertion now derives from `colors[0]`, and the
  canonical hash was refreshed to the current palette. One-tile geometry did
  not change in this task.

## Phase 3: SVG rendering

Status: complete.

* Resolved topology beside polygon layout and used it for board bounds, cell
  centers, and shared-edge ownership.
* Removed the renderer's unconditional use of hex coordinates, which would
  otherwise have shifted square boards when hex semantics changed.
* Added numeric renderer tests for alternating hex column heights, bounded
  acute/right/obtuse rhombus row shear, and cross-row shared-outline ownership.
* Added a disconnected narrow-rhombus metrics regression to cover finite and
  deterministic normalization on the new boundaries.

Verification:

* `npm test`: 124/124 passing after Phases 1-3.

## Phase 4: Documentation and integration

Status: complete.

* Updated README rules, schema interpretation, and deterministic-seed wording
  for staggered hex/rhombus regions and unchanged square grids.
* Added CLI SVG integration coverage for alternating hex column heights.
* Added Draw preview adapter coverage for staggered hex and bounded-shear
  acute/right/obtuse rhombus output.

Verification:

* `npm test`: 125/125 passing.
* `npm run test:draw`: 45/45 passing.

## Phase 5: End-to-end verification

Status: complete with browser limitation.

* Browser bundle built successfully with 25 modules.
* `git diff --check` passed.
* Smoke-tested deterministic generation, independent validation, and nonblank
  SVG rendering for hex `10x10`/`3x8`, square `10x10`, rhombus `10x10` at 35,
  60, 90, 120, and 155 degrees, and narrow rhombus `1x8`/`2x8` cases.
* Audited topology resolution and changed the bound rhombus implementation to
  compute its cosine once per operation rather than during every neighbor
  lookup.

Issues/workarounds:

* Sandboxed server startup reported `EADDRINUSE` for available ports. Starting
  the Studio with approved local-listener permissions worked on port 5180.
* In-app browser setup failed with `Cannot redefine property: process`, both
  initially and after resetting its runtime. Because the required browser
  surface never initialized, desktop/mobile screenshots and pixel inspection
  could not be completed. The server was stopped, and automated production,
  Draw adapter, renderer geometry, and browser-bundle checks cover the changed
  behavior.
