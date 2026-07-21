# Rectangular board implementation plan

## Goal

Replace the cumulative shear in generated hex and rhombus board regions with
staggered, rectangular-looking finite crops while keeping every rendered
adjacency edge-to-edge and keeping solver, validator, metrics, and SVG geometry
on the same topology.

The completed change must provide:

* odd-column-down offset regions for flat-top hex boards;
* angle-aware staggered regions for rhombus boards that cancel cumulative
  horizontal shear with whole-lattice-cell offsets;
* unchanged square board topology and rendering;
* one resolved coordinate/topology source shared by generation, validation,
  metrics, and rendering;
* deterministic results under the new topology, without preserving old seeded
  outputs or old schema-version-1 board semantics; and
* automated and visual coverage proving that multi-row/multi-column boards no
  longer form long slanted parallelograms.

## Settled behavior

The research and inline answers establish this contract:

* "Rectangular" means a conventional staggered footprint made from complete
  tiles. The perimeter may remain stepped or zigzagged; do not clip tiles or
  introduce partial cells.
* Apply the change to both hex and rhombus boards. Square boards already use an
  orthogonal rectangular region and remain unchanged.
* Hex boards use an odd-column-down offset convention. Stored cell `0` remains
  at the current origin.
* Rhombus boards must be staggered using positions on their real translation
  lattice. Do not visually shift a row by a fractional side length, because
  that would make solver neighbors fail to share complete edges.
* Existing board files and exact old seed results do not require backward
  compatibility. Schema version `1` may retain its current JSON structure and
  be reinterpreted under the new region semantics.
* Keep the public hex helper names `coordinates` and `cellIndex`; their region
  semantics may change in place.
* Direction numbering, opposite directions, tile catalogs, rotations, edge
  labels, matching rules, cell-array length, and row-major indexing remain
  unchanged.

## Coordinate contracts

### Hex

Treat stored coordinates as `(column, row)` and convert them to the existing
flat-top axial lattice before rendering or applying axial deltas:

```text
q = column
r = row - floor(column / 2)
```

The inverse mapping is:

```text
column = q
row = r + floor(q / 2)
```

With the existing screen transform, even columns stay at whole row heights and
odd columns move down by half a hex height. Bounds checks must use recovered
stored column/row values, not axial `r`.

### Rhombus

For rhombus side vectors

```text
u = (S, 0)
v = (S cos(theta), S sin(theta))
```

map stored `(column, row)` to integer lattice coordinates with:

```text
correction(row, theta) = round(row * cos(theta))
q = column - correction(row, theta)
r = row
```

The rendered center becomes:

```text
x = S * (column + row*cos(theta) - correction(row, theta))
y = S * row*sin(theta)
```

The residual horizontal row displacement is bounded to approximately half a
side length instead of growing with board height. Because `correction` is an
integer, every cell remains on the original rhombus lattice and adjacent cells
still share complete edges.

Use JavaScript `Math.round` as the explicit tie convention and normalize any
`-0` result to `0` in serialized/debug-facing calculations. Resolve and
validate `theta` once through the existing rhombus angle resolver; do not
recompute geometry from unchecked input in each consumer.

The inverse mapping is:

```text
column = q + correction(r, theta)
row = r
```

An angle-aware crop can have fewer cross-row edges at its left/right boundary.
Very narrow rhombus boards can consequently contain multiple connected
components when the correction changes between rows. This is a real property
of the staggered finite region: generation and validation should support it,
and enumeration tests must expect independent component choices rather than
assuming every positive `width * height` rhombus board is connected.

### Square

Square storage and lattice coordinates remain identical:

```text
q = column
r = row
```

No square snapshots, neighbor relationships, generated seed results, or SVG
geometry should change.

## Shared invariants

1. A cell pair is adjacent in the solver if and only if its rendered polygons
   share the corresponding complete edge.
2. Stored cells remain a dense row-major `width * height` array for all shapes.
3. Direction and opposite-direction relationships remain reciprocal at every
   interior and boundary cell.
4. Forward directions visit every undirected adjacency exactly once.
5. Coordinate conversion and neighbor lookup are centralized; consumers must
   not copy parity or angle-correction formulas.
6. Empty or malformed cells still reserve their physical board position during
   SVG bounds calculation.
7. Generated results remain deterministic for the same options and seed after
   this change, but need not match results from the old parallelogram topology.
8. Rhombus angle remains part of board geometry and may now affect both finite
   region topology and rendering. Partial boards already require an identical
   resolved angle and retain that requirement.

## Target structure

Exact names may follow existing style, but ownership should be separated as:

```text
src/model/hex-grid.ts          Odd-column offset/axial conversion and neighbors
src/model/square-grid.ts       Existing square topology, behavior unchanged
src/model/rhombus-grid.ts      Angle-aware row correction and lattice neighbors
src/model/board-topology.ts    Resolve bound coordinates/neighbors per board shape
src/model/tile-system.ts       Catalog/direction behavior, not board-region state
src/model/tile.ts              Dispatch catalogs without owning resolved geometry
src/solver/constraints.ts      Resolve one topology for normalized generation
src/solver/csp-solver.ts       Use normalized topology for propagation
src/validate/validate-board.ts Use board-resolved topology for edge checks
src/variety/metrics.ts         Use board-resolved topology for all spatial metrics
src/svg/render-board.ts        Use shape-aware lattice coordinates and neighbors
README.md                      Describe staggered hex/rhombus region semantics
```

Do not add layout fields, a schema bump, compatibility modes, partial tiles, or
renderer-only coordinate overrides.

## Phase 1: Centralize board topology

### 1.1 Define a resolved topology contract

Add a small immutable topology interface that is bound to shape and resolved
geometry for one operation. It should expose only what spatial consumers need,
for example:

```ts
interface BoardTopology {
  readonly shape: TileShape;
  coordinates(width: number, index: number): readonly [number, number];
  cellIndex(width: number, height: number, q: number, r: number): number | null;
  neighborIndex(
    width: number,
    height: number,
    index: number,
    direction: number,
  ): number | null;
}
```

`coordinates` returns coordinates in the shape's physical translation lattice,
not raw stored column/row. `cellIndex` performs the inverse conversion and
returns `null` when the recovered stored position is outside the finite crop.

Provide a resolver accepting shape and optional resolved rhombus angle. It must
select:

* the new hex offset topology;
* the unchanged square topology; or
* a rhombus topology closed over one validated angle and correction function.

Keep the object stateless after resolution so interleaved generation,
validation, rendering, and metrics calls at different rhombus angles cannot
affect one another.

### 1.2 Separate catalogs from finite regions

`TileSystem` currently contains `neighborIndex`, even though rhombus neighbor
lookup now depends on resolved board geometry. Move spatial lookup to the
resolved topology used by each operation, or adjust the existing contract so
the resolved topology is explicit rather than hidden global state.

Keep these catalog responsibilities on `TileSystem`:

* shape, directions, and forward directions;
* opposite direction;
* tile types, rotations, oriented states, and placement guards; and
* state ID and edge compatibility behavior.

Update all direct `system.neighborIndex` consumers in one coordinated change so
there is no temporary split where some code uses old regions and other code
uses new regions.

### 1.3 Implement shape conversions

In `hex-grid.ts`, update the existing `coordinates` and `cellIndex` names to use
the settled odd-column-down conversion. Make `neighborIndex` add existing axial
deltas and call the inverse/bounds path rather than maintaining a second parity
table.

Add `rhombus-grid.ts` with:

* centralized `correction(row, angle)`;
* stored-to-lattice coordinates;
* bounded lattice-to-stored index conversion; and
* four-direction reciprocal neighbor lookup using the existing square/rhombus
  direction order.

Reuse square direction constants and deltas where appropriate, but do not route
rhombus through `squareNeighborIndex`; their finite regions no longer have the
same boundary topology.

### Phase 1 tests

Add focused model tests for:

* exact hex coordinates at even and odd columns;
* hex coordinate/index round trips across multiple widths and boundaries;
* exact rhombus lattice coordinates at acute, right, and obtuse angles;
* rhombus coordinate/index round trips across positive and negative lattice
  coordinates;
* the explicit `Math.round` half-step convention;
* unchanged square coordinate/index behavior;
* reciprocal neighbors in every direction for each shape;
* forward-direction uniqueness for every undirected adjacency;
* all four boundaries at both hex column parities;
* rhombus boundary shifts when row correction changes; and
* independent resolved rhombus topologies at different angles.

### Phase 1 acceptance

* Every shape has one tested storage/lattice/inverse mapping.
* Hex odd columns render logically below even columns.
* Rhombus horizontal residual shear stays bounded for every supported angle and
  tested board height.
* Square topology is unchanged.
* No spatial consumer needs to know parity or the rhombus correction formula.

## Phase 2: Migrate generation, validation, and metrics

### 2.1 Bind topology during option normalization

Resolve a `BoardTopology` in `normalizeOptions` after shape and rhombus angle
validation. Store it on `NormalizedOptions` next to `system`; do not repeatedly
resolve angle-dependent topology in solver recursion.

Update CSP propagation to use `options.topology.neighborIndex`. Count bounds,
state domains, compatibility masks, randomized choice, and restart behavior do
not otherwise change.

Generation and enumeration continue emitting the existing board JSON fields.
Do not add layout metadata or increment `schemaVersion`.

### 2.2 Update validation

After validating shape/angle, resolve the board topology once and use it for
all forward edge checks. Preserve current issue kinds, cell indices, direction
metadata, partial-cell behavior, and placement validation.

Add fixtures that specifically fail if validation accidentally uses the old
parallelogram adjacency. For rhombus, include at least two angles whose row
correction sequences differ.

### 2.3 Update variety metrics

Resolve one topology per metrics call and use it consistently for:

* equal-type neighbor pairs;
* axis-run start detection and traversal;
* neighborhood signatures; and
* normalized denominators derived from visited cells/edges.

Axis traversal must terminate at staggered region boundaries and must still
visit all runs without assuming a parallelogram. Add explicit coverage for
narrow/disconnected rhombus regions so repeated neighborhoods and maximum runs
remain finite and deterministic.

### 2.4 Repair topology-dependent fixtures

The periodic hex motif in `test/model-validator.test.ts` is mathematically
defined by axial parity. Assign it using the new resolved hex coordinates, not
stored column/row parity.

Review tests that call `HEX_SYSTEM.neighborIndex` or
`RHOMBUS_SYSTEM.neighborIndex` directly. Move them to the topology API while
retaining separate catalog compatibility assertions on the tile systems.

Update rhombus enumeration expectations where a chosen crop is disconnected.
For a rhombus board with `C` connected components, the current forced
checkerboard catalog yields `4^C` exact solutions; retain four-solution tests on
known connected crops and add one narrow crop demonstrating the component
behavior.

### Phase 2 acceptance

* Fixed-seed generation is deterministic and validates under the same resolved
  topology for hex, square, and multiple rhombus angles.
* Solver propagation and validation agree on every tested adjacency.
* Partial boards remain shape/angle constrained and use the new physical cell
  relationships.
* Metrics remain finite, deterministic, and bounded on staggered boundaries and
  disconnected narrow rhombus crops.
* Catalog compatibility tables and oriented tile states are unchanged.

## Phase 3: Make SVG rendering topology-aware

### 3.1 Resolve layout and topology together

In `renderBoardSvg`, resolve shape and rhombus angle once, then resolve both the
existing polygon `RenderLayout` and the new `BoardTopology` from those values.

Replace the renderer's unconditional import of hex `coordinates` with
`topology.coordinates` in both:

* full-board bounds calculation, including null/malformed cells; and
* occupied-cell fill/edge placement.

Use `topology.neighborIndex` for shared-outline ownership. This is essential:
the same physical pair that shares an edge must be the pair for which the
second outline is suppressed.

Do not change tile vertices, path normalization, path transforms, fill colors,
stroke styling, edge metadata, or custom red/blue behavior.

### 3.2 Add geometry-level proofs

Add renderer/geometry assertions for boards large enough to distinguish the
new regions from the old ones:

* a `3x3` hex board has only alternating half-height column displacement, with
  no cumulative slope;
* odd-column-down neighbor pairs produce identical shared-edge endpoints;
* a tall acute rhombus board has bounded horizontal row displacement;
* a tall obtuse rhombus board compensates in the opposite direction;
* a 90-degree rhombus remains an ordinary rectangular translation region with
  zero row correction;
* square multi-cell SVG text or geometry remains unchanged;
* occupied shared edges are emitted exactly once under each topology;
* empty cells retain their staggered physical positions in the `viewBox`; and
* custom paths still expand bounds without clipping on staggered extremes.

Avoid relying only on `viewBox` finiteness. Parse cell fill paths or transforms
and compare expected centers/endpoints numerically so a return to cumulative
shear fails clearly.

### Phase 3 acceptance

* Every solver adjacency maps to one coincident rendered edge.
* Hex and rhombus footprints stay rectangular-looking as width/height grows.
* Square rendering is unchanged.
* Default and custom paths remain nonblank, unclipped, and deterministic.

## Phase 4: Documentation and integration coverage

### 4.1 Update public documentation

Replace README language describing hex boards as axial parallelograms. Document:

* dense row-major storage versus physical lattice coordinates;
* odd-column-down hex staggering;
* angle-aware rhombus row staggering;
* stepped boundaries made from complete tiles;
* unchanged square behavior; and
* the intentional reinterpretation of existing schema-version-1 boards and old
  seed outputs.

Keep user-facing documentation focused on observable behavior. The full
coordinate formulas belong in code comments/API docs only where they clarify
the public `coordinates` and `cellIndex` helpers.

### 4.2 Exercise CLI and Draw preview integration

Existing CLI commands should require no new flags. Add or adjust integration
tests proving that:

* fixed-seed hex and rhombus generation emits valid boards;
* `validate` applies the new topology to serialized JSON;
* `enumerate` reports correct counts for connected and disconnected rhombus
  crops;
* CLI SVG output uses the staggered footprint; and
* Draw Studio's existing `10x10` preview adapter returns production-rendered
  staggered hex and acute/default/obtuse rhombus boards.

No new controls or settings are needed in Draw Studio. Its current shape and
rhombus-angle state already flow into generation and rendering.

### Phase 4 acceptance

* README, library behavior, CLI output, and Studio previews describe/show the
  same region semantics.
* No stale references call generated hex boards axial parallelograms.
* Schema structure and CLI surface remain unchanged.

## Phase 5: End-to-end verification

### 5.1 Automated verification

Run:

```sh
npm test
npm run test:draw
git diff --check
```

Also build the Studio browser graph if the normal Draw test command does not do
so:

```sh
bun build draw/index.html --outdir /tmp/tesselations-board-rect-build
```

Inspect test failures for hidden assumptions about old axial/rhombus boundaries
rather than updating snapshots blindly. Exact one-tile renderer snapshots
should remain unchanged; multi-cell outputs may change intentionally.

### 5.2 CLI smoke checks

Generate, independently validate, and render representative boards:

```text
hex:     10x10 and 3x8
square:  10x10 regression
rhombus: 10x10 at 35, 60, 90, 120, and 155 degrees
rhombus: narrow 1xN and 2xN component/boundary cases
```

Confirm repeated invocations with identical options and seeds produce identical
board JSON and SVG. Confirm different rhombus angles resolve their own topology
without cross-call state leakage.

### 5.3 Browser verification

Start the existing Draw Studio server on an available port and inspect generated
board previews at desktop and mobile sizes. Verify:

* hex columns alternate down by half a tile without cumulative slope;
* acute and obtuse rhombus rows remain within a bounded horizontal stagger;
* 90-degree rhombus and square previews remain rectangular;
* tile edges meet without gaps or overlaps;
* no duplicate shared strokes appear;
* the full board fits the SVG `viewBox` with default and extreme custom paths;
* preview download matches the displayed staggered SVG; and
* modal controls, seed text, and board content do not overlap at narrow
  viewports.

Use screenshots plus image/canvas pixel checks to confirm the SVG is nonblank
and occupies the expected rectangular area. Store any temporary build or
verification artifacts outside tracked source unless the task workflow
explicitly requires an implementation log.

## Completion criteria

The task is complete only when:

* hex and rhombus board regions use the settled staggered mappings;
* solver, validator, metrics, and renderer share the same resolved topology;
* square behavior is unchanged;
* topology-dependent fixtures and enumeration counts are intentionally updated;
* public documentation no longer promises parallelogram hex boards;
* all automated suites and browser checks pass; and
* no compatibility field, clipping behavior, or unrelated UI change has been
  introduced.
