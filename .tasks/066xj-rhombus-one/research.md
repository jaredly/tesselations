# One-tile rhombus system research

## Summary

This corrected system does work with one tile on the standard translation
tiling of any rhombus. With `A B C D` consecutive clockwise vertices, its
physical edge labels are:

```text
red:  A -> B, D -> C
blue: B -> C, A -> D
```

In the model's clockwise stored order `[AB, BC, CD, DA]`, that is:

```text
AB    BC    CD    DA
R+    B+    R-    B-
```

Each edge has the same color and the opposite stored sign from the opposite
edge. Therefore translated copies match on every shared boundary. No alternate
tile type, checkerboard, or search is required.

Supporting this as a product feature is mostly a new catalog and geometry
problem. The four-neighbor board topology can be reused from squares, but a
rhombus needs its own shape discriminator and a serialized angle. It should not
be implemented by only skewing square SVG output: square and rhombus have
different edge catalogs and different valid physical rotations.

## Why the construction works

Use equal-length lattice vectors `u` and `v` and define:

```text
A = 0
B = u
D = v
C = u + v
```

Translating a tile by `-v` puts its `DC` edge against the first tile's `AB`
edge. Both are red and both physical arrows point in the `u` direction.
Translating by `u` puts its `AD` edge against the first tile's `BC` edge. Both
are blue and both arrows point in the `v` direction. The other two adjacencies
are the reciprocal cases.

This agrees with the existing matching predicate, which requires equal colors
and opposite **stored** signs. Adjacent polygons traverse a shared boundary in
opposite perimeter directions, so opposite stored signs produce the same
physical arrow direction.

The proof does not depend on the angle between `u` and `v`; it only requires a
nondegenerate rhombus and a translation grid. In fact, the matching argument
works for any parallelogram. Equal side lengths are a product/design constraint
rather than a combinatorial necessity.

## Rotation behavior

A non-square rhombus has only 0-degree and 180-degree rotational symmetries. A
board filled uniformly with the base orientation is valid. A board filled
uniformly with tiles rotated 180 degrees is also valid, but the two orientations
cannot be adjacent:

* equal orientations join opposite source edges, whose signs are opposite;
* orientations differing by 180 degrees join the same source edge, whose sign
  is equal and therefore fails the arrow rule.

Consequently, a connected board has only two orientation assignments, and they
are global rotations of one another. The recommended catalog is one tile type
with one canonical rotation. This gives one oriented state and one generated
board for fixed dimensions, modulo presentation. It accurately captures the
one-prototile construction without asking the CSP solver to rediscover a global
all-equal constraint.

If users need placement-level 180-degree orientation data, the catalog can
instead expose two states. That requires a rotation definition capable of
mapping rhombus rotation `1` to an edge offset of two; the current generic
catalog builder assumes rotation `1` advances one edge. It would also make
enumeration return two globally equivalent boards and would require tests that
reject every mixed-orientation adjacency.

Quarter turns must not be states for a general rhombus. They are valid only at
the special 90-degree angle, and enabling them there would make the catalog
change based on a rendering parameter. The existing `square` system should
remain the explicit choice for quarter-turn behavior.

## Recommended data contract

Add a third shape rather than overloading square:

```ts
type TileShape = "hex" | "square" | "rhombus";

interface Board {
  readonly shape?: TileShape;
  readonly rhombusAngleDegrees?: number;
  // existing width, height, and cells
}
```

The exact angle field name is open, but the value should be part of the board
document, not only an SVG option. Otherwise the same serialized board would
render as different physical tiles in different processes. Newly emitted
rhombus documents should contain an explicit normalized angle. Hex and square
documents should reject or omit the rhombus-only field.

A practical default is 60 degrees. Validation should require a finite angle
strictly between 0 and 180 degrees. A narrower supported range may be sensible
for custom paths because very acute rhombi can self-intersect even though the
base polygon is mathematically valid. Partial boards should match both the
requested shape and resolved angle.

The board remains a row-major `width * height` parallelogram. Its four logical
directions and neighbor deltas are identical to square:

```text
0 = AB: (0, -1)
1 = BC: (1,  0)
2 = CD: (0,  1)
3 = DA: (-1, 0)
```

The existing square-grid implementation can be reused internally. A small
generic four-edge grid module would be conceptually cleaner, but renaming the
public square helpers is unnecessary churn.

## Production work

### Model and catalog

* Extend `TileShape`, strict shape resolution, CLI errors, board parsing, and
  public exports with `rhombus`.
* Add validated/defaulted rhombus geometry data to generation options, boards,
  board documents, and partial-board compatibility checks.
* Define an immutable `RHOMBUS_SYSTEM` using the existing four directions and
  the base edge array `[R+, B+, R-, B-]`.
* Use tile type `0`, canonical rotation `0`, and one oriented state unless the
  product explicitly chooses to preserve the redundant global 180-degree
  orientation.
* Keep the rhombus system separate from `SQUARE_SYSTEM`; they share topology,
  not catalogs or rotation groups.

The current CSP, compatibility tables, validator, enumeration, count bounds,
and placement guards already derive most behavior from `TileSystem`. With one
state, propagation should reduce every cell to that state immediately.

### Geometry and SVG rendering

For side length `S` and interior angle `theta`, use:

```text
u = (S, 0)
v = (S cos(theta), S sin(theta))

A = -(u + v) / 2
B =  (u - v) / 2
C =  (u + v) / 2
D = (-u + v) / 2

center(q, r) = q*u + r*v
```

These vertices preserve clockwise `[AB, BC, CD, DA]` traversal in SVG's
downward-positive Y coordinates. Add rhombus vertices, centers, edge endpoints,
and bounds tests for acute, right, and obtuse angles.

`RenderLayout` currently resolves from shape alone and its methods only accept
side length. It needs either a resolved geometry object or angle-aware methods.
Resolve and validate geometry once per render rather than reading optional
board fields throughout the edge loop.

The existing path transform remains usable: it already maps one normalized
path to arbitrary endpoints, reflects blue paths, and reverses negative signs.
Test that opposite transformed boundaries coincide and that custom paths expand
the view box correctly at both acute and obtuse corners.

### CLI and serialization

* Accept `--shape rhombus` for `generate` and `enumerate`.
* Add an angle option such as `--rhombus-angle <degrees>` and the equivalent
  config property, with explicit CLI values taking precedence.
* Emit the resolved angle in generation settings and board JSON.
* Make `validate` read the angle from the document and reject missing or invalid
  rhombus geometry according to the chosen defaulting policy.
* Update help, README examples, valid placement ranges, and solver state counts.
* Exercise rhombus generation, enumeration, validation, config precedence,
  partial input, SVG output, and custom path output in CLI integration tests.

With the recommended one-state catalog, `enumerate` has exactly one solution
for every nonempty board and `generate` is deterministic regardless of seed.
This is expected behavior and should be stated rather than disguised as tile
variety.

### Variety metrics

The normalized entropy code already handles a one-entry bucket by returning
zero when `log2(1)` is zero. Still add explicit rhombus coverage. Tile entropy
and rotation entropy will always be zero, equal-type adjacency and maximum runs
will always be maximal, and candidate scoring cannot distinguish boards.

Consider bypassing candidate-pool work for a one-state system or documenting
that all candidates tie and the first is selected. Target frequencies, weights,
and count bounds should accept only tile type `0`; options asking for diversity
cannot create it.

### Draw Studio

* Add `Rhombus` to the shape segmented control and show one tile preview.
* Add an angle control, preferably a slider paired with a numeric degree input,
  with stable bounds and accessible labels.
* Define rhombus preview vertices dynamically and recompute preview bounds when
  the angle or edited path changes.
* Keep the normalized path and edit history when switching shapes or changing
  angle.
* Update the editor guide to the selected rhombus while preserving `A -> B` as
  the editing baseline.
* Label the gallery as a single prototile rather than implying multiple tile
  types.

Test angle changes, repeated shape switches, path import/export, custom path
clipping, and acute/obtuse previews on desktop and mobile. Browser verification
should specifically check that long control handles and bowed paths do not
overlap adjacent UI or escape the SVG view box.

## Suggested implementation order

1. Settle the angle and rotation contracts below.
2. Add shape/geometry parsing and the one-state catalog with model tests.
3. Add angle-aware SVG geometry and renderer tests.
4. Wire CLI/config/serialization and integration tests.
5. Add the Studio shape, angle control, preview, and browser verification.
6. Update metrics documentation and run the complete hex, square, rhombus, and
   Draw Studio suites to ensure the existing systems remain unchanged.

## Open questions

1. Should the catalog expose only canonical rotation `0`, as recommended, or
   retain both globally uniform 0-degree and 180-degree board orientations?
2. What should the serialized angle field and CLI flag be called?
3. What default angle should generation and the Studio use? This note suggests
   60 degrees.
4. Should angle be accepted across the full open interval `(0, 180)`, or should
   the UI/API enforce a safer range for highly curved custom paths?
5. Is the intended scope strictly rhombi, or should the geometry model admit
   arbitrary parallelograms with separate adjacent side lengths?
6. At 90 degrees, should `shape: "rhombus"` remain the one-tile opposite-color
   system while `shape: "square"` retains its current four-type system? Keeping
   them distinct is the recommended behavior.
7. Should rhombus generation expose the existing variety/candidate options even
   though every candidate is identical, or fail clearly when such options have
   no effect?
8. Does the blue edge continue to use the renderer's reflected fundamental
   path, as in the current hex and square systems?
