# SVG tile fill research

## Summary

The filled tile should be one closed SVG `<path>` whose boundary is made from
the same six transformed `fundamentalPath` curves used for the outlines. It
should not use the regular hexagon baselines: the arrow-shaped edge artwork is
the actual tile boundary.

Every placement already contains a canonical `tileType` from `0` through `7`,
independent of its `rotation`, so its color is simply
`colors[placement.tileType]`. Rotation still affects the boundary geometry via
`orientedTile(...).edges`, exactly as it does for the existing outlines.

The main implementation work is representing and transforming the source path
commands. SVG cannot combine six differently transformed `<use>` elements into
one fill contour. The renderer must build a single world-coordinate `d` value
by transforming the path's points for each edge and joining those command
sequences in boundary order.

## Why six filled uses do not work

`fundamentalPath` is open. SVG fills an open subpath as though a straight line
connected its last point back to its first point. Applying `fill` to six `<use>`
elements would therefore produce six independently closed arrow slivers, not
one tile interior.

Likewise, wrapping six uses in a `<g fill="...">` does not merge their geometry
into one path. Grouping only supplies inherited paint properties. A single
closed `<path>` is required for the intended fill.

## Existing geometry and traversal

For direction `d`, `edgeEndpoints(center, d)` returns vertex `d` followed by
vertex `d + 1`. Directions `0..5` therefore traverse the tile boundary in a
continuous cycle.

`edgePathTransform(start, end, color, sign)` transforms the artwork correctly,
but the transformed source path is not always parameterized from `start` to
`end`:

* sign `1`: transformed `p0 -> start` and `p1 -> end`;
* sign `-1`: transformed `p0 -> end` and `p1 -> start`.

This is explicitly covered by `test/svg-geometry.test.ts`. To concatenate the
six sides in direction order, a positive side uses the source commands forward,
while a negative side must use the source commands in reverse. Reversing a path
means more than reversing its point array:

* a line from `A` to `B` becomes a line from `B` to `A`;
* a cubic `A, C1, C2, B` becomes `B, C2, C1, A`.

After ordering each transformed segment from its world `start` to `end`, append
the six command sequences without new move commands and finish with `Z`. The
last edge already ends at the first edge's starting vertex, but `Z` makes the
closed-fill intent explicit.

## Representing the source path

`src/svg/path.ts` currently exposes only a path-data string plus its endpoints
and bounds. Transforming arbitrary SVG path strings correctly would require a
parser, especially because the current data mixes absolute `M`/`C` commands
with relative `l` commands. There is no SVG path parser dependency in the
project, and adding one for one static path is unnecessary.

The robust approach is to represent the fundamental path as typed absolute
commands, for example:

```ts
type PathCommand =
  | { readonly kind: "line"; readonly end: Point }
  | { readonly kind: "cubic"; readonly control1: Point;
      readonly control2: Point; readonly end: Point };

interface OpenPath {
  readonly start: Point;
  readonly commands: readonly PathCommand[];
}
```

The existing source consists of one cubic, five lines, and one cubic. Store
those as absolute points. Then:

1. serialize the structure to retain `fundamentalPath` for the outline `<defs>`;
2. transform every point with `transformPoint(matrix, point)` for a filled side;
3. reverse the structured commands when the sign is negative; and
4. serialize the six transformed sides as one absolute path.

Keeping one structured source of truth prevents the outline and fill contours
from drifting apart. The exact formatting of `fundamentalPath` may change if it
is generated from the structure, but its geometry must remain identical.
Alternatively, the existing string can remain as the outline serialization
while the adjacent structured data drives fills, at the cost of duplicating the
source geometry.

## Palette details

`src/svg/colors.ts` exports ten six-digit values without a leading `#`. The
first eight, indexed by tile type, are:

| Tile type | SVG fill |
|---:|---|
| 0 | `#4e79a7` |
| 1 | `#f28e2c` |
| 2 | `#e15759` |
| 3 | `#76b7b2` |
| 4 | `#59a14f` |
| 5 | `#edc949` |
| 6 | `#af7aa1` |
| 7 | `#ff9da7` |

The renderer must add `#`. The final two palette entries are unused. Because
`colors` is typed as mutable `string[]` and the project enables
`noUncheckedIndexedAccess`, lookup produces `string | undefined`; either check
the result locally or change the palette to a readonly fixed tuple. A local
check is the smaller task scope.

## SVG structure and paint order

Collect filled paths separately from outline uses and serialize every fill
before every outline:

```xml
<svg ... fill="none" ...>
  <defs>...</defs>
  <path data-cell-index="0" data-tile-type="4" data-rotation="2"
    d="M ... C ... L ... Z" fill="#59a14f"/>
  ...all remaining tile fills...
  <use .../>
  ...all edge outlines...
</svg>
```

This global order matters. Interleaving one tile fill with its outlines would
allow a later neighbor's fill to cover an earlier shared-edge outline. The root
`fill="none"` can remain because each tile path has an explicit fill and the
open outline source should remain unfilled.

Adjacent valid placements have identical geometry along their shared boundary;
the current geometry test verifies matching labels produce the same transform.
Their independently filled closed paths should therefore meet at that curve,
and the existing single shared outline is painted above both.

Invalid boards require extra care. A mismatched shared edge can give the two
tiles different contours, producing an overlap or gap; that truthfully reflects
their incompatible shapes. Bounds must include all six fill sides for every
placement, even when the corresponding outline is skipped by shared-edge
deduplication. The current renderer skips a lower-owned shared edge before it
computes the neighbor's matrix and bounds, so fill construction/bounds should
happen before the outline ownership check or in a separate pass.

Empty and malformed cells should continue to emit no geometry while retaining
their existing board layout extent.

## Proposed file changes

* `src/svg/path.ts`: add a structured representation of the source commands and
  forward/reverse transformation or serialization support.
* `src/svg/render-board.ts`: build one closed contour per placement, assign the
  palette fill, emit all fills before outlines, and include every contour in
  bounds.
* `test/svg-geometry.test.ts`: verify forward and reversed command traversal,
  cubic control reversal, endpoint continuity, and unchanged source geometry.
* `test/svg-renderer.test.ts`: verify fills, colors, order, metadata, empty
  cells, bounds, and deterministic serialization.

No CLI or public API change is necessary because CLI output already flows
through `renderBoardSvg()`.

## Testing strategy

1. Assert each filled path contains six transformed sides and is closed.
2. Numerically verify every side ends where the next begins for all 48 oriented
   tile states.
3. For negative signs, verify reversed cubic controls and the world traversal
   `start -> end`.
4. Verify the filled boundary's sampled/control points match the separately
   transformed outline geometry.
5. Verify tile types `0..7` use palette entries `0..7`, and all six rotations of
   a type use the same fill.
6. Verify every fill precedes every outline `<use>`.
7. Verify null and malformed placements emit neither a fill nor outlines.
8. Verify mismatched neighbors contribute both fill contours to view-box bounds
   even though only one shared outline is emitted.
9. Update the canonical one-tile hash, which will necessarily change.
10. Visually inspect a board containing all eight types and several rotations,
    checking joins, overlaps, seams, and edge-stroke contrast.

## Open questions

1. **Which fill rule should be explicit?** The default `nonzero` rule should
   work for a simple joined contour. If any of the 48 boundary combinations
   self-intersect, `evenodd` may produce a different interior. Visual and
   geometric checks across all states should settle this before specifying a
   non-default rule.
    - nonzero
2. **Should fills be fully opaque?** Direct full-opacity palette colors are the
   simplest interpretation. Some red/blue outlines may have limited contrast
   against particular fills; adjust opacity or outline styling only after
   visual inspection.
    - opaque
3. **How should mismatched neighboring shapes display?** Rendering both true
   contours naturally exposes overlaps and gaps on invalid boards. If invalid
   boards are primarily diagnostic output, that is preferable to clipping each
   tile back to its regular hex cell.
    - just render it naturally
4. **Should path metadata include rotation?** Rotation is irrelevant to color
   but useful for inspection and fully identifies the placement.
    - sure
5. **Should the structured path replace the existing literal serialization?**
   Generating both outline and fill paths from one structure is safer, but may
   create a larger snapshot diff due solely to formatting. Retaining the
   literal minimizes serialization churn but duplicates geometry data.
    - you can choose

## Implementation outline

1. Convert the static source artwork into absolute typed path commands.
2. Add helpers to reverse commands, transform their points, and serialize them.
3. For each placement, traverse directions `0..5`, obtain the existing edge
   matrix, orient the source commands `start -> end`, and append them to one
   closed contour.
4. Select `#${colors[placement.tileType]}` and collect the filled path.
5. Continue collecting deduplicated outline uses separately, then serialize all
   fills before all outlines.
6. Expand bounds from every transformed fill side and run the focused and full
   test suites plus visual verification.
