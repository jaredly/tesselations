# General rhombus subsystem research

## Summary

There is a subsystem that works on the ordinary edge-to-edge grid of any
rhombus, but under the current rules it needs **two complementary tile types**,
not one. The proposed tile is exactly square tile type `1`. Pairing it with
type `2`, which reverses every arrow, gives a valid checkerboard construction
using only 0-degree and 180-degree orientations.

A single type-`1` tile works in the square case because a square can also be
rotated 90 degrees while occupying the same cell shape. A non-square rhombus
does not have that rotational symmetry. Restricting a physical rhombus to the
two orientations that fit a fixed rhombic grid leaves type `1` with no legal
neighbor on any side.

This conclusion assumes the intended board is the standard translation tiling
of congruent rhombi, tiles may be rotated in the plane but not reflected, and
matching still means equal color plus arrows pointing in the same physical
direction. Allowing tile flips or allowing a non-lattice tiling with additional
cell orientations would be a different problem.

## Conventions

Let `A B C D` be consecutive clockwise vertices of a rhombus. Colors remain:

```text
AB, BC = red
AD, DC = blue
```

The model stores edges in clockwise perimeter order `[AB, BC, CD, DA]`. A `+`
sign follows that stored direction and a `-` sign points against it. Therefore:

* `AB` forward (`A -> B`) is `AB +`;
* `AD` forward (`A -> D`) is `DA -` in stored order;
* `BC` backward (`C -> B`) is `BC -`; and
* `DC` backward (`C -> D`) is `CD +` in stored order.

The proposed tile is consequently:

```text
             AB    BC    CD    DA
type 1:      R+    R-    B+    B-
```

This is exactly the existing `SQUARE_SYSTEM` tile type `1`, whose two direction
bits are `s0 = +` for the `AB`/`AD` pair and `s1 = -` for the `BC`/`DC` pair.

## Why one tile works for a square

The existing square catalog permits rotations `0, 1, 2, 3`, corresponding to
0, 90, 180, and 270 degrees. Type `1` alone has valid square tilings. For
example, one valid `2 x 2` rotation pattern is:

```text
0  3
1  2
```

Direct enumeration gives four `2 x 2` assignments for type `1` (the rotations
of this pattern). Every horizontal or vertical contact uses a different source
edge of the prototile with the same color and the required reversed stored
sign.

That construction depends essentially on quarter-turn symmetry. It is not a
purely combinatorial four-sided-tile result that can be carried unchanged to a
general rhombus.

## Why the same single tile fails for a non-square rhombus

A non-square rhombus has only two orientation-preserving symmetries that map it
onto a fixed rhombic cell: 0 degrees and 180 degrees. A 90-degree turn changes
the directions of its sides and does not fit the same cell.

For two cells in the standard rhombic translation grid:

* With the same orientation, an edge meets the prototile's opposite edge.
  Those colors are always different here (`AB` versus `CD`, or `BC` versus
  `DA`), so the contact fails by color.
* With orientations differing by 180 degrees, an edge meets the same source
  edge of the other physical tile. Its color agrees, but its stored sign is the
  same. Since adjacent polygons traverse their common boundary in opposite
  directions, matching physical arrows require opposite stored signs. The
  contact therefore fails by arrow direction.

Thus type `1` in rotations 0 and 180 has no compatible neighbor in any
direction. This is stronger than saying a particular periodic pattern was not
found: no board containing an adjacency can be built from that state set.

The same argument applies to any one marked tile in this color layout on a
fixed rhombic grid. A 180-degree neighbor presents the same marked source edge,
so a directed edge cannot match itself under the current same-physical-arrow
rule.

## Two-tile construction for every rhombus

Reverse all four arrows on the proposed tile to obtain existing square type
`2`:

```text
             AB    BC    CD    DA
type 1:      R+    R-    B+    B-
type 2:      R-    R+    B-    B+
```

Tile the usual rhombic grid by cell parity:

```text
even cells: type 1, rotation 0
odd cells:  type 2, rotation 180
```

Every adjacency joins an edge of type `1` to the corresponding source edge of
type `2`. The colors are equal and the signs are opposite, so the arrows agree
physically. A rhombus is centrally symmetric, so the 180-degree placement is
valid for every rhombus angle. The grid is bipartite, making the alternating
assignment globally consistent.

Types `0` and `3` form the other complementary pair and give the same kind of
construction. More generally, for the current four-type square catalog the
complement of type `t` is `3 - t`. With rotations restricted to 0 and 180,
legal neighbors must use the complementary type and the opposite orientation.
The resulting system is valid but highly constrained: after choosing one
cell's type and orientation, the entire connected board is forced.

## Product and implementation implications

This should not be represented as the current `square` shape with a skewed SVG
alone. The solver's `rotation` values currently mean quarter turns, and square
topology assumes orthogonal centers. A real rhombus mode would need to separate:

* combinatorial edge rotation from physical angle;
* grid topology from rendered geometry; and
* the rhombus angle (or the two lattice vectors) from side length.

For the standard rhombic grid, the combinatorial system only needs two physical
orientations, `0` and `180`. Rendering can use vertices such as
`A = 0`, `B = u`, `D = v`, `C = u + v`, with `|u| = |v|`, and cell centers on
integer combinations of `u` and `v`. Generation with only types `[1, 2]` would
then reproduce the forced checkerboard construction above.

Before implementing a new general shape, a smaller experiment could add a
rhombus-angle control to the Draw Studio and render the known two-type pattern.
That would validate custom-path behavior at acute and obtuse corners without
prematurely adding a solver mode whose solutions have almost no variety.

## Open questions

1. Does "any rhombus" mean the standard translation grid of one fixed rhombus,
   as assumed here, or may neighboring rhombi use other orientations and form a
   non-lattice tiling?
    - yeah one fixed rhombus, but the user should be able to specify the angle, is what I mean
2. May physical tiles be flipped over? A flip introduces reflected markings
   and changes the state catalog; it is not covered by the current
   rotation-only model.
    - no reflections
3. Is the goal specifically a one-prototile physical set, or is the two-type
   complementary subset `{1, 2}` acceptable?
    - two type is good
4. Should arrow matching remain "same physical direction"? Requiring opposing
   physical arrows instead would change the 180-degree self-matching result.
    - yup same
5. Should a future rhombus feature expose an arbitrary interior angle, or only
   a small set of named angles for drawing and fabrication?
    - arbitrary interior angle yes. it shouldn't change the algorithm
6. Is a forced checkerboard useful enough to add as a solver shape, or is the
   desired system expected to retain local choices and visual variety?
    - idk
7. If more variety is required, may the catalog include both complementary
   pairs `{0, 3}` and `{1, 2}`, additional colors, or a different placement of
   red and blue edges?
    - sure
