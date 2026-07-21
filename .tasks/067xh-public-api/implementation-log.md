# Public API implementation log

## Phase 1: Solve facade

Status: complete

* Started the public `solveBoard` facade while retaining the old barrel until
  dependent tests and Studio can migrate in Phase 3.
* Added public input, solved-board, result, constraint, and stats types in
  `src/solve-board.ts` without exposing restart/decision-limit tuning.
* Added a wrapper over the existing generator that validates its success
  invariant and returns non-null cells with explicit resolved shape geometry.
* Added focused tests for all shapes, deterministic results, fixed/partial
  constraints, weights/count bounds, timeout, cancellation, and stats.
* Verification: root TypeScript build and `solve-board.test` pass.
* Issues/workarounds: none. The old root barrel remains temporarily available
  by design until Phase 3 migrates its consumers.

## Phase 2: Piece geometry

Status: complete

* Extracted shared internal edge-path resolution/placement so the standalone
  renderer and piece converter use identical red/blue reflection and sign
  behavior.
* Added exact cubic Bezier bounds by evaluating derivative roots, without
  changing the renderer's existing conservative view-box behavior.
* Added `piecesFromSolvedBoard` with centered piece coordinates, local ordered
  edges, placement/color/sign metadata, reciprocal neighbors and offsets,
  shared/boundary edge IDs, tight local bounds, and aggregate bounds.
* Added runtime rejection for malformed, partial, edge-invalid boards and
  invalid path/side-length options.
* Added tests across hex, square, acute/obtuse rhombus, custom multi-command
  paths, Umkehr-shaped flattening, IDs, neighbors, scaling, and tight bounds.
* Verification: full root suite passes (135 tests).
* Issue: the initial shared-helper refactor left one stale renderer variable;
  the TypeScript build caught it immediately and it was corrected.
* Issue: one tight-bounds test assumed a curve crossed a negative control-point
  value. The actual curve stayed nonnegative, so the assertion was corrected
  to distinguish curve extrema from control-polygon bounds.

## Phase 3: Package boundary and Studio migration

Status: complete

* Replaced all root wildcard exports with explicit exports for exactly
  `solveBoard`, `piecesFromSolvedBoard`, and their required structural types.
* Migrated implementation tests from `src/index.ts` to direct module imports
  and added a public contract test for runtime keys and type composition.
* Migrated Studio preview generation to the new solve/piece APIs. Studio now
  owns its fill palette and serializes fills plus one black outline per edge ID
  without depending on Tesselations's internal SVG renderer.
* Updated Studio tests for piece-driven red/blue geometry and edge-ID outline
  deduplication while retaining all prior shape, seed, fill, and footprint
  coverage.
* Rewrote README library documentation around the two-function facade,
  centered bounds, per-result IDs, custom paths, and Umkehr mask adaptation.
* Verification: root suite passes (137 tests); Studio suite passes (58 tests);
  emitted runtime keys are exactly the two intended functions.
* Issue: the first public contract fixture used a tile-count maximum larger
  than its one-cell board. Solver validation correctly rejected it; the fixture
  was corrected to a maximum of one.
* Workaround: removing `renderBoardSvg` from the root would otherwise break
  Studio. Rather than adding another public subpath, Studio now performs only
  SVG presentation serialization over public `PieceSet` geometry.

## Phase 4: End-to-end verification

Status: complete

* Verified the emitted root JavaScript exposes only `solveBoard` and
  `piecesFromSolvedBoard` and the root declaration explicitly lists only the
  agreed facade types.
* Replaced public aliases for `TileCountBound` and `SolveStats` with structural
  interfaces after declaration inspection showed references to internal solver
  modules.
* Root suite: 137/137 tests pass.
* Studio suite: 58/58 tests pass; Studio typecheck and production library build
  pass.
* Studio Playwright suite: 3/3 Chromium tests pass, including visible preview
  generation and SVG download.
* Tesselations and Studio dry-run package checks pass. Tesselations's existing
  `files: ["dist/src"]` policy includes compiled internals in the tarball, but
  the package export map exposes only the root facade.
* Targeted searches confirm no wildcard root export, no old Studio
  `generateBoard`/`renderBoardSvg` usage, no accidental root imports outside
  the public contract test, and no `@umkehr/jigsaw` source/runtime dependency.
* `git diff --check` passes.
* Workaround: the first Playwright attempt could not bind its Vite server under
  the filesystem/network sandbox (`EPERM` on `127.0.0.1:15176`). Rerunning the
  same suite with approved local-server permissions passed without code
  changes.
