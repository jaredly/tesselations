# Implementation log

## Phase 1: Structured path geometry

* Replaced the mixed absolute/relative source literal with typed absolute path
  commands in `src/svg/path.ts`.
* Derived `fundamentalPath` from the structured source and added deterministic
  open/closed serialization, endpoint lookup, and geometry-preserving reversal.
* Added `transformOpenPath()` in `src/svg/geometry.ts`.
* Added tests for source endpoints, double reversal, cubic control reversal,
  closed serialization, and transformation of every command point.
* Verification: strict TypeScript build and all 8 SVG geometry tests pass.
* Issue/deviation: outline path serialization is now normalized to absolute
  commands. Geometry is unchanged, but the renderer snapshot will change in
  addition to the intended fill output.

## Phase 2: Filled tile contours

* Added one closed fill path per valid placement, assembled from the six
  transformed edge paths in direction order.
* Reversed negative-sign source commands before transformation so every side
  traverses the boundary continuously from its world start to end.
* Applied opaque palette colors by unrotated tile type, explicit nonzero fill,
  and cell/type/rotation metadata.
* Kept fills in a global layer below all existing deduplicated outline uses.
* Moved bounds accumulation ahead of shared-outline ownership checks so both
  natural contours of a mismatched pair are included.
* Issue encountered: the focused renderer suite initially failed its legacy
  source-path count and hash assertions. These were expected output-contract
  changes and were replaced/updated only after behavior tests were added.

## Phase 3: Renderer coverage

* Added contour continuity coverage across all 48 oriented tile states.
* Added tests for closed fill structure, placement metadata, explicit fill
  rule, palette indexing, rotation-independent colors, layer order, partial
  boards, and valid/mismatched neighbor pairs.
* Updated the canonical hash after the behavior assertions passed.
* Verification: strict build plus 18 focused SVG geometry/renderer tests pass.
* Bugs/workarounds: none beyond the intentional legacy assertion updates.

## Phase 4: Full and visual verification

* Ran the complete `npm test` workflow: build and all 47 tests pass.
* Rendered an eight-type, mixed-rotation invalid fixture through the real CLI.
  Its contours follow the transformed paths, mismatches overlap/gap naturally,
  outlines stay above fills, and the output is not clipped.
* Rendered a solver-generated valid `4x3` board through the real CLI. Matching
  contours meet cleanly with no straight connectors or visible fill seams.
* Ran `git diff --check`; no whitespace errors were found.
* Issue/workaround: the in-app browser bootstrap failed twice with `Cannot
  redefine property: process`. Used the available Playwright CLI to capture
  both SVGs and inspected the resulting screenshots instead.
* No rendering bugs were found during final verification.
