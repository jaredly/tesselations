# Tesselations validator and generator plan

## Goal

Build a TypeScript library and CLI that can:

1. represent the eight Tesselations tile types and their 48 rotated states;
2. validate a fixed-size patch of hexagons;
3. generate one or more valid tilings of a fixed-size rectangular patch;
4. reproduce output from a seed; and
5. expose progressively richer controls for tile usage and visual variety.

The validator is the source of truth. Every generated result must pass it before
being returned.

## Initial rule contract

The first implementation should use the conventions established in
`research.md`:

* Tile types are the three-bit values `0..7`.
* Tiles may rotate by multiples of 60 degrees but may not reflect.
* Touching edges match when their colors agree and their arrows point in the
  same physical direction.
* Supply is unlimited unless a generation constraint says otherwise.
* Exterior boundary edges are unconstrained by default.

Represent a rectangular patch as the axial-coordinate parallelogram:

```text
0 <= q < width
0 <= r < height
```

This is rectangular in array/storage terms and appears staggered when rendered.
If the desired board must instead have a literal rectangular silhouette, define
that as a separate `Region` implementation rather than changing neighbor math.

## Proposed project structure

```text
package.json
tsconfig.json
src/
  model/
    edge.ts              Edge labels and matching
    tile.ts              Eight base tiles and 48 oriented states
    hex-grid.ts          Axial coordinates, directions, and regions
    board.ts             Patch and placement data structures
  validate/
    validate-board.ts    Authoritative validator
  solver/
    constraints.ts       Generator options and normalized constraints
    compatibility.ts     Precomputed state compatibility masks
    csp-solver.ts        Propagation and backtracking engine
    enumerate.ts         Enumeration, limits, and deduplication
    sat-encoder.ts       Optional later SAT encoding
  variety/
    metrics.ts           Measurable variety statistics
    scoring.ts           Candidate scoring and selection
  cli/
    tesselations.ts           Validate/generate/enumerate commands
  index.ts               Public API
test/
  model/
  validate/
  solver/
  fixtures/
```

Keep rendering and UI out of the core package. The model, validator, and CSP
solver should have no DOM or Node-only dependencies so they can later run in a
browser Web Worker.

## Core data model

Use explicit types rather than encoding rule behavior in strings:

```ts
type TileType = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
type Rotation = 0 | 1 | 2 | 3 | 4 | 5;
type Direction = 0 | 1 | 2 | 3 | 4 | 5;
type EdgeColor = "red" | "blue";
type BoundarySign = -1 | 1;

interface EdgeLabel {
  color: EdgeColor;
  sign: BoundarySign;
}

interface OrientedTile {
  stateId: number;       // 0..47, stable and serializable
  tileType: TileType;
  rotation: Rotation;
  edges: readonly [
    EdgeLabel, EdgeLabel, EdgeLabel,
    EdgeLabel, EdgeLabel, EdgeLabel,
  ];
}

interface Placement {
  tileType: TileType;
  rotation: Rotation;
}

interface Board {
  width: number;
  height: number;
  cells: readonly (Placement | null)[];
}
```

Centralize these operations and test them directly:

```ts
stateId(tileType, rotation): number
orientedTile(tileType, rotation): OrientedTile
neighborIndex(width, height, index, direction): number | null
opposite(direction): Direction
edgesMatch(a, b): boolean
```

Use row-major indexing, `index = r * width + q`, at API and serialization
boundaries. Convert to `(q,r)` only for neighbor operations. Do not use string
coordinate keys in the solver's hot path.

## Phase 1: tile model and validator

### Tile catalog

Generate all base edges from the three bits rather than hand-authoring 48
states. Rotate the six-edge tuple to build the oriented catalog. Freeze or expose
it as readonly data.

At startup or in a test, assert:

* exactly 48 oriented states exist;
* every state has three red and three blue edges;
* rotating a state six times returns the original edge sequence;
* every edge label has a well-defined compatible relation; and
* `edgesMatch` is symmetric.

### Validator API

```ts
interface ValidationIssue {
  kind: "invalid-dimensions" | "invalid-placement" | "edge-mismatch";
  index: number;
  neighborIndex?: number;
  direction?: Direction;
  message: string;
}

interface ValidationResult {
  valid: boolean;
  complete: boolean;
  issues: readonly ValidationIssue[];
}

validateBoard(board: Board, options?: {
  requireComplete?: boolean;
}): ValidationResult
```

Only inspect the three forward directions for each cell so every shared edge is
checked once. Validation should reject malformed dimensions, wrong cell counts,
invalid tile values, and invalid rotations rather than trusting TypeScript types
at runtime.

`null` cells are permitted for partial-board validation. They are not errors
unless `requireComplete` is true.

### Phase 1 acceptance criteria

* The four-state periodic motif from `research.md` validates at several even
  board sizes.
* Corrupting any interior placement produces at least one localized issue.
* A `1 x 1` complete board validates because its exterior is unconstrained.
* Empty, negative, non-integer, and mismatched dimensions fail predictably.
* Tests cover all 48 states and all six neighbor directions.

## Phase 2: dependency-free CSP solver

### Domain representation

Each cell starts with a subset of the 48 oriented states. In TypeScript, store a
domain as a `bigint` bitset; 48 states fit in one value. Precompute:

```ts
compatible[direction][stateId]: bigint
```

The mask contains all states that may occupy the neighbor in that direction.
Also precompute bit counts or implement a tested `popcount48` helper.

If profiling later shows `bigint` to be a bottleneck, replace it internally with
two 32-bit words without changing the solver API.

### Constraint propagation

Use arc consistency after every domain change:

1. Put changed cells into a queue.
2. For each neighbor, union the compatibility masks supported by the changed
   cell's remaining states.
3. Intersect that support with the neighbor's domain.
4. Queue the neighbor if its domain shrinks.
5. Fail immediately if any domain becomes empty.

This is the deterministic core of the solver. Test it separately from search.

### Search

When propagation reaches a fixed point:

1. Return a solution if every domain is a singleton.
2. Select a non-singleton cell with minimum remaining values (MRV).
3. Break MRV ties using a seeded pseudorandom generator.
4. Order candidate states using weights and the same seed.
5. Assign one state, propagate, and backtrack on contradiction.

Use a mutation trail recording changed `(cell, previousDomain)` pairs rather
than cloning all domains at every decision. Check cancellation, timeout, and
solution limits at stable points in the search loop.

### Generator API

```ts
interface GenerateOptions {
  width: number;
  height: number;
  seed?: string | number;
  fixed?: ReadonlyMap<number, Placement>;
  allowedTileTypes?: readonly TileType[];
  allowedRotations?: readonly Rotation[];
  tileWeights?: Partial<Record<TileType, number>>;
  timeoutMs?: number;
  signal?: AbortSignal;
}

type SolveStatus = "solved" | "unsatisfiable" | "timeout" | "cancelled";

interface GenerateResult {
  status: SolveStatus;
  board?: Board;
  seed: string;
  stats: SolveStats;
}

generateBoard(options: GenerateOptions): GenerateResult | Promise<GenerateResult>
```

Normalize and validate options before creating the solver. A fixed placement is
a singleton initial domain. Allowed tile and rotation filters restrict all
initial domains.

The initial implementation can remain synchronous internally. Expose a worker
or asynchronous wrapper before using it in an interactive UI.

### Phase 2 acceptance criteria

* Generated boards always pass `validateBoard(..., {requireComplete: true})`.
* Identical options and seeds produce byte-for-byte identical boards.
* Different seeds produce more than one solution on a board known to have
  multiple solutions.
* Compatible fixed placements are preserved.
* Contradictory fixed placements return `unsatisfiable` with no board.
* Timeout and cancellation terminate without returning a partial board as a
  solution.

## Phase 3: enumeration

Enumeration should use the same propagation and search implementation, invoking
a callback whenever all domains are singleton.

```ts
interface EnumerateOptions extends GenerateOptions {
  maxSolutions?: number;
  uniqueBy?: "exact" | "board-symmetry";
}

interface EnumerationSummary {
  status: "complete" | "limit-reached" | "timeout" | "cancelled";
  solutionCount: number;
  searchStats: SolveStats;
}

enumerateBoards(
  options: EnumerateOptions,
  onSolution: (board: Board) => void | boolean,
): EnumerationSummary | Promise<EnumerationSummary>
```

Do not accumulate every solution in memory by default. Stream through a callback
or iterator and stop on a false return, a count limit, timeout, or cancellation.

Start with `uniqueBy: "exact"`. Board-symmetry deduplication is a later feature:
canonicalize only transformations that preserve the requested region and rule
set. For a non-square axial parallelogram, fewer geometric symmetries preserve
the board than for a square one.

### Phase 3 acceptance criteria

* Enumeration counts match hand-checkable tiny fixtures.
* Every emitted solution validates.
* `maxSolutions` stops exactly at the requested count.
* The first solution for a seed matches `generateBoard` for the same options.
* Enumeration uses bounded memory when solutions are streamed and discarded.

## Phase 4: variety controls

Add knobs in layers. Each knob must have a precise meaning and a metric or test.

### Low-cost controls

* **Seed:** reproducible tie and candidate ordering.
* **Allowed types/rotations:** hard domain filters.
* **Tile weights:** influence candidate order; explicitly document that weights
  do not guarantee final frequencies or unbiased sampling.
* **Fixed cells:** support authored anchors and regeneration around them.

### Hard distribution constraints

Add minimum and maximum counts per tile type. During search, maintain assigned
counts and possible remaining counts:

* fail if an assigned count exceeds its maximum;
* fail if `assigned + possible < minimum`; and
* force/remove types when a bound becomes tight.

Rotation-count constraints can use the same mechanism. Exact counts are a
special case where minimum equals maximum.

### Candidate scoring

For more visual variety, generate a pool of valid candidates and score them
rather than weakening correctness constraints. Initial metrics:

* tile-type frequency entropy;
* rotation frequency entropy;
* maximum run length along each of the three grid axes;
* count of equal neighboring tile types;
* repeated radius-1 neighborhood signatures; and
* agreement with a target type-frequency distribution.

Expose metric weights separately from solver state weights. Select the highest
scoring candidate, or sample from the pool by score, while returning the metrics
that explain the choice.

Avoid claiming uniform random sampling. Backtracking search with randomized
ordering is biased. Uniform or near-uniform sampling would be a separate project
using solution counting or specialized SAT sampling.

### Phase 4 acceptance criteria

* Count constraints are never violated.
* Impossible count constraints return `unsatisfiable`.
* Metric calculations are deterministic and independently tested.
* Candidate-pool selection improves its declared score over an unfiltered
  baseline fixture without ever emitting an invalid board.

## Phase 5: optional SAT backend

Keep SAT behind a solver-neutral interface. For cell `p` and state `a`, create a
Boolean variable `x[p,a]` and encode:

* at least one state per cell;
* at most one state per cell;
* a binary clause for each incompatible neighboring state pair;
* unit clauses for fixed placements; and
* cardinality or pseudo-Boolean constraints for count bounds.

Enumerate by adding a blocking clause after each solution. A blocking clause
should exclude the complete placement, not just the most recent decision path.

Choose a concrete TypeScript/JavaScript SAT dependency only after benchmarking
the custom CSP on representative target sizes. Selection criteria are browser or
WASM support, cancellation, deterministic seeding, incremental clauses,
cardinality support, license, bundle size, and maintenance status.

The SAT backend is valuable for cross-checking correctness even if the custom
CSP remains faster for this specialized 48-state problem. On small boards, run
both engines in tests and compare satisfiability and solution counts.

## CLI plan

Provide machine-readable input and output first:

```text
tesselations validate board.json
tesselations generate --width 12 --height 8 --seed demo
tesselations enumerate --width 4 --height 3 --max-solutions 100
tesselations generate --config generation-options.json
```

JSON output should include a schema version, dimensions, row-major placements,
seed, generator settings, solver statistics, and variety metrics. Diagnostics go
to stderr so stdout remains pipeable JSON.

Support a compact text renderer for development, but do not make it a second
serialization format.

## Test strategy

### Unit tests

* bit-to-edge conversion for all eight tile types;
* rotation composition and inverse rotation;
* edge matching in both argument orders;
* axial neighbors at interiors and all boundaries;
* compatibility masks against direct `edgesMatch` checks;
* bitset helpers, propagation, seeded PRNG, and metrics.

### Fixture tests

* the 2 by 2 periodic motif and larger crops;
* valid and invalid partial boards;
* single-edge color mismatch;
* single-edge direction mismatch;
* satisfiable and unsatisfiable fixed-cell examples;
* tiny boards with exhaustively known solution counts.

### Property tests

* every solver result validates;
* rotating every placement and the board coordinates consistently preserves
  validity where the region shape permits it;
* every compatibility-mask entry agrees with direct edge comparison;
* serialize/deserialize round trips preserve validation and metrics.

### Performance tests

Record board size, decisions, propagations, backtracks, peak trail size, and wall
time. Establish representative small, medium, and target-size configurations
before optimizing. Performance tests should use fixed seeds and generous
regression thresholds rather than exact timings.

## Delivery milestones

1. **Scaffold:** TypeScript package, strict compiler settings, test runner, and
   public exports.
2. **Model:** tile catalog, rotations, axial region, board serialization, and all
   model tests.
3. **Validator:** structured diagnostics and motif regression fixtures.
4. **CSP core:** compatibility masks, propagation, MRV backtracking, seed,
   timeout, cancellation, and fixed cells.
5. **Enumerator:** streaming solutions, limits, statistics, and tiny-board count
   fixtures.
6. **CLI:** validate, generate, enumerate, and versioned JSON output.
7. **Variety v1:** weights, hard tile counts, metrics, and candidate-pool
   selection.
8. **Benchmark gate:** measure representative sizes and decide whether a SAT
   backend, worker parallelism, or CSP-specific optimization is justified.

Each milestone should leave the package usable and tested. Do not start UI work
until the generator contract and serialized board format are stable.

## Decisions still needed

1. What board sizes and generation latency are required for the first usable
   version?
    - we can cap at around 20 hexes by 20 hexes to start
2. Does "rectangular" mean an axial `width * height` parallelogram or a literal
   rectangular visual silhouette?
    - axial parallelogram
3. Are exterior edges free, or must they meet a prescribed boundary pattern?
    - free
4. Must every output use all eight tile types? Are target counts exact, bounded,
   or merely preferred?
    - let's go with preferred
5. Are reflected tiles ever legal?
    - reflecting tiles doesn't produce a new tile. all of the tiles are identical under reflection (modulo rotation)
6. Is one valid board sufficient, or must the API support interactive fixed
   cells and repeated regeneration from a partial board?
    - let's support generation from a partial board
7. How many candidate boards may be generated to optimize variety?
    - let's leave that up to the caller
8. Will the first consumer be a Node CLI, a browser UI, or both?
    - node to start with

## Recommended first vertical slice

Implement through milestone 4, then expose one command:

```text
tesselations generate --width 12 --height 8 --seed example
```

It should generate with unconstrained exterior edges and unlimited tile supply,
validate the result, and emit versioned JSON. This exercises the complete model,
validation, propagation, search, determinism, and serialization path before
distribution constraints or visual scoring add complexity.
