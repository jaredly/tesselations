# SVG board renderer implementation plan

## Goal

Add a dependency-free SVG renderer for Tesselations boards and expose it through both
the library and the existing CLI.

The renderer must:

* use the custom path in `src/svg/path.ts` for every rendered edge;
* map the path's actual baseline, `(0,0)` to approximately `(12.824,0)`, onto a
  hex side;
* vertically reflect blue paths in native coordinates before any other path
  transform;
* represent a reversed arrow by rotating the native path 180 degrees about the
  midpoint of its baseline;
* render each shared occupied edge exactly once;
* leave empty cells blank;
* render boards with rule violations where the geometry is still meaningful;
* return a standalone SVG string from the library; and
* let `generate` and `validate` write that SVG to a file with `--svg <path>`.

Keep the implementation independent of browser DOM APIs and runtime packages.
The existing model remains the source of truth for tile rotations and edge
labels.

## Phase 1: Correct and formalize the source path

### Path contract

Update `src/svg/path.ts` so its exported endpoint agrees with the actual final
SVG command:

```ts
export const p0 = { x: 0, y: 0 };
export const p1 = { x: 12.82419301, y: 0 };
```

Derive the native baseline length from these points rather than repeating the
number in the renderer. Preserve `fundamentalPath` as the single source of path
data.

Add a conservative native-coordinate bounding box for the path. It may use the
minimum and maximum of the path's endpoints, line endpoints, and Bezier control
points; that box can be slightly larger than the exact curve bounds, but it must
never be smaller. The renderer needs this because the path extends far from its
baseline and a view box based only on hex vertices could clip it.

If these details are not intended as general public API, keep the bounding box
and native length internal to the `src/svg` modules. `fundamentalPath`, `p0`, and
`p1` can retain their current exports.

### Acceptance criteria

* `p1` equals the path's final endpoint.
* The baseline length is positive and finite.
* The declared bounds contain every explicit point and Bezier control point in
  `fundamentalPath`.
* The path string itself is unchanged except for formatting if necessary.

## Phase 2: Implement and test SVG geometry

Create `src/svg/geometry.ts` containing pure geometry types and helpers. Keep
SVG string construction out of this module.

### Hex and board coordinates

Use a flat-top regular hexagon with clockwise vertices in SVG coordinates. For
side length `S`, centered at the origin:

```text
v0 = ( S,              0)
v1 = ( S/2,  sqrt(3) S/2)
v2 = (-S/2,  sqrt(3) S/2)
v3 = (-S,              0)
v4 = (-S/2, -sqrt(3) S/2)
v5 = ( S/2, -sqrt(3) S/2)
```

World edge `d` runs from `v[d]` to `v[(d+1) mod 6]`. This makes the edge normals
agree with the six neighbor directions in `src/model/hex-grid.ts`.

Use the native path baseline length as the default hex side length. This avoids
an implicit scale in the default output while still allowing the transform
helper to support any side length.

Map axial cell `(q,r)` to:

```text
x = 3 S q / 2
y = sqrt(3) S (r + q / 2)
```

Provide helpers for:

* a cell center from `(q,r)`;
* the six local hex vertices;
* the world endpoints of a cell edge;
* affine matrix composition and point transformation; and
* union/transformation of axis-aligned bounds.

### Edge path transform

Build one affine matrix per rendered edge. Compose native operations in this
order:

1. For blue, reflect over the native x axis: `(x,y) -> (x,-y)`.
2. For a reversed sign, rotate 180 degrees about the midpoint of `p0` and `p1`:
   `(x,y) -> (p0.x + p1.x - x, p0.y + p1.y - y)`.
3. Map the resulting native baseline onto the selected world edge, including
   scale, rotation, and translation.

Treat the positive sign as mapping the unrotated native direction `p0 -> p1`
to the clockwise edge direction `A -> B`, and the negative sign as the
180-degree-reversed version. Use an SVG `matrix(a b c d e f)` in final output so
transform-list ordering cannot change the result.

Transform the four corners of the conservative native path bounds through every
emitted edge matrix and union them. This determines the root SVG view box and
prevents clipping, including after blue reflection and sign reversal.

### Geometry tests

Add focused numeric tests covering:

1. The six neighbor center deltas and their relationship to the six edge
   midpoints.
2. Every edge baseline mapping for positive and negative signs.
3. Blue reflection occurring before the edge mapping.
4. Reversal mapping native `p0` to the physical edge end and `p1` to its start.
5. Transformed path bounds containing all transformed source-bound corners.
6. Floating-point comparisons using a small tolerance rather than exact string
   equality.

### Acceptance criteria

* Model direction `d` and rendered side `d` refer to the same neighbor for all
  six directions.
* Positive, reversed, red, and blue transforms have verified endpoint and
  orientation behavior.
* Geometry helpers have no dependency on XML, the DOM, Node filesystem APIs, or
  the solver.

## Phase 3: Build the SVG serializer

Create `src/svg/render-board.ts` and export:

```ts
export function renderBoardSvg(board: Board): string;
```

Do not expose styling options in the first version. Use restrained internal
defaults: no fill or background, recognizable red and blue stroke colors, a
moderate stroke width, and round line caps/joins. Add options later only when a
consumer needs them.

### Rendering algorithm

1. Require positive integer dimensions and a cell count matching
   `width * height`; these are necessary to define layout.
2. Iterate cells in row-major index order.
3. Skip `null`, `undefined`, or malformed placements. This allows structurally
   laid-out but invalid boards to render their usable cells.
4. Resolve every usable placement through
   `orientedTile(placement.tileType, placement.rotation)`.
5. Iterate all six directions and use `neighborIndex` to inspect ownership.
6. Render exterior edges and edges adjacent to an empty/malformed cell from the
   occupied cell.
7. For two occupied adjacent cells, render only from the lower cell index. This
   deterministically emits one shared path even when the board has an edge
   mismatch. The owning cell's color and direction win for an invalid pair.
8. Accumulate transformed path bounds while emitting edges.

The SVG should contain one copy of `fundamentalPath` in `<defs>` and one `<use>`
per emitted edge. Set the edge color on each `<use>` and apply the calculated
matrix there. Use a stable internal path id; because the definition is identical
for every renderer instance, repeated standalone SVGs remain compatible when
embedded together.

Include useful deterministic metadata on each `<use>`:

```text
data-cell-index
data-edge
data-color
data-sign
```

This makes output testable and inspectable without duplicating path data.

Use a root `viewBox` derived from emitted path bounds plus half the stroke width.
Do not emit fixed pixel `width` or `height`. If a board has valid dimensions but
no renderable placements, fall back to the full board's hex-coordinate bounds
so the result is still a valid, deterministic SVG.

### Serializer tests

Add `test/svg-renderer.test.ts` with these cases:

* a `1x1` tile emits six edges and one path definition;
* all 48 oriented states emit metadata matching `orientedTile`;
* a valid two-cell adjacency emits 11 paths, not 12;
* a mismatched two-cell adjacency still emits 11 paths and uses the lower-index
  owner for the shared edge;
* an occupied cell beside `null` emits its complete six-edge artwork;
* an all-null board emits no `<use>` elements and retains board-sized bounds;
* malformed placements are skipped without losing other cells;
* invalid dimensions or cell counts throw a clear error;
* the view box contains every transformed path bound; and
* one small canonical SVG snapshot locks down deterministic serialization.

Avoid bringing in an XML parser solely for tests. Assert the deterministic
structure and metadata directly, while relying on geometry tests for numerical
correctness.

### Acceptance criteria

* `renderBoardSvg` is deterministic and returns a standalone SVG string.
* Empty cells produce no artwork.
* Every occupied adjacency is stroked once.
* Rule-invalid boards can still be rendered.
* Output is not clipped at the root view box.

## Phase 4: Expose the library API

Export the renderer from `src/index.ts`. Export `RenderSvgOptions` only if an
option type is actually introduced; do not publish internal matrix, bounds, or
serializer helpers without a concrete consumer.

Add a short README library example:

```ts
import { renderBoardSvg } from "tesselations";

const svg = renderBoardSvg(board);
```

Document these first-version behaviors:

* null and malformed placements render as blank cells;
* edge mismatches do not prevent rendering;
* shared occupied edges use lower-index ownership; and
* the returned SVG is responsive through its `viewBox`.

### Acceptance criteria

* Consumers can import `renderBoardSvg` from the package root.
* Declaration generation succeeds under the existing strict TypeScript config.
* Public documentation agrees with tested behavior.

## Phase 5: Add `--svg` CLI output

Extend the existing flag parser usage without changing JSON stdout behavior.
`--svg` must require a following file path; a bare boolean flag is an error.

### Generate command

Support:

```text
tesselations generate --width 12 --height 8 --seed example --svg board.svg
```

After a board is solved, call `renderBoardSvg` and write the string with
`node:fs/promises.writeFile`. Continue printing the existing JSON result to
stdout. If generation does not return a board, do not create an SVG file.

### Validate command

Support:

```text
tesselations validate board.json --svg board.svg
```

Write an SVG when the board dimensions and cell array define usable layout,
even when validation reports empty cells, malformed placements, or edge
mismatches. Preserve the current validation JSON and exit status. If the board
cannot be laid out because its dimensions/cell count are malformed, report the
rendering error and do not write a misleading file.

Do not add `--svg` to `enumerate` in this task. Enumeration can emit many boards
and needs a separate naming/directory contract rather than overloading a single
file flag.

Do not create missing parent directories automatically. Let filesystem errors
surface through the CLI's existing error handler.

### CLI tests

Add subprocess or direct-`main` tests that verify:

* `generate --svg <temp-file>` writes an SVG and preserves JSON stdout;
* `validate --svg <temp-file>` writes rule-invalid but layout-valid boards;
* an unsolved generation does not write a file;
* bare `--svg` produces a clear argument error;
* filesystem write failures produce a nonzero command result through the
  existing top-level error path; and
* usage text documents both supported forms.

Use temporary paths under the test runner's temporary directory and clean them
up after each test.

### Acceptance criteria

* Both single-board commands can write SVG files.
* Existing machine-readable JSON output remains backward compatible.
* Enumeration behavior is unchanged.
* CLI failures do not leave partially written content presented as success.

## Phase 6: End-to-end and visual verification

Run the full existing suite and build:

```text
npm test
npm run build
```

Generate representative fixtures through the CLI:

* one tile;
* a two-cell matching pair;
* a partial board;
* a rule-invalid board; and
* a generated multi-row board.

Open at least the one-tile and multi-row SVGs in a browser and verify:

* red and blue paths differ by the required native vertical reflection;
* reversed arrows visibly rotate 180 degrees;
* shared edges are not visibly double-stroked;
* the axial parallelogram is oriented consistently with model neighbors;
* no artwork is clipped by the view box; and
* null cells remain blank without collapsing board layout.

If visual verification exposes a transform convention error, fix the pure
geometry and its tests first, then regenerate the SVG serializer fixtures.

### Final acceptance criteria

* All existing and new tests pass.
* Strict TypeScript compilation and declaration generation pass.
* CLI-created SVGs open as valid standalone documents.
* The implementation follows every answered decision in `research.md`.
* No runtime dependency is added.

## Expected file changes

```text
src/svg/path.ts
src/svg/geometry.ts
src/svg/render-board.ts
src/index.ts
src/cli/tesselations.ts
test/svg-renderer.test.ts
test/cli.test.ts                 new or existing CLI coverage location
README.md
```

## Delivery order

Implement the phases in order. Geometry and transform tests are the correctness
foundation; do not start CLI wiring until the standalone renderer passes its
unit tests. Keep each phase buildable so failures can be localized to path data,
geometry, serialization, or integration rather than debugged through generated
files alone.
