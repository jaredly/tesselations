# Square tile support implementation log

## Baseline

* Started from a working tree with unrelated `.gitignore` and task-directory
  changes; those files will not be reverted or folded into this implementation.
* The custom CLI SVG path work from task `066vd-custom` is already present in
  the source/tests. Square rendering must compose with `RenderBoardSvgOptions`
  and preserve custom outline, fill, and view-box behavior.
* Implementation is proceeding in the seven phases from `plan.md`, with tests
  run after each behaviorally complete phase.

## Phase 1: Shape, topology, and catalogs

Status: complete. Full production suite passed (67 tests).

* Added strict `TileShape` resolution, square grid directions/neighbors, and
  immutable hex/square tile-system records.
* Compile issue: widening the existing public hex `OrientedTile.edges` tuple to
  a generic array caused all indexed edge reads to become possibly undefined
  under `noUncheckedIndexedAccess`. Kept the legacy six-edge tuple intact and
  confined variable-length edges to the new internal `SystemOrientedTile`.
* Compile issue: `Placement` and generation constraint inputs used hex-only
  numeric unions. Generalized those input fields to numbers and retained strict
  selected-system runtime guards, while leaving legacy hex catalog constants
  narrowly typed.

## Phase 2: Validation and CSP engine

Status: complete. Full production suite passed (72 tests).

* Replaced fixed 48-state bitset operations with selected-mask helpers while
  preserving `popcount48` and the legacy hex compatibility table exports.
* Added cached compatibility/type-mask tables per immutable tile system and
  threaded the selected system through constraints, propagation, search,
  enumeration, board construction, and independent validation.
* Added square generation, enumeration, constraint, compatibility, mismatch,
  partial-shape, and interleaved-shape regression coverage.

## Phase 3: Variety metrics and scoring

Status: complete. Full production suite passed (75 tests).

* Metric collection now derives buckets, directions, axes, neighbor signatures,
  and target-frequency length from the board's selected system.
* Preserved raw metric fields and added normalized components for entropy,
  adjacency repetition, axis runs, neighborhood repetition, and target error.
  Existing weights now score those normalized components.
* No scoring-specific bugs were encountered; candidate selection intentionally
  changes for hex because the agreed normalization applies to both shapes.

## Phase 4: SVG rendering

Status: complete. Full production suite passed (81 tests).

* Added immutable hex/square render layouts while preserving the legacy hex
  geometry wrappers and canonical SVG hash.
* The renderer now resolves board shape once and uses its catalog, layout,
  placement guard, neighbors, fills, and edge ownership. Square custom paths
  reuse the existing per-render resolved geometry and expand bounds correctly.
* No renderer bugs were encountered after the layout boundary was introduced;
  the custom-path integration remained orthogonal as intended.

## Phase 5: CLI, public API, and documentation

Status: complete. Full production suite passed (86 tests).

* Added strict CLI/config shape resolution with explicit CLI precedence, shape
  in generation settings/documents, square enumeration, and composition with
  SVG/custom-path output.
* Updated README rules, examples, JSON compatibility, tile ranges, and solver
  state counts. Fixed the initial square library example to avoid referencing
  hex-only tile type 7.
* No CLI bugs were encountered in integration tests.

## Phase 6: Draw Studio

Status: complete for implementation and automated coverage. Studio suite passed
(31 tests).

* Refactored preview geometry into immutable hex/square records, added square
  label/transform/bounds tests, and kept all existing path editing tests green
  (31 Studio tests total).
* Diff-review regression caught: the first generic bounds implementation
  removed the established square framing around hex previews. Added per-system
  minimum extents so hex retains its prior `1.08` framing while square uses an
  analogous `0.58` frame.
* Environment issue: port 3000 was already occupied when starting the Studio.
  Browser verification uses an alternate local port; no application change was
  needed.
* Browser-tool issue: the supported in-app browser bootstrap repeatedly failed
  with `Cannot redefine property: process`, including after resetting its
  runtime. The Bun server and bundled HTML/assets were verified directly on
  port 3102, but interactive clicks/screenshots and mobile visual inspection
  could not be completed through the required browser surface.

## Phase 7: End-to-end verification

Status: complete, with the browser-tool limitation noted under Phase 6.

* `npm test`: 86/86 production tests passed after a strict TypeScript build.
* `npm run test:draw`: 31/31 Studio geometry/path tests passed.
* `git diff --check`: passed.
* Fixed-seed hex and square `3x2` generation both solved, emitted explicit
  shapes and finite normalized metrics, and wrote SVGs. The hex SVG contains 6
  fills/27 owned outlines; the square SVG contains 6 fills/17 owned outlines.
* Square `2x2` enumeration emitted five valid, explicitly square solutions and
  stopped with the expected `limit-reached` summary.
* The Studio dev server is running at `http://localhost:3102/`; its bundled page
  responds and includes the Hex/Square control and mutable editor guide.

## Final status

Square support is implemented across board serialization, tile catalogs,
topology, validation, generation, enumeration, normalized variety scoring, SVG
rendering (including custom paths), CLI/config handling, public exports/docs,
and Draw Studio previews. Hex remains the default, shape-less input remains
legacy hex, and the canonical default hex SVG snapshot is unchanged.
