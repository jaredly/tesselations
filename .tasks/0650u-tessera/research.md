# Tessera tiling research

## Short answer

Yes. Under the most natural reading of the rules, a valid tiling is not only
possible but has a simple direct construction. No greedy search is needed.

Assume:

1. `FD` in the task is a typo for `ED`, since `FD` is a diagonal rather than
   an edge of the hexagon.
2. Every tile is placed with the same orientation (rotations may be allowed,
   but the construction does not need them).
3. Matching arrows means that the two arrows point in the same physical
   direction along their shared edge.
4. There are unlimited copies of each of the eight tile types.

Write a tile as a three-bit value

```text
T(a, b, c)

AB = AF = a
BC = FE = b
CD = ED = c
```

where each bit selects red or blue. Choose any two bi-infinite binary sequences
`p[j]` and `q[j]`. Fill every position in horizontal row `j` with

```text
T(p[j], q[j], p[j + 1]).
```

This tiles the whole plane. It also describes every valid fixed-orientation
tiling of the whole plane: each horizontal row must be uniform.

The simplest example repeats `T(0,0,0)` everywhere. A more useful periodic
example uses all eight tile types equally:

| Row modulo 8 | Tile |
|---:|:---|
| 0 | `000` |
| 1 | `010` |
| 2 | `001` |
| 3 | `100` |
| 4 | `011` |
| 5 | `101` |
| 6 | `111` |
| 7 | `110` |

Repeat those rows vertically and repeat the listed tile horizontally within
each row. The bottom bit of every row is the top bit of the next row, including
the wrap from row 7 to row 0.

## Why the construction works

Take all hexagons in the orientation implied by the task: `A` is at the top,
`D` is at the bottom, and the arrows run from `A` toward `D` along both halves
of the boundary.

For a tile `T(a,b,c)`:

- its two upper sloping edges have color `a`;
- its two vertical edges have color `b`;
- its two lower sloping edges have color `c`.

The arrow directions already agree between adjacent, equally oriented
hexagons:

- `BC` meets `FE`;
- `CD` meets `AF` on one lower neighbor;
- `ED` meets `AB` on the other lower neighbor.

The color constraints then imply:

1. Horizontal neighbors must have the same `b`, so `b` is constant across a
   complete row.
2. The two lower neighbors of a tile must both have top bit equal to that
   tile's bottom bit.
3. Adjacent tiles in the lower row share such a parent. Consequently their top
   bits are equal across the complete row.
4. Repeating the argument upward and downward shows that every row has a
   single top bit, middle bit, and bottom bit.
5. If the top bit of row `j` is `p[j]`, its bottom bit must be the top bit
   `p[j+1]` of the next row. Its middle bit `q[j]` is otherwise free.

Thus every tiling is exactly a sequence of uniform rows
`T(p[j],q[j],p[j+1])`.

## A generator

An infinite output is best represented by a function from lattice coordinates
to tile types rather than by trying to materialize the plane.

```text
tileAt(column i, row j):
    return Tile(
        topColor    = p(j),
        middleColor = q(j),
        bottomColor = p(j + 1)
    )
```

The column is intentionally unused because the matching rules force a complete
row to be uniform.

Choices for `p` and `q` give different useful generators:

- **Constant:** constant sequences produce a one-tile tiling.
- **Periodic:** finite cyclic sequences produce a finite fundamental domain
  that can be repeated over the plane.
- **Random:** choose `p[j]` and `q[j]` as independent fair bits, stored by row
  or generated from a deterministic hash of `(seed, j)`. This is always valid;
  it never needs retries. All eight types have limiting density `1/8` with
  probability one, although every row is still uniform.
- **Deterministically nonrepeating vertically:** use an aperiodic binary
  sequence for either `p` or `q`, such as a two-sided Sturmian sequence
  `p[j] = floor((j+1) alpha) - floor(j alpha)` for irrational `alpha`.

Every such tiling still has a horizontal translation symmetry. Therefore this
tile system cannot create a strongly aperiodic tiling under the assumptions
above. It can be nonrepeating in the vertical direction, but it will always
look row-structured.

## Why the eight-row construction is natural

Interpret `T(a,b,c)` as a directed edge from state `a` to state `c`, labelled
by `b`. The full tile set is a directed multigraph with:

- two vertices, red and blue;
- one edge for each three-bit tile;
- two parallel edges for each ordered pair `(a,c)`, distinguished by `b`.

A vertically periodic tiling is a closed walk in this graph. A period that uses
each tile exactly once is an Eulerian circuit. The eight-row table above is one
such circuit:

```text
0 -> 0 -> 0 -> 1 -> 0 -> 1 -> 1 -> 1 -> 0
```

The two occurrences of each repeated transition use the two different values
of `b`.

This observation generalizes to prescribed row multiplicities. Make one graph
edge for every requested occurrence of `T(a,b,c)`. A cyclic row schedule using
all those occurrences exists exactly when the resulting nonempty directed
multigraph has an Eulerian circuit: each used vertex has equal in-degree and
out-degree, and the used edges belong to one connected component in the
appropriate Eulerian sense. Hierholzer's algorithm constructs the schedule in
linear time.

## Relationship to studied problems

### Wang tiles and the domino problem

The closest standard model is a **Wang tile system** (also called the domino
problem): congruent tiles carry edge labels and adjacent labels must match.
Classic Wang tiles are squares and are normally not rotated, but changing the
cell lattice from square to hexagonal does not change the basic local-constraint
viewpoint. Hao Wang introduced the square model in 1961
([paper and DOI](https://doi.org/10.1002/j.1538-7305.1961.tb03975.x)).

For an arbitrary finite set of edge-labelled tiles, deciding whether it tiles
the entire plane is undecidable. This is Berger's 1966 result
([AMS monograph](https://bookstore.ams.org/view?ProductCode=MEMO%2F1%2F66)).
That general result is important context, but it does not make this particular
eight-tile instance difficult. Tessera's symmetry reduces it to a two-state
walk.

In symbolic dynamics, the same object is a two-dimensional **shift of finite
type**: each lattice cell has a symbol (tile type), with a finite list of
allowed adjacent symbol pairs. This vocabulary is useful when the questions
concern periodicity, entropy, forbidden patterns, or invariant random tilings.

### Constraint satisfaction

For a finite board, arbitrary tile subsets, rotations, fixed inventory, or
pre-placed pieces, the direct row proof may no longer apply. The standard
computational formulation is a finite-domain constraint satisfaction problem:

- variable: one tile/orientation choice per board cell;
- domain: the legal tile/orientation choices;
- binary constraint: adjacent edge labels agree;
- optional global constraints: inventory counts or required frequencies.

It can be solved with backtracking plus arc consistency, SAT, SMT, or CP-SAT.
For SAT, introduce a Boolean variable `X[cell,tile,orientation]`, assert exactly
one choice per cell, and forbid every incompatible adjacent pair. Inventory
rules become cardinality constraints.

Solving a toroidal finite board is especially useful: wrap opposite boundaries,
and any solution repeats to give a certified periodic plane tiling. Failure for
one torus size proves only that there is no tiling with that period, not that
the plane is untileable.

Finite edge-matching problems can be computationally hard in general; for
example, tiling finite simply connected regions is NP-complete for a fixed Wang
tile set in known constructions
([Yang and Zhang, 2024](https://arxiv.org/abs/2405.01017)). Again, Tessera's
full fixed-orientation set is a much simpler special case.

### Procedural generation

Wang tiles are widely used for procedural texture generation. Cohen, Shade,
Hiller, and Deussen give a stochastic runtime construction and applications to
textures and geometry
([ACM TOG 2003 paper page](https://graphics.uni-konstanz.de/publikationen/Cohen2003WangTilesImage/index.html)).
Wave Function Collapse is also a local constraint-propagation approach to tile
generation
([reference implementation](https://github.com/mxgmn/WaveFunctionCollapse)).

Neither is necessary for the current eight-tile rules. Generic WFC can reach a
contradiction and restart or backtrack; the row-sequence generator constructs a
globally extendible result directly. WFC or a general solver becomes relevant
only after adding rules that destroy the row classification.

## Design implications

If the intended goal is merely "some valid plane tiling," it is already solved
by a constant tile. If the goal is to use all eight types, the Eulerian
eight-row period solves it. If the goal is visually rich two-dimensional local
mixing, the current rules do not achieve it in a fixed orientation: all complete
rows are monochromatic in tile type.

That rigidity is not a search failure. It is a consequence of pairing the two
upper colors, pairing the two vertical colors, and pairing the two lower
colors. More sophisticated search will not remove it.

Possible ways to create a richer game include:

- allow independently rotated tiles and make orientation part of the state;
- change which edge colors are constrained to be equal within a tile;
- use a selected subset of the possible edge-label combinations;
- add vertex or corner labels;
- add local rules involving three tiles around a vertex;
- optimize a secondary objective, such as avoiding long runs or matching target
  tile frequencies.

Each change should be modelled before choosing an algorithm. Some preserve a
small graph formulation; others require a genuine two-dimensional CSP.

## Open questions

1. Is `FD` a typo for `ED`? If not, a diagram is needed because `FD` is not a
   boundary edge of a hexagon labelled cyclically `A` through `F`.
2. Are rotations allowed during play? Are reflections/flipping allowed?
3. Does "arrows match" mean the arrows point in the same global direction
   along the common segment, or do arrowheads meet tails under a different
   convention?
4. Are copies of tile types unlimited, or is there a finite inventory?
5. Must every tile type occur? Must they occur equally often or with prescribed
   frequencies?
6. Is the target the mathematical whole plane, a finite board, a torus, or an
   online generator that must extend any previously generated patch?
7. Are pre-placed tiles or boundary colors part of the input?
8. Is a periodic answer acceptable? If not, does "nonperiodic" mean no vertical
   repeat, no two-dimensional repeat lattice, or no nonzero translational
   symmetry at all?
9. Is row-uniform output acceptable aesthetically? If not, at least one rule
   must change; a different search algorithm alone will not help.
10. When rotations are allowed, are rotated copies considered the same physical
    tile, and do arrow directions rotate with the artwork as expected?

## Recommended next step

Confirm the edge typo, rotation rule, inventory rule, and desired notion of
nonperiodicity. If the assumptions at the top are correct, implement the
`tileAt(i,j)` row generator and use the eight-edge Eulerian circuit as the first
test fixture. If rotations or finite inventories are essential, build a small
hex-grid CSP/SAT model and test it on toroidal boards before attempting an
unbounded online generator.
