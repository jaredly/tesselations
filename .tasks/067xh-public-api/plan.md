# Tesselations public API implementation plan

## Goal

Replace Tesselations's wildcard package barrel with a deliberately small public API
that supports exactly the two required workflows:

1. solve a new or partial board; and
2. convert a solved board into centered piece geometry that can be adapted into
   an `@umkehr/jigsaw` `JigsawBoard`.

The completed change must provide:

* a single public `solveBoard` operation with product-level solve controls and
  a discriminated result;
* a single public `piecesFromSolvedBoard` operation with line/cubic edge paths,
  reciprocal neighbor metadata, tight bounds, and result-local edge IDs;
* only the types required to call those functions and consume their results;
* no runtime dependency from Tesselations to `@umkehr/jigsaw`;
* a migrated Draw Studio that uses the new root API rather than removed
  `generateBoard` and `renderBoardSvg` exports; and
* explicit tests proving both the reduced export surface and compatibility of
  the piece data with Umkehr's `PathSegment` representation.

## Settled decisions

The research and inline answers establish the following contract:

* No compatibility layer is needed for current wildcard exports. Remove them
  rather than retaining aliases or deprecated exports.
* The public solve operation is named `solveBoard`; do not also export
  `generateBoard`.
* Expose tile weights, tile-count bounds, fixed/partial placements, timeout,
  cancellation, seed, allowed tile types/rotations, and detailed solve stats.
* Keep CSP tuning knobs such as restart count and per-restart decision limit
  internal. They describe the current implementation rather than the product
  problem.
* Do not expose board parsing, document serialization, validation, exact
  enumeration, variety scoring, or standalone SVG rendering from the package
  root.
* Return Tesselations-owned, edge-oriented piece data rather than directly returning
  Umkehr `PathSegment[]` or a `JigsawBoard`.
* Keep centers in Tesselations's natural centered coordinate layout. Return
  aggregate bounds so a consumer can translate the board to a positive origin.
* Piece bounds must use exact line/cubic extrema, not conservative control-point
  bounds.
* Edge IDs need only be unique and reciprocal within one `PieceSet`. Do not
  promise that the same board receives identical IDs across separate calls or
  future releases.
* Tesselations should return all geometric/topological data needed to construct an
  Umkehr board, but image policy, surface behavior, background color, margins,
  and game state remain the adapter's responsibility.

## Target public contract

Replace `src/index.ts` with explicit value and type exports for this facade:

```ts
export { solveBoard } from "./solve-board.js";
export { piecesFromSolvedBoard } from "./piece-geometry.js";

export type {
  PartialBoard,
  Placement,
  SolveBoardOptions,
  SolveBoardResult,
  SolveStats,
  SolvedBoard,
  TileCountBound,
  TileShape,
} from "./solve-board.js";

export type {
  Piece,
  PieceBounds,
  PieceEdge,
  PieceGeometryOptions,
  PieceNeighbor,
  PiecePathCommand,
  PieceSet,
  Point,
} from "./piece-geometry.js";
```

Exact type ownership may reuse existing model types internally, but the emitted
declarations must not expose internal modules such as `NormalizedOptions`,
`TileSystem`, `BoardTopology`, bigint domains, or raw search types.

### Solve types

Define distinct input and solved board contracts:

```ts
export interface PartialBoard {
  readonly shape?: TileShape;
  readonly rhombusAngleDegrees?: number;
  readonly width: number;
  readonly height: number;
  readonly cells: readonly (Placement | null)[];
}

export interface SolvedBoard {
  readonly shape: TileShape;
  readonly rhombusAngleDegrees?: number;
  readonly width: number;
  readonly height: number;
  readonly cells: readonly Placement[];
}
```

`SolveBoardOptions` should contain the agreed product controls from the current
`GenerateOptions`, excluding `maxRestarts` and `decisionLimitPerRestart`.
Retain `fixed` as `ReadonlyMap<number, Placement>` unless implementation work
finds a concrete cross-realm/serialization requirement; serialization itself
is outside this task.

Use a discriminated `SolveBoardResult`:

```ts
export type SolveBoardResult =
  | {
      readonly status: "solved";
      readonly board: SolvedBoard;
      readonly seed: string;
      readonly stats: SolveStats;
    }
  | {
      readonly status:
        | "unsatisfiable"
        | "timeout"
        | "cancelled"
        | "search-limit";
      readonly seed: string;
      readonly stats: SolveStats;
    };
```

Keep the existing detailed `SolveStats` fields public: decisions,
propagations, backtracks, solutions, maximum depth, elapsed milliseconds, and
attempts. The wrapper must never return `status: "solved"` without a complete
board, and failure variants must not contain a `board` property.

### Piece types

Implement the edge-oriented contract from `research.md`:

```ts
export interface PieceEdge {
  readonly edgeId: string;
  readonly direction: number;
  readonly neighborPiece: number | null;
  readonly color: "red" | "blue";
  readonly sign: -1 | 1;
  readonly start: Point;
  readonly commands: readonly PiecePathCommand[];
}

export interface Piece {
  readonly index: number;
  readonly placement: Placement;
  readonly center: Point;
  readonly bounds: PieceBounds;
  readonly edges: readonly PieceEdge[];
  readonly neighbors: readonly PieceNeighbor[];
}

export interface PieceSet {
  readonly shape: TileShape;
  readonly columns: number;
  readonly rows: number;
  readonly bounds: PieceBounds;
  readonly pieces: readonly Piece[];
}
```

`PiecePathCommand` contains Umkehr-compatible `"Line"` and `"Cubic"`
discriminants and coordinates, but no `edgeId`; the enclosing `PieceEdge` owns
the ID. Every point in an edge is local to `Piece.center`. Piece bounds are also
local, while `PieceSet.bounds` is in the shared centered coordinate system.

`PieceGeometryOptions` contains optional `redPathData`, `bluePathData`, and
`sideLength`. Validate `sideLength` as finite and positive. Preserve current
path behavior: the red path has a built-in default, omitted blue reflects red,
and explicit blue is authored independently.

## Phase 1: Add the solve facade

### 1.1 Define public solve contracts

Add `src/solve-board.ts` as the product-facing boundary. Define or re-export
only the public types listed above. Avoid `extends GenerateOptions` in exported
declarations because that would make the internal solver type part of the
public contract.

The public `TileShape`, `Placement`, `TileCountBound`, and `SolveStats` may be
aliases of existing structural types where this keeps one source of truth. If
declaration emit reveals private module paths in the root declaration graph,
move the shared structural definitions to a neutral model module and import
them from both sides rather than duplicating them.

### 1.2 Implement `solveBoard`

Map `SolveBoardOptions` to the existing internal `generateBoard` call. Leave
the CSP generator and CLI behavior intact; `generateBoard` remains an internal
module function.

For a solved result:

* require the internal board to exist;
* require every cell to be a valid non-null placement;
* resolve/default shape so the public board always has an explicit shape;
* include a resolved rhombus angle only for rhombus boards; and
* return a board whose runtime data agrees with the non-null `SolvedBoard`
  declaration.

Treat an impossible internal `status`/board mismatch as an invariant failure,
not as a malformed public success. Return failure results without adding
`board: undefined`, so property presence also follows the discriminated union.

### 1.3 Test facade behavior

Add `test/solve-board.test.ts` covering:

* deterministic solving for hex, square, and rhombus inputs;
* explicit resolved shape and rhombus angle on successful output;
* solving around fixed placements and partial boards;
* allowed types/rotations, weights, and count bounds reaching the solver;
* timeout and already-aborted cancellation failure shapes;
* detailed stats on success and failure;
* no nullable cell in any solved board; and
* absence of a `board` property on every non-solved variant exercised.

Keep low-level solver behavior tests on direct internal imports. The facade
tests should validate the supported contract rather than duplicate the full CSP
suite.

### Phase 1 acceptance

* `solveBoard` narrows to a required `SolvedBoard` when status is `"solved"`.
* All agreed solve inputs and stats are represented in declarations.
* No search callback, normalized option, restart, or decision-limit type leaks
  into the facade.
* Existing generation, enumeration, CLI, and solver tests still pass through
  their internal entry points.

## Phase 2: Build piece geometry

### 2.1 Share edge-path resolution internally

Extract the private edge-path resolution currently embedded in
`src/svg/render-board.ts` into a small internal SVG helper. It should own:

* built-in red path resolution;
* custom path parsing and baseline normalization;
* explicit-blue versus reflected-red selection;
* normalized and reversed path variants; and
* placement of a resolved path onto an oriented tile edge.

Use this helper from both `renderBoardSvg` and `piecesFromSolvedBoard`. Preserve
the renderer's output and tests while eliminating the risk that piece geometry
and SVG rendering interpret color/sign differently.

Do not export the helper, parser, matrices, normalized paths, or render layout
from `src/index.ts`.

### 2.2 Implement exact path bounds

Add an internal exact-bounds helper for open/closed paths. For every cubic
segment, solve the derivative quadratic independently for X and Y, retain roots
strictly within `(0, 1)`, evaluate the cubic at those values, and union them
with segment endpoints. Lines need only their endpoints.

Keep the existing conservative `openPathBounds` behavior unchanged if renderer
snapshots depend on it; the new piece converter must use the exact helper. Add
focused tests for:

* extrema at endpoints;
* one and two interior derivative roots;
* curves whose control points lie outside the actual curve bounds;
* horizontal/vertical and degenerate derivative cases; and
* finite bounds after arbitrary edge transforms.

### 2.3 Implement `piecesFromSolvedBoard`

Add `src/piece-geometry.ts`. At the runtime boundary, reject malformed boards:

* dimensions must be positive integers and match cell count;
* shape and rhombus angle must resolve successfully;
* every placement must be valid for the selected shape; and
* the complete board must pass internal edge validation.

Resolve the tile system, board topology, render layout, authored paths, and
side length once. Then, for each row-major cell:

1. Compute its natural centered layout position from topology coordinates.
2. Read its oriented tile and iterate directions in perimeter order.
3. Compute edge endpoints at the selected side length.
4. Resolve color/sign path placement using the shared SVG helper.
5. Translate the resulting absolute points back into piece-local coordinates.
6. Convert internal `line`/`cubic` commands into public `Line`/`Cubic`
   commands without rounding geometry.
7. Resolve the adjacent cell and assign `neighborPiece`.
8. Assign a shared ID based on the unordered pair of cell indices, or a unique
   boundary ID when no neighbor exists. IDs may be deterministic within the
   implementation, but documentation must promise only per-result identity.

Build one reciprocal `PieceNeighbor` entry per adjacent cell, with offset
`neighbor.center - piece.center`. Sort edges by direction and neighbors by
piece index so output remains easy to inspect and test.

Compute each local piece bound from exact extrema across all edge commands.
Compute aggregate `PieceSet.bounds` by translating each local bound by its
piece center and taking their union. Do not translate centers or edge points to
make the aggregate top-left zero.

### 2.4 Verify topology and Umkehr adaptation

Add `test/piece-geometry.test.ts` covering:

* correct piece counts and edge counts for all three shapes;
* finite centered coordinates for multi-row/multi-column boards, including
  acute and obtuse rhombi;
* paths whose final command returns exactly to the first edge start;
* tight bounds containing every line endpoint and evaluated cubic extrema;
* reciprocal neighbor indexes and negated offsets;
* exactly two owning pieces for each shared edge ID and one owner for every
  boundary ID;
* identical shared geometry traversed in opposite perimeter directions;
* red reflection fallback and independently authored blue paths;
* multi-command paths retaining one enclosing edge ID when flattened;
* side-length scaling of centers, commands, and bounds; and
* rejection of partial, mismatched, malformed, or edge-invalid boards.

Include a test-only adapter with the real Umkehr shape:

```ts
const mask: PathSegment[] = [
  { type: "Line", to: piece.edges[0].start },
  ...piece.edges.flatMap((edge) =>
    edge.commands.map((command) => ({ ...command, edgeId: edge.edgeId })),
  ),
];
```

If importing `@umkehr/jigsaw` into Tesselations tests would create an unwanted
workspace dependency, keep the structural fixture local here and add the true
`satisfies JigsawPiece`/`satisfies JigsawBoard` integration assertion in the
Umkehr repository when its adapter is implemented. Do not add Umkehr as a
Tesselations runtime dependency.

### Phase 2 acceptance

* Every valid solved cell produces one complete piece with four or six ordered
  edges.
* Shared boundaries have reciprocal IDs, neighbors, offsets, and reversed
  coincident geometry.
* Bounds are based on actual Bezier extrema and are tight within numeric
  tolerance.
* The result supplies grid dimensions, aggregate bounds, centers, local masks,
  placement metadata, and adjacency needed for an Umkehr adapter.
* Natural centered coordinates are preserved.

## Phase 3: Reduce the package boundary

### 3.1 Replace wildcard exports

Rewrite `src/index.ts` to export exactly `solveBoard`,
`piecesFromSolvedBoard`, and their required types. Remove all 20 wildcard
exports. Do not add a compatibility subpath or `tesselations/svg` export.

The package manifest's existing `"."` export can remain unchanged because it
already targets `dist/src/index.js` and its declarations. Inspect the emitted
`dist/src/index.d.ts` and referenced public declarations to confirm no
accidental value exports or internal solver/geometry contracts remain.

### 3.2 Migrate internal tests off the package facade

Update existing root tests that import accidental APIs from `../src/index.js`
to import the concrete module under test. This applies at least to:

* `test/csp.test.ts`;
* `test/enumerate.test.ts`;
* `test/model-validator.test.ts`;
* `test/board-topology.test.ts`;
* `test/shape-model.test.ts`; and
* `test/variety.test.ts`.

These are internal implementation tests and should not force their helpers
back into the public root.

Add a dedicated `test/public-api.test.ts` that:

* imports and exercises both supported runtime functions from `src/index`;
* checks the runtime module keys contain exactly those two values;
* contains compile-time uses of every intended public type; and
* includes representative `@ts-expect-error` imports or assignments proving
  internals such as `search`, `normalizeOptions`, `renderBoardSvg`, and
  `enumerateBoards` are absent.

### 3.3 Migrate Tesselations Studio

`draw/src/board-preview.ts` currently imports `generateBoard`,
`renderBoardSvg`, and `TileShape` from `tesselations`. Change it to use
`solveBoard`, `piecesFromSolvedBoard`, and the public types.

Keep standalone SVG preview generation inside Studio as presentation logic:

* flatten each piece's ordered edges into one closed SVG fill path;
* render each unique `edgeId` once as a black open stroke so shared boundaries
  are not doubled;
* use `PieceSet.bounds` plus the existing stroke padding for the view box;
* keep cell, tile type, rotation, direction, color, and edge ID as data
  attributes useful for tests/debugging;
* move or define the preview fill palette under `draw/src` rather than exposing
  Tesselations's internal `src/svg/colors.ts`; and
* keep output deterministic for a fixed seed and path input.

Update `draw/src/board-preview.test.ts` to assert behavior of the new public
piece route rather than the removed renderer's `<defs>/<use>` implementation.
Retain coverage for all shapes, 100 filled pieces, independent red/blue authored
geometry, black borders, staggered footprints, deterministic fixed seeds, and
generated seeds.

Do not change the Studio component's controlled API or user workflow. Its
preview and download dialog should continue receiving a standalone SVG string.

### 3.4 Update public documentation

Rewrite the README Library section around `solveBoard` and
`piecesFromSolvedBoard`. Include:

* a solved-result narrowing example;
* a partial-board/constraint example;
* custom red and blue path data;
* the centered coordinate and bounds conventions;
* the per-result edge-ID guarantee; and
* a short Umkehr-style `PathSegment` flattening example.

Move `renderBoardSvg`, `generateVariedBoard`, validation, and enumeration out
of library examples. Keep their CLI documentation because those CLI commands
remain supported through direct internal imports.

### Phase 3 acceptance

* Runtime import of `tesselations` exposes exactly two function values.
* Root declaration users can name all supported input/output types without
  reaching into subpaths.
* No test or Studio import requires an accidental root export.
* Studio preview generation still works through the new public API.
* CLI commands retain their current behavior despite the smaller package root.

## Phase 4: End-to-end verification

Run the complete root and Studio validation sequence:

```sh
pnpm run build
pnpm test
pnpm test:draw
pnpm test:draw:e2e
pnpm --filter tesselations-studio pack:check
pnpm pack --dry-run
```

Inspect generated artifacts in addition to command success:

* `dist/src/index.js` has only the two intended runtime exports;
* `dist/src/index.d.ts` exposes only the intended facade types/functions;
* the Tesselations dry-run tarball contains implementation files as allowed by the
  current package layout, but package consumers cannot import them through the
  export map;
* the Studio tarball still resolves its `tesselations` imports against the reduced
  root; and
* no compiled declaration references `@umkehr/jigsaw`.

Use the Studio Playwright test or a focused browser screenshot to verify the
board preview for hex, square, and rhombus inputs after its renderer migration.
Check that paths are visible, fills and black borders render correctly, the
view box contains protruding custom curves, and the dialog layout is unchanged.

Finally run targeted searches:

```sh
rg 'export \*' src/index.ts
rg 'generateBoard|renderBoardSvg' draw/src
rg 'from "../src/index|from "../../src/index' test draw/src
rg '@umkehr/jigsaw' src package.json
```

The first, second, and fourth searches should return no matches. The third
should match only the dedicated public API test, if it imports the source entry
directly.

## Completion criteria

The task is complete when:

1. `tesselations` has exactly two public runtime operations and the necessary
   structural types.
2. `solveBoard` returns a sound discriminated union with complete solved boards
   and the agreed controls/stats.
3. `piecesFromSolvedBoard` returns centered, tightly bounded, reciprocal piece
   geometry for hex, square, and rhombus boards.
4. A consumer can mechanically construct Umkehr `PathSegment`s with the same
   `edgeId` on both sides of every shared boundary.
5. Studio, CLI, root tests, Studio tests, browser tests, builds, and dry-run
   package checks all pass without restoring removed exports.
