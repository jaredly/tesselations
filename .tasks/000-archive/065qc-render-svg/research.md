# SVG board renderer research

## Summary

The renderer can be implemented as a dependency-free TypeScript module that
returns an SVG string. That fits the current package: the model is platform
neutral, the CLI already writes strings, and there is no DOM or rendering
dependency. The likely public entry point is:

```ts
renderBoardSvg(board: Board, options?: RenderSvgOptions): string
```

The important work is not SVG serialization itself. It is defining one
screen-space geometry convention that agrees with `Direction`, `Rotation`, and
the order of `OrientedTile.edges`. That convention should live in tested helper
functions instead of being embedded in transform strings.

## Relevant existing code

* `Board.cells` is a row-major axial parallelogram. Cell `index` has axial
  coordinates `(q, r) = (index % width, floor(index / width))`.
* Neighbor directions are ordered as `(q+1,r)`, `(q,r+1)`, `(-1,+1)`, and their
  opposites. `OrientedTile.edges[direction]` uses this same order.
* `orientedTile(tileType, rotation)` already resolves the six visible edge
  labels. The renderer should consume those labels rather than reimplementing
  tile bits or rotation.
* Each edge label has a color (`red` or `blue`) and a boundary-relative sign
  (`-1` or `1`). The sign determines which physical endpoint receives the
  beginning of a directional path.
* `src/svg/path.ts` provides `fundamentalPath`, `p0`, and `p1`. Its stated native
  baseline is `(0,0)` to `(50,0)`.
* `src/index.ts` is the package's only public export surface. A renderer intended
  as library API must be exported there.
* There are no runtime dependencies and no existing SVG, DOM, color, or layout
  conventions.

## Geometry convention

Use the path's native side length, `S = 50`, as the default hexagon side length.
A convenient flat-top hexagon centered at the origin has clockwise vertices in
SVG coordinates (`y` increases downward):

```text
v0 = ( S,              0)
v1 = ( S/2,  sqrt(3) S/2)
v2 = (-S/2,  sqrt(3) S/2)
v3 = (-S,              0)
v4 = (-S/2, -sqrt(3) S/2)
v5 = ( S/2, -sqrt(3) S/2)
```

Map world edge `d` from `v[d]` to `v[(d+1) mod 6]`. This is not arbitrary: its
outward normals point toward the six neighbors in the order already used by
`hex-grid.ts`. With this mapping, edges `0,1,2` occupy one consecutive half of
an unrotated tile and edges `3,4,5` occupy the other, matching the tile model.

Place axial cell `(q,r)` at:

```text
x = 3 S q / 2
y = sqrt(3) S (r + q / 2)
```

This produces the requested axial parallelogram. Increasing `q` moves down and
right; increasing `r` moves down. A global translation derived from the rendered
bounds makes the SVG view box start at zero or at a configurable margin.

These formulas should be named helpers (for example `hexVertices` and
`cellCenter`) and tested against all six neighbor directions. A diagram or
snapshot alone is not enough to catch a rotated direction mapping.

## Path transforms

Each occupied cell renders six uses of the same path data. For an edge from
`a = (ax,ay)` to `b = (bx,by)`, construct an affine transform that maps the
native baseline to that edge. Keeping this as a six-number SVG matrix avoids
ambiguity about SVG transform-list evaluation order.

The operations, in local-to-world order, are:

1. Start with `fundamentalPath` in its native coordinates.
2. For a blue edge, reflect the path across its local x axis (`y := -y`). Red
   edges are unchanged. This reflection must happen before the edge transform,
   as required by the task.
3. Apply the sign convention so the start and end of the directional path map
   to the correct boundary endpoints.
4. Scale by `renderedSideLength / 50`, rotate to the edge tangent, and translate
   to the cell's edge.

The renderer can put the path once in `<defs>` and reference it with `<use>`.
Two `<path>` definitions, red and blue, are unnecessary because the blue shape
is a transform of the same source. Stable ids should be constant or scoped so
multiple rendered boards can coexist in one HTML document.

The sign transform needs an explicit decision. Mapping the native baseline to
`a -> b` or `b -> a` with a rotation also reverses which side of the baseline
local positive `y` occupies. If the artwork must stay on the tile-interior side
when its arrow reverses, sign reversal instead needs an x reflection plus a
translation (`x := 50 - x`) while retaining local `y`. This should be resolved
with a one-tile visual fixture before implementation.

## SVG structure and API

A minimal output structure is:

```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="..." role="img">
  <defs><path id="tesselations-edge" d="..."/></defs>
  <g data-cell-index="0" transform="translate(...)">
    <use href="#tesselations-edge" class="edge edge-red" transform="matrix(...)"/>
    ...
  </g>
</svg>
```

`data-cell-index`, `data-tile-type`, `data-rotation`, and `data-edge` attributes
would make visual debugging and browser interaction easier at little cost. They
can be omitted if compact SVG size is more important.

Suggested initial options are deliberately small:

```ts
interface RenderSvgOptions {
  readonly sideLength?: number; // default 50
  readonly margin?: number;
  readonly title?: string;
  readonly red?: string;
  readonly blue?: string;
  readonly background?: string;
}
```

Stroke width, fills, outlines, and empty-cell treatment should only become API
options after the intended visual form is known. Validate every numeric option
as finite and non-negative. Escape text and attribute values if arbitrary title
or color strings are accepted.

Render the SVG with a `viewBox` and omit fixed pixel `width`/`height` by default,
so it scales responsively. Bounds must include the complete path artwork and
stroke, not only hex vertices. If the path is guaranteed to stay inside its
tile, polygon bounds plus margin are sufficient; otherwise path bounds need to
be supplied or computed.

## Partial and invalid boards

The model allows `null` cells. The least surprising default is to preserve their
layout space and render no edge paths for them. This keeps an incomplete board
aligned with the same completed board.

The renderer should reject malformed dimensions, cell counts, and placements
rather than emit partial or misleading artwork. `validateBoard` can provide that
runtime check, but it also checks edge compatibility. It is worth deciding
whether rendering an intentionally invalid board is useful for diagnostics. If
so, validate only structure in the renderer and optionally mark mismatched
edges; do not make rule-validity an unconditional rendering prerequisite.

Zero occupied cells still need defined behavior. A partial board with all nulls
has meaningful dimensions and can produce an empty board-sized SVG. A truly
zero-sized board is invalid under the current model.

## Testing strategy

1. Test `cellCenter` against the six axial neighbor deltas and expected center
   vectors.
2. Test that each edge's transformed native endpoints equal the corresponding
   hex vertices, including both signs and both colors.
3. Render all 48 oriented states and verify their six colors/sign transforms
   agree with `orientedTile`.
4. For every shared edge of a small valid board, verify the two transformed
   paths occupy identical world endpoints and represent the same physical arrow
   direction.
5. Check view-box bounds for `1x1`, wide, tall, and multi-column boards.
6. Check `null` cells and malformed runtime inputs.
7. Add a small canonical SVG snapshot for serialization regressions, while
   keeping geometry correctness in numeric tests so harmless formatting changes
   do not break most of the suite.
8. Build with the existing strict TypeScript configuration and keep tests on the
   built Node output, matching the repository's current test setup.

A browser screenshot is useful as final visual verification, especially for the
blue reflection and arrow reversal, but should supplement rather than replace
the transform tests.

## Proposed file changes

```text
src/svg/path.ts          existing artwork; fix/clarify endpoint if needed
src/svg/geometry.ts      centers, vertices, affine transforms, and bounds
src/svg/render-board.ts  options, SVG serialization, and public renderer
src/index.ts             public exports
test/svg-renderer.test.ts
```

Keeping geometry separate from serialization makes the direction mapping and
bounds testable without parsing XML or requiring a DOM package.

## Open questions

1. **The current path does not end at `p1`.** `fundamentalPath` starts at
   `(0,0)`, but its final command ends at approximately `(12.824,0)`, while
   `p1` is `(50,0)` and the task says the path runs from `(0,0)` to `(50,0)`.
   Is the path incomplete, is `p1` stale, or is it intentional that the artwork
   only uses part of a side?
    - you're totally right, it's actually 12.824, not 50.
2. **What does sign reversal do to the shape?** Should reversing an arrow swap
   endpoints with a 180-degree rotation, or reflect only local x so the body of
   the path remains on the same side of the tile edge?
    - yeah 180º rotation
3. **Which side is the tile interior for the native red path?** The path reaches
   positive local `y` values. The initial edge transform needs to know whether
   positive `y` is intended to point into or out of the tile.
    - just follow the arrows. transform {0,0}->{12.824,0} to A->B
4. **Are the six paths boundaries, filled ribbons, or stroked centerlines?** The
   current path is open and has no styling. Expected `fill`, `stroke`, line join,
   line cap, and stroke width are not specified.
    - just stroke it with a reasonable width
5. **Should shared edges be drawn twice?** Per-tile rendering naturally emits
   two coincident paths at an occupied adjacency. That may be harmless, or it may
   darken antialiased/stroked output. Rendering shared edges once changes tile
   grouping and interaction semantics.
    - let's only stroke a shared edge once
6. **What should empty cells look like?** Options include nothing, a hex outline,
   a placeholder fill, or a diagnostic marker.
    - nothing for now
7. **May invalid boards be rendered?** This matters for editor/validator use.
   A strict renderer could throw; a diagnostic renderer could show mismatches.
    - sure
8. **Is the output only a library string, or should the CLI gain a render
   command and file-output flags?** The current task does not mention CLI use.
    - let's give the cli a file output flag --svg
9. **What visual defaults are desired?** Exact red/blue colors, background,
   tile outline/fill, margin, and accessibility title are unspecified.
    - bare bones. just the paths, colored with a moderate stroke width
10. **Does SVG size matter for the maximum `20x20` board?** `<use>` keeps path
    data small, but metadata and duplicated shared edges can still be traded for
    compactness if SVGs are intended for storage rather than display.
    - it doesn't matter

## Recommended first implementation slice

Resolve questions 1 through 4 with a canonical `1x1` reference image. Then
implement pure geometry and endpoint-transform tests, followed by the string
serializer. Use the existing `orientedTile` result as the only source of edge
labels, render null cells as empty space, preserve the whole board extent in the
view box, and export `renderBoardSvg` from `src/index.ts`. Add CLI support only
after the library output and styling contract are accepted.
