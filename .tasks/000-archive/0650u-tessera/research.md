# Tesselations tiling research

## Short answer

Yes, under the natural assumptions that:

1. copies of each tile may be used without limit;
2. tiles may be rotated in multiples of 60 degrees; and
3. two touching arrows match when they point in the same physical direction.

In fact, Tesselations has a small periodic tiling, so producing a valid tiling of the
whole plane does not require greedy search. A generator can repeat a 2 by 2
motif and return the tile and rotation at any hex-grid coordinate in constant
time.

For less repetitive finite boards, the standard formulation is a constraint
satisfaction problem (CSP), SAT problem, or integer program. In the tiling
literature this is a hexagonal analogue of **Wang tiling**, also called an
**edge-matching** or **domino** problem. In symbolic dynamics, the set of all
valid configurations is a two-dimensional **shift of finite type** on the
triangular lattice (the adjacency graph of the hexagons).

## Formal model

Number the boundary positions of an unrotated tile as

```text
0     1     2     3     4     5
AB    BC    CD    DE    EF    FA
```

Let bit `i` be `1` when the corresponding arrow follows the route from A to D:

```text
bit 0: A->B and A->F
bit 1: B->C and F->E
bit 2: C->D and E->D
```

Use `+` for an arrow following the clockwise boundary order
`A,B,C,D,E,F`, and `-` for the reverse. A tile with signs `(s0,s1,s2)` then
has these six directed edge labels:

```text
(R,s0), (R,s1), (R,s2), (B,-s2), (B,-s1), (B,-s0)
```

There are `8 * 6 = 48` oriented tile states. Reflections are not needed for the
construction below.

Because the clockwise boundary directions of two adjacent polygons run in
opposite physical directions along their common edge, labels `(color, sign)`
and `(color, -sign)` match. This is just a convenient encoding; visually, the
two arrows point the same way.

Use axial coordinates `(q,r)` for hexagon centers, with the three forward
neighbors at `(q+1,r)`, `(q,r+1)`, and `(q-1,r+1)`. Their shared edges are
positions `0`, `1`, and `2`; the neighbor presents positions `3`, `4`, and `5`.

## An explicit plane tiling

Let `rotation k` mean that original edge `i` moves to world edge `i+k (mod 6)`.
Repeat the following motif according to `(q mod 2, r mod 2)`:

| `(q mod 2, r mod 2)` | bits | decimal type | rotation |
|---|---:|---:|---:|
| `(0,0)` | `000` | 0 | 0 |
| `(1,0)` | `010` | 2 | 2 |
| `(0,1)` | `111` | 7 | 3 |
| `(1,1)` | `101` | 5 | 5 |

The world-edge labels `0..5` of those four states are:

| position | edge labels `0,1,2,3,4,5` |
|---|---|
| `(0,0)` | `R- R- R- B+ B+ B+` |
| `(1,0)` | `B- B+ R- R+ R- B+` |
| `(0,1)` | `B- B- B- R+ R+ R+` |
| `(1,1)` | `R- R+ B- B+ B- R+` |

Checking the three forward edges at each of the four parity classes shows that
the neighbor has the same color and opposite boundary sign. The motif therefore
closes on a 2 by 2 torus, and periodically repeating it tiles the infinite plane.

A direct generator is consequently:

```text
tileAt(q, r):
    return motif[q mod 2][r mod 2]
```

Care is needed with negative coordinates: use a mathematical modulo operation
whose result is always `0` or `1`.

This proves existence, but it does **not** prove that every tile type occurs in
some tiling, that arbitrary partial tilings can be extended, or that Tesselations has
nonperiodic tilings.

## Why this is a known problem

Classical Wang tiles are oriented squares with labeled edges; neighboring labels
must match. Replacing the square grid with the regular hexagon grid and treating
`(color, arrow direction)` as the edge label gives exactly the Tesselations local
constraint. A concrete hexagonal Wang-tiling implementation even exposes the
problem as satisfiability instances, although Tesselations's arrow reversal convention
needs to be encoded in its compatibility table ([Wolfram Function Repository](https://resources.wolframcloud.com/FunctionRepository/resources/GenerateHexagonalWangTiling/)).

The general infinite-plane Wang **domino problem** is undecidable: no algorithm
can decide plane tileability for every possible finite tile set. Finite regions
remain ordinary finite constraint problems, and periodic solutions can be found
by solving a finite region with wraparound constraints. Jeandel and Vanier give
a useful summary of the definitions, the undecidability result, the compactness
argument, and enumeration of periodic motifs ([course notes, PDF](https://www.lacl.fr/~pvanier/rech/cirm.pdf)). This general negative result is not an
obstacle for Tesselations because the explicit motif above is already a certificate.

Marked hexagons with direction matching are also established objects in
aperiodic-tiling research. Socolar and Taylor use local markings on a regular
hexagon to force a hierarchical, nonperiodic structure
([paper](https://arxiv.org/abs/1003.4279)); later work discusses well-arrowed
hexagons whose coincident edge arrows point in the same direction
([Baake, Gahler, and Grimm](https://pmc.ncbi.nlm.nih.gov/articles/PMC5406916/)).
Those systems show that similar-looking local rules can support rich behavior,
but their conclusions do not automatically transfer to Tesselations's eight tiles.

## Practical generation algorithms

### 1. Periodic lookup

Use the four-state motif above. This is the simplest guaranteed plane generator:
`O(1)` time and memory per queried coordinate, no failures, and no boundary
state. Randomly choose a global translation, a 60-degree rotation, and possibly
a symmetry that has been verified to preserve the rules to disguise the fixed
origin. It will still be visibly periodic.

### 2. SAT/CSP for finite or periodic boards

For each cell `p` and oriented state `a`, introduce Boolean `x[p,a]`.

* Require exactly one `x[p,a]` at every cell.
* For every adjacent pair `(p,d)` and `(p+d)`, forbid each incompatible pair of
  oriented states.
* For a periodic motif, identify opposite boundaries (toroidal constraints).
* Add optional requirements for tile counts, rotations, symmetry breaking, or a
  supplied partial board.

Solving a toroidal `W * H` board gives a proof-quality periodic plane tiling.
Solving an ordinary finite board gives a valid board but says nothing by itself
about extending that board indefinitely. Integer-programming formulations for
bounded Wang tilings, including boundary, periodicity, and tile-count controls,
are described and benchmarked by Tyburec and Zeman
([Scientific Reports](https://www.nature.com/articles/s41598-023-31786-3)).

Randomness should select among complete solver solutions, not choose an
irreversible locally legal tile. Random SAT seeds, randomized value ordering,
or random objectives can yield varied valid boards.

### 3. Constraint propagation with backtracking

Wave Function Collapse's simple tiled model is essentially adjacency constraint
propagation: maintain the possible oriented states at every cell, choose a cell
with few possibilities, assign a state, and propagate removals. A contradiction
requires restart or backtracking; plain WFC does not guarantee success
([reference implementation and explanation](https://github.com/mxgmn/WaveFunctionCollapse)).

For Tesselations, a robust implementation would use arc consistency plus chronological
or conflict-directed backtracking. Seed it with a boundary known to extend, such
as part of the periodic construction, or solve overlapping chunks while freezing
only an overlap whose extendibility the next solve has confirmed.

### 4. Transfer graph for long strips

For a fixed strip width `h`, enumerate valid columns (or zig-zag slices). Make
each valid slice a graph vertex and connect two vertices when their boundary
labels match. Any path generates a finite strip; any reachable directed cycle
generates a horizontally periodic infinite strip. This is exponential in `h`
but useful for modest widths and for counting or sampling solutions. The same
transducer viewpoint is surveyed in the bounded-Wang-tiling paper above.

## Important distinctions

* **A valid finite board** is a finite CSP solution.
* **A plane tiling** requires a construction valid at every coordinate. A
  periodic motif is the easiest certificate.
* **An arbitrary patch is extendible** is much stronger. A locally valid player
  position may still be a dead end.
* **A nonperiodic output** merely lacks a chosen period; it may come from a tile
  set that also permits periodic tilings.
* **An aperiodic tile set** permits plane tilings but forbids every periodic one.
  Tesselations is not aperiodic because the motif above is periodic.
* **Random-looking** is a distributional/game-design goal, not a consequence of
  tileability.

Also, rotations are essential under the stated color layout. If every tile is
kept in the same fixed orientation, every world edge is opposite an edge of the
other color (`AB` versus `DE`, `BC` versus `EF`, and `CD` versus `FA`), so no
adjacent pair can match even before arrow directions are considered.

## Recommended next step

Implement the 48 oriented states and one compatibility table, then build two
small tools on top of it:

1. a validator for any finite patch; and
2. a SAT/CSP enumerator for toroidal motifs and bounded boards.

Keep the four-state motif as a regression test. Then search systematically for
larger motifs under the actual game requirements (all tile types, inventory
limits, diversity, and/or player-supplied fixed tiles). This cleanly separates
the mathematical matching rules from the desired output distribution.

## Open questions

1. **Are rotations allowed?** The explicit construction assumes 60-degree
   rotations. Are reflections/flips allowed too?
2. **What exactly is an arrow match?** Does it mean the arrows point in the same
   physical direction along the shared edge, or do arrowheads meet? The report
   assumes the former.
3. **Is supply unlimited?** Must all eight types occur, occur equally often, or
   obey a finite physical inventory?
4. **What output is required?** A finite board, a coordinate-queryable infinite
   tiling, an endlessly growing connected patch, or an extension of moves made
   by players are different problems.
5. **How much variety is required?** Is a periodic construction acceptable? If
   not, is the goal merely a large repeat period, provable nonperiodicity, or a
   good random distribution of local patterns?
6. **Must every legal move remain extendible?** If players place tiles, should
   the game prevent moves that create a globally dead position? This likely
   requires a bounded lookahead/solver policy or a separately proved completion
   invariant.
7. **Can every tile type participate in an infinite tiling?** The exhibited
   motif uses only types `0,2,5,7`. The status of the other types, and of motifs
   with prescribed frequencies, should be checked by exhaustive toroidal search
   and then proved if it matters to the game.
8. **Are boundary conditions prescribed?** A rectangular visual viewport, a
   hexagonal board, a torus, and a growing frontier lead to different solver
   encodings and different notions of success.
9. **Is the bit convention correct?** The construction interprets bit `1` as
   arrows following the A-to-D direction on both colored three-edge routes. The
   production tile artwork should be converted to the formal six-label table and
   checked against this convention.
