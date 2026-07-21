# Rectangular board research

## Summary

The slant is a property of the hex board topology, not an SVG framing bug.
Hex boards currently store a row-major `width * height` array and interpret
`(index % width, floor(index / width))` directly as axial `(q, r)` coordinates.
The renderer then applies the standard flat-top axial transform, so every
successive column is shifted down by half a hexagon and a multi-column board is
necessarily a parallelogram.

The recommended fix is to interpret the same row-major array as an
**odd-column offset grid**. Columns alternate between an unshifted and a
half-cell-down position, producing the conventional rectangular hex-board
footprint. Convert stored `(column, row)` coordinates to axial coordinates at
the model boundary:

```text
q = column
r = row - floor(column / 2)
```

The existing axial rendering formula can then remain unchanged:

```text
x = 3 S q / 2
y = sqrt(3) S (r + q / 2)
```

After substitution, even columns have `y = sqrt(3) S row` and odd columns have
`y = sqrt(3) S (row + 1/2)`. This keeps every tile edge-to-edge with all six
neighbors while preventing the cumulative vertical drift that creates the
current parallelogram.

This change should apply to `shape: "hex"` only. Square boards are already
rectangular. A non-right rhombus translation grid is inherently a
parallelogram, so making rhombus boards rectangular would be a different board
region/data-model feature rather than the same fix.

## What "rectangular" can mean for hexagons

A finite patch made only from complete regular hexagons cannot have four
perfectly straight rectangular sides. In the proposed flat-top layout, columns
occupy fixed horizontal bands while their top and bottom positions alternate by
half a cell. Its bounding box and overall visual mass are rectangular, but its
actual perimeter remains stepped or zigzagged along the tile edges.

If the requirement is a literal straight rectangular perimeter, the product
would need clipping, partial boundary tiles, or a non-rectangular set of cells
inside a rectangular frame. None of those match the current `width * height`
board model. The offset grid is therefore the least disruptive interpretation
of the request and the standard visual convention for a rectangular hex board.

## Current implementation

### Grid model

`src/model/hex-grid.ts` defines six axial deltas:

```text
0: (+1,  0)    3: (-1,  0)
1: ( 0, +1)    4: ( 0, -1)
2: (-1, +1)    5: (+1, -1)
```

`coordinates(width, index)` currently returns the row-major column and row as
if they were axial coordinates. `neighborIndex` adds an axial delta and checks
the resulting `q` and `r` against `width` and `height`. Those rectangular bounds
in axial space define the current parallelogram.

`HEX_SYSTEM` delegates all solver, validator, and metric adjacency to that
single `neighborIndex` function. This is useful: once the hex-grid mapping is
correct, constraint propagation, validation, shared-edge ownership, and
variety metrics all consume the new topology automatically.

### Rendering

`src/svg/geometry.ts` correctly maps axial centers to flat-top hex geometry.
`src/svg/render-board.ts` calls `coordinates(width, index)` for both board
bounds and occupied tile rendering. It also asks the selected `TileSystem` for
adjacent cells when suppressing duplicate shared outlines.

Changing only `cellCenter` or post-processing the SVG would be incorrect. It
would place different pairs of cells next to one another visually while the
solver and validator continued constraining the old axial pairs. The model and
renderer must share the same offset-to-axial conversion.

### Other consumers

The topology is also used by:

* `src/solver/csp-solver.ts` for propagation;
* `src/validate/validate-board.ts` for mismatch detection;
* `src/variety/metrics.ts` for neighbor pairs, axis runs, and neighborhood
  signatures;
* `draw/board-preview.js` indirectly through generation and SVG rendering; and
* public exports from `src/index.ts`, which expose the hex-grid helpers.

No solver algorithm needs to change, but deterministic output for a given seed
may change because the constraint graph changes.

## Recommended model change

Keep axial direction and edge numbering intact. Only change how a row-major
cell maps into that coordinate system.

One compact implementation is to retain `coordinates` as an axial-coordinate
API but make it perform the offset conversion:

```ts
export function coordinates(width: number, index: number): readonly [number, number] {
  const column = index % width;
  const row = Math.floor(index / width);
  return [column, row - Math.floor(column / 2)];
}

export function cellIndex(width: number, q: number, r: number): number {
  const row = r + Math.floor(q / 2);
  return row * width + q;
}
```

`neighborIndex` should add the existing axial delta, convert the result back to
stored `(column, row)`, and apply bounds to those stored coordinates. Bounds
must not be checked directly against axial `r`, because valid axial ranges now
depend on column parity.

Equivalently, neighbor lookup can use explicit parity-dependent offset deltas.
For the proposed odd-column-down convention they are:

```text
direction   even column       odd column
0           (+1,  0)          (+1, +1)
1           ( 0, +1)          ( 0, +1)
2           (-1,  0)          (-1, +1)
3           (-1, -1)          (-1,  0)
4           ( 0, -1)          ( 0, -1)
5           (+1, -1)          (+1,  0)
```

Using axial conversion is preferable because it preserves the existing
direction definitions and keeps the renderer on one tested coordinate system.
The inverse conversion should be named or documented clearly; under the new
region, `cellIndex` is no longer the simple inverse `r * width + q`.

The alternative even-column/odd-column-up convention is geometrically
equivalent up to reflection/translation. Odd-column-down is recommended because
cell `0` stays at the current origin and the next column moves toward edge `0`,
matching the existing direction order.

## Compatibility implications

This is a semantic change to hex board documents even though their JSON shape
does not change. An old `width`, `height`, and `cells` array describes different
adjacencies after the change. Consequences include:

* an old complete board may fail validation under the new topology;
* an old partial board constrains different physical positions;
* rendering old cells with the new layout can expose edge mismatches;
* regenerating a seed can produce a different board; and
* variety scores can change because boundary neighbors and axis runs change.

The repository is currently private version `0.1.0`, and schema version `1`
does not encode a hex layout. If existing board files do not need preservation,
the simplest path is an intentional breaking reinterpretation of all hex
boards, with README and tests updated together.

If persistence compatibility matters, the format needs an explicit layout
contract. For example, a new schema version or a hex-only field could
distinguish `axial-parallelogram` from `odd-column-offset`. That larger approach
would also require adjacency/layout information to flow through `Board`,
generation options, partial-board checks, validation, metrics, and rendering;
the current `TileSystem.neighborIndex(width, height, index, direction)` API has
no board-layout parameter. Treating missing layout as legacy axial while making
new generation offset is possible, but it is substantially more work than the
requested visual correction.

## Expected code and documentation changes

### Model

* Change the hex row-major/axial conversion and inverse in
  `src/model/hex-grid.ts`.
* Keep `DIRECTIONS`, `FORWARD_DIRECTIONS`, `opposite`, tile edge numbering, and
  the hex catalog unchanged.
* Decide whether the existing public helper names remain compatibility APIs or
  whether clearer `offsetCoordinates` / `axialCoordinates` helpers should be
  added. Renaming existing exports would itself be a public API break.

### Rendering

No new SVG algorithm is required if `coordinates` continues returning the
resolved axial coordinates. Both `boardBounds` and tile rendering already use
it, while duplicate-outline ownership already uses `HEX_SYSTEM.neighborIndex`.

Add a multi-row, multi-column renderer assertion because existing `1x1` and
`2x1` coverage cannot distinguish an axial parallelogram from an offset grid.
The test should verify expected centers or transformed shared endpoints, not
only that the `viewBox` is finite. A visual preview or screenshot of the Draw
Studio's generated `10x10` hex board is also worthwhile final verification.

### Tests

Add or update coverage for:

* exact axial coordinates for even and odd stored columns;
* coordinate/index round trips across several widths and both parities;
* reciprocal neighbors in all six directions for even- and odd-column cells;
* top, bottom, left, and right boundary behavior for both column parities;
* the total number of undirected adjacencies on small boards;
* a generated rectangular hex board validating as complete;
* a fixed valid fixture whose assignments are based on resolved axial parity;
* renderer centers/bounds for at least `3x3`, plus shared-edge suppression; and
* variety metrics whose expected values depend on diagonal boundary neighbors.

The existing periodic motif test currently assigns cells by stored column/row
parity. Its mathematical motif was defined by axial `(q, r)` parity, so the
fixture must use the converted coordinates after this change.

### Documentation

Update the README statement that hex boards are axial `width * height`
parallelograms. Describe them instead as row-major rectangular offset grids and
state which column parity is shifted. Any promise that generation is identical
for a fixed seed should be understood within one topology/version; this change
cannot preserve previous seeded output unless the legacy layout is retained.

## Suggested implementation order

1. Resolve the footprint and compatibility questions below.
2. Add focused coordinate and neighbor tests for the chosen offset convention.
3. Change `hex-grid.ts` conversion/bounds logic and update the periodic fixture.
4. Add renderer tests that prove a multi-column board uses the new footprint.
5. Run build, Node tests, Draw tests, and visually inspect a `10x10` hex board.
6. Update README/API wording and, if required, serialization versioning.

## Open questions

1. Does "rectangular" mean the standard staggered hex footprint recommended
   here, or a literal straight-edged rectangle that would require clipping or
   partial boundary tiles?
    - yes, staggered works
2. Is this change intended only for hex boards? Square boards are already
   rectangular, while arbitrary-angle rhombus boards cannot form a rectangular
   translation patch.
    - rhombus boards should also be staggered to be more rectangular
3. Should odd columns shift down, as recommended, or up? The two choices are
   equivalent geometrically but change cell indices, seeded results, and the
   visual location of the first row.
    - down is fine
4. May existing schema-version-1 hex boards be reinterpreted under the new
   topology, or must old axial-parallelogram documents continue to validate and
   render as before?
    - no neeed for backwards compat
5. Is deterministic generation required to reproduce boards created by older
   releases for the same seed, or only to remain deterministic after the new
   topology is adopted?
    - no neeed for backwards compat
6. Should the public `coordinates` and `cellIndex` helpers keep their names with
   updated offset-region semantics, or should new explicit conversion helpers
   be introduced and the older axial-region APIs retained/deprecated?
    - no neeed for backwards compat, keep the same names
