# Transformed tile fills implementation plan

## Goal

Extend `renderBoardSvg()` so every valid placement has an opaque colored fill
whose boundary is formed by its six transformed edge paths. Keep the existing
edge outlines painted above the fills and keep shared outlines deduplicated.

The implementation must satisfy these decisions from `research.md`:

* select one of the first eight palette colors by unrotated `tileType`;
* use the six transformed `fundamentalPath` curves as the tile boundary, not a
  regular hexagon;
* use the nonzero fill rule;
* render fills at full opacity;
* include rotation in fill metadata;
* let mismatched neighboring contours overlap or leave gaps naturally; and
* retain the existing behavior for empty and malformed cells.

Use one structured representation of the fundamental path to generate both the
existing outline path and the new fill contours. This is preferable to keeping
a literal path string and a second copy of the same geometry: the canonical SVG
snapshot will change for the new fills regardless, and a single source prevents
fill/outline drift.

## Phase 1: Make the source path structured and reversible

### Define path data

Update `src/svg/path.ts` with internal/exported-as-needed types for an open path
made from absolute commands:

```ts
interface OpenPath {
  readonly start: PathPoint;
  readonly commands: readonly PathCommand[];
}

type PathCommand =
  | { readonly kind: "line"; readonly end: PathPoint }
  | {
      readonly kind: "cubic";
      readonly control1: PathPoint;
      readonly control2: PathPoint;
      readonly end: PathPoint;
    };
```

Convert the current `fundamentalPath` into this structure using its absolute
coordinates: one cubic, five lines, and one cubic. Keep `p0`, `p1`,
`nativePathLength`, and `fundamentalPathBounds` consistent with that data.

Avoid importing geometry types into `path.ts`, because `geometry.ts` already
depends on the source path. A small structural `PathPoint` type keeps the module
dependency one-way and remains compatible with geometry helpers.

### Add pure path operations

Add helpers that:

1. serialize an open path deterministically to SVG path data;
2. reverse an open path;
3. serialize a sequence of continuous open paths as one closed path; and
4. format coordinates consistently and normalize negative zero.

Reversal must preserve geometry while changing traversal:

* the reversed start is the original final endpoint;
* line endpoints are visited in reverse order; and
* cubic control points swap order (`C2`, then `C1`) while the command endpoint
  becomes the original command's start.

Derive the exported `fundamentalPath` string from the structured source. It may
use normalized absolute commands instead of preserving the old mixture of
absolute and relative commands.

### Transform structured paths

Add a helper in `src/svg/geometry.ts` that maps an `OpenPath` through a `Matrix`
using the existing `transformPoint()` function. Transform the start, every line
endpoint, both cubic controls, and every cubic endpoint. Keep command ordering
unchanged; reversal remains a separate path operation.

### Phase 1 tests

Extend `test/svg-geometry.test.ts` or add focused path tests to verify:

* the structured source starts at `p0` and ends at `p1`;
* its serialized path has the same geometry/control points as the current
  artwork;
* reversing twice returns the original structured path;
* a reversed cubic swaps controls and endpoints correctly;
* transforming a path transforms every stored point; and
* forward and reversed serialization are deterministic.

### Phase 1 acceptance criteria

* The source artwork has one structured source of truth.
* Existing outline geometry and conservative bounds are unchanged.
* Reversal produces the same curve traversed from `p1` to `p0`.
* `npm run build` passes under the existing strict TypeScript settings.

## Phase 2: Construct one closed contour per tile

### Build each boundary

In `src/svg/render-board.ts`, add a `fills` collection separate from the
existing outline `uses` collection. For every placement accepted by
`isPlacement()`:

1. Resolve `orientedTile(placement.tileType, placement.rotation)`.
2. Compute the cell center as today.
3. Iterate directions `0..5` in order.
4. Compute that side's endpoints and existing `edgePathTransform()` matrix.
5. Use the fundamental path forward when the edge sign is `1`; reverse it when
   the sign is `-1`, so every side traverses its world edge from `start` to
   `end`.
6. Transform the oriented source path through the edge matrix.
7. Append the six continuous sides and serialize them with one initial `M` and
   a final `Z`.

Do not insert straight lines between sides. The transformed endpoints already
meet at the shared hex vertices; a discontinuity indicates a path orientation
or numeric serialization defect and should be caught by tests.

### Assign fill styling and metadata

Import `colors` from `src/svg/colors.ts`, retrieve
`colors[placement.tileType]`, and fail clearly if that expected entry is absent.
Prefix the six-digit value with `#`.

Emit one element per placement with explicit attributes:

```xml
<path data-cell-index="..." data-tile-type="..." data-rotation="..."
  d="..." fill="#..." fill-rule="nonzero"/>
```

No opacity attribute is needed for an opaque fill. Keep `fill-rule="nonzero"`
explicit so the selected behavior is stable and inspectable.

### Preserve outline behavior

Continue to emit the existing outline `<use>` elements and shared-edge
ownership metadata unchanged. Serialize in this global order:

1. root `<svg>` and `<defs>`;
2. all tile fill paths in row-major cell order;
3. all deduplicated edge outline uses; and
4. closing `</svg>`.

Do not interleave fills and outlines per cell, because a later fill could cover
an earlier shared outline. The root `fill="none"` remains appropriate for the
outline definition; each filled path overrides it explicitly.

### Bounds and invalid boards

Compute the transformed matrix and union its conservative path bounds for all
six sides of every valid placement before applying the shared-outline ownership
skip. This ensures the view box contains both tile contours when mismatched
neighbors have different boundary shapes.

Continue to render mismatched contours without clipping or reconciliation.
Their natural overlap/gap and row-major paint order are the intended result.
Continue to leave null and malformed cells blank while preserving full board
layout bounds.

### Phase 2 acceptance criteria

* Every valid placement emits exactly one closed filled contour.
* The contour consists only of the six transformed edge paths.
* Fill color depends on `tileType`, never `rotation`.
* Every fill is painted before every outline.
* Existing edge metadata, shared-edge counts, and invalid-board support remain
  intact.
* The view box includes every fill and outline contour.

## Phase 3: Expand renderer coverage

Update `test/svg-renderer.test.ts` with behavior-level assertions in addition to
the deterministic snapshot.

### Fill structure

* A one-cell board emits one filled `<path>`, six outline `<use>` elements, and
  one source path in `<defs>`.
* The filled path has `fill-rule="nonzero"`, a closing `Z`, and placement
  metadata for cell index, tile type, and rotation.
* Fill elements appear after `</defs>` and before the first outline `<use>`.
* On a multi-cell board, the last fill appears before the first outline.

Use an attribute such as `data-tile-fill` or a similarly unambiguous selector
if needed so tests can distinguish tile paths from the source path in `<defs>`.

### Palette and rotation

* Render tile types `0..7` and assert fills use palette entries `0..7` with a
  leading `#`.
* Render all rotations of a fixed tile type and assert their fill color is
  identical while their boundary data changes as appropriate.
* Assert palette entries 8 and 9 never appear as tile fills.

### Geometry and continuity

* For all 48 oriented states, construct the six sides and numerically assert
  each side's end equals the next side's start within the existing tolerance.
* Verify a negative-sign side is traversed world `start -> end` after reversal.
* Verify transformed fill command points and controls match the separately
  transformed source used by the corresponding outline.

Prefer testing structured path data before serialization rather than parsing
the generated `d` string back into geometry.

### Partial and invalid boards

* Null and malformed placements emit no fill.
* A valid occupied neighbor pair emits two fills but still only eleven outline
  uses.
* A mismatched neighbor pair also emits two natural contours and eleven outline
  uses.
* The mismatched pair's bounds account for both versions of the shared side.

### Snapshot

Update the canonical one-tile SHA-256 expectation only after the behavior tests
pass. Treat the hash as a final serialization guard, not the primary proof that
the contour is correct.

### Phase 3 acceptance criteria

* Tests cover all tile types, rotations, sign directions, fill ordering, empty
  cells, valid adjacencies, and mismatched adjacencies.
* Existing renderer and CLI tests still pass aside from intentional snapshot
  updates.
* Serialization remains deterministic across repeated calls.

## Phase 4: Verify the rendered result

### Automated verification

Run:

```sh
npm test
```

This builds the strict TypeScript project and runs the complete compiled test
suite, covering library and CLI integration.

Also run `git diff --check` for edited tracked files and inspect the final diff
for accidental changes to model, solver, or CLI behavior.

### Visual verification

Create a temporary board fixture containing all eight tile types and multiple
rotations, render it through the real CLI/library path, and inspect the SVG in a
browser at both normal and enlarged scale. Check:

* each fill follows the arrow-shaped boundary rather than the regular hex;
* all six joins close without straight connector artifacts;
* valid shared boundaries meet cleanly;
* mismatched boundaries overlap or gap naturally;
* outlines remain above every fill;
* red and blue outlines remain legible over all eight opaque colors;
* no path is clipped by the view box; and
* there are no unexpected background-colored seams between valid neighbors.

If visual inspection reveals contrast concerns, report them rather than changing
the agreed opaque palette or outline colors outside this task's contract.

### Final acceptance criteria

* `npm test` passes.
* A board with all eight tile types renders with eight rotation-independent
  colors.
* Filled boundaries match the transformed outline geometry at every side.
* Valid neighbors meet cleanly and invalid neighbors render naturally.
* The standalone SVG remains deterministic, responsive, and unclipped.
