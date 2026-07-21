# Tesselations public API research

## Summary

The package root currently exports nearly every model, solver, topology, SVG,
validation, and scoring symbol through `src/index.ts`. Most of that surface is
implementation detail. The requested consumer workflow only needs two public
operations:

1. solve a board, optionally from constraints or a partial board; and
2. turn a solved board into piece geometry whose shared edges have stable IDs.

The recommended root API is therefore a small facade around the existing solver
and a new piece-geometry conversion function. Keep the CLI, Draw Studio, tests,
and internal modules using direct relative imports. The package manifest exposes
only `"."`, so removing a symbol from `src/index.ts` is sufficient to make it
non-public to normal package consumers even though its source module remains in
the repository.

The piece result should be owned by Tesselations rather than importing
`@umkehr/jigsaw` types. It should nevertheless be deliberately easy to adapt to
`JigsawPiece`: piece-local coordinates, bounds, neighbors, cubic/line path
commands, and one identical `edgeId` on both representations of a shared edge.
An edge-oriented Tesselations result is preferable to directly copying Umkehr's
`PathSegment[]` encoding because it retains Tesselations metadata such as direction,
tile edge color/sign, and neighbor cell. A small Umkehr-side adapter can flatten
each Tesselations edge into `PathSegment`s.

## Current root surface

`src/index.ts` has 20 wildcard re-exports. They expose all of the following as
one undifferentiated contract:

* board parsing/document helpers and board topology;
* hex, square, and rhombus coordinate helpers;
* tile catalogs, oriented states, labels, and matching primitives;
* bigint domain and compatibility-table helpers;
* normalized solver state and the low-level CSP search callback;
* generation, exact enumeration, validation, and variety scoring;
* seeded RNG internals; and
* the standalone SVG renderer.

This makes implementation choices such as bigint domains, state numbering,
direction numbering, catalog layout, path normalization, and search strategy
look stable to consumers. Those are precisely the details Tesselations should be
free to change.

The current high-level solve entry point is `generateBoard(options)`. Despite
the name, it already supports solving from `fixed` placements or a
`partialBoard`, plus allowed tile types/rotations, count bounds, cancellation,
timeouts, and deterministic seeds. Its successful `board` is complete, but the
public `Board` type permits `null` cells because the same type also represents
partial input.

There are currently a few root-import tests (`csp`, `enumerate`, shape, and
variety tests), but the application code is not dependent on the broad barrel:

* `src/cli/tesselations.ts` imports concrete internal modules;
* `draw/` imports Tesselations internals with relative paths; and
* most unit tests already import the module under test directly.

That means the root can be reduced without forcing an internal reorganization.
The root-import tests should become explicit public-contract tests rather than
continuing to validate accidental exports.

## Recommended public contract

Export two runtime functions:

```ts
export function solveBoard(options: SolveBoardOptions): SolveBoardResult;

export function piecesFromSolvedBoard(
  board: SolvedBoard,
  options?: PieceGeometryOptions,
): PieceSet;
```

`solveBoard` can initially be a rename or thin wrapper over `generateBoard`.
The wrapper creates a product-level name while keeping `generateBoard`,
`normalizeOptions`, and `search` internal. Do not export both names unless
backward compatibility with an existing external consumer is required; this
package is currently private and version `0.1.0`, so there is no evidence in
this repository that an alias is needed.

Export only the types needed to call those functions or consume their results:

```ts
export type TileShape = "hex" | "square" | "rhombus";

export interface Placement {
  readonly tileType: number;
  readonly rotation: number;
}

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

`SolveBoardOptions` should expose the existing product-level constraints:
dimensions, shape/angle, seed, partial/fixed placements, allowed tile types and
rotations, weights/count bounds, timeout, and `AbortSignal`. Search tuning such
as `maxRestarts` and `decisionLimitPerRestart` should not be public unless a
known caller needs it; those settings expose the current CSP implementation.

`SolveBoardResult` should retain a discriminated status and useful diagnostics,
but make success narrow cleanly:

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

This is safer than the current independent `status` and optional `board`
fields. Whether all detailed counters in `SolveStats` are a supported contract
is an open question; elapsed time is broadly useful, while decisions,
propagations, backtracks, attempts, and maximum depth expose solver mechanics.

## Piece geometry contract

The new conversion should return geometry, not an SVG document and not an
Umkehr `JigsawBoard`. Tesselations knows tile topology and edge curves; it should not
choose Umkehr concerns such as image size, surface behavior, tray margin, or
game state.

A suitable contract is:

```ts
export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface PieceBounds {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export type PiecePathCommand =
  | { readonly type: "Line"; readonly to: Point }
  | {
      readonly type: "Cubic";
      readonly control1: Point;
      readonly control2: Point;
      readonly to: Point;
    };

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
  readonly neighbors: readonly {
    readonly piece: number;
    readonly offset: Point;
  }[];
}

export interface PieceSet {
  readonly shape: TileShape;
  readonly columns: number;
  readonly rows: number;
  readonly bounds: PieceBounds;
  readonly pieces: readonly Piece[];
}
```

All points in `PieceEdge` should be local to the piece center. `center` is in a
shared PieceSet coordinate system, `bounds` is local to `center`, and neighbor
offset is `neighbor.center - piece.center`. This matches Umkehr's coordinate
conventions. `PieceSet.bounds` lets the adapter translate the result into a
positive image coordinate space if necessary, especially for centered hex and
rhombus layouts.

The first edge's `start`, followed by every edge command in perimeter order,
forms a closed piece path. Repeating `edgeId` on every flattened command for an
edge is important: a custom Tesselations edge can contain several cubic/line
segments, and Umkehr's border logic associates individual `PathSegment`s by
ID. Both pieces adjacent to the same physical edge must use the exact same ID.
A deterministic topology-derived ID such as `edge:<lower-cell>:<higher-cell>`
works for shared edges. Boundary edges can use
`boundary:<cell>:<direction>`; their single ownership prevents them from being
treated as internal borders.

The adapter to `@umkehr/jigsaw` is then mechanical:

```ts
const mask: PathSegment[] = [
  { type: "Line", to: piece.edges[0].start },
  ...piece.edges.flatMap((edge) =>
    edge.commands.map((command) => ({ ...command, edgeId: edge.edgeId })),
  ),
];
```

The real adapter will need to handle the empty-edge case defensively, but a
valid solved Tesselations piece always has four or six edges. Tesselations emits only
line and cubic commands, both of which are members of Umkehr's `PathSegment`
union; Umkehr's optional quadratic variant need not be copied into Tesselations.

`PieceGeometryOptions` should initially include only authored edge paths and an
optional scale:

```ts
export interface PieceGeometryOptions {
  readonly redPathData?: string;
  readonly bluePathData?: string;
  readonly sideLength?: number;
}
```

These names match the current renderer behavior: red defaults to Tesselations's
built-in path, blue defaults to a reflection of the resolved red path, and an
explicit blue path is independent. The conversion can reuse the existing path
normalization, layout, transform, and reversal code internally. It should
calculate actual cubic bounds rather than relying only on control-point bounds
if consumers use bounds for hit areas; conservative bounds are acceptable for
rendering but make looser puzzle masks.

## What should not be public

Remove all wildcard exports. In particular, keep these internal:

* grid/topology helpers and direction constants;
* tile systems, oriented tile arrays, state IDs, and edge matching;
* bitsets, compatibility tables, option normalization, RNG, and raw `search`;
* exact enumeration and variety scoring unless a separate consumer requirement
  is established;
* parsing, validation, and board-document helpers unless serialized board I/O
  is explicitly part of the library contract; and
* SVG path parsing/geometry helpers and `renderBoardSvg`.

The CLI can continue to offer validation, enumeration, variety selection, and
SVG output without making those operations library APIs. A CLI feature and a
package-root API do not need identical surfaces.

If standalone SVG rendering is known to be externally useful, it is the
strongest candidate for a later explicit subpath such as `tesselations/svg`. It
should not remain in the minimal root merely because it already exists.

## Implementation outline

1. Add public facade types plus `solveBoard` in a dedicated module. Adapt the
   internal generated `Board` into a `SolvedBoard` only after a solved result.
2. Add `piecesFromSolvedBoard` in a new piece-geometry module, reusing
   `boardTopology`, `renderLayout`, the tile system, and existing path
   transforms without exporting those dependencies.
3. Replace `src/index.ts` wildcard exports with an explicit two-function export
   list and type-only exports.
4. Add a compile-time public API test that imports every intended symbol from
   `tesselations`/`src/index` and uses `@ts-expect-error` or an export-key assertion
   for representative internals.
5. Update the README library section. Keep CLI documentation unchanged.

Focused geometry tests should cover:

* successful solve results contain no nullable cells and failure results do
  not expose `board`;
* piece counts and centers for hex, square, and acute/obtuse rhombus boards;
* every path is closed and every piece bound contains its complete curve;
* reciprocal neighbors and negated neighbor offsets;
* exactly two owners for every shared `edgeId` and one owner for every boundary
  ID;
* the two owners' shared paths coincide in opposite perimeter directions;
* multi-command custom red and blue paths retain the same ID on all commands;
* deterministic IDs and output for identical input; and
* a fixture adapter that builds `@umkehr/jigsaw` `PathSegment[]`, ideally
  checked in the Umkehr repository with `satisfies JigsawPiece` or
  `satisfies JigsawBoard`.

## Open questions

1. **Compatibility:** Are there consumers outside these two repositories using
   current root exports? If yes, removal may need a major version or deprecated
   compatibility entry point. Nothing in this repository identifies one.
    - no compatibility needed
2. **Naming:** Should the public operation be `solveBoard`, as the task says,
   or retain `generateBoard`? Exporting one name keeps the contract smaller;
   `solveBoard` better describes completing a partial board.
    - solveBoard
3. **Solve controls:** Are tile weights/count bounds and detailed solver stats
   intended product features, or should the first API expose only shape,
   dimensions, seed, partial placements, timeout, and cancellation?
    - yes let's expose that
4. **Serialization:** Must callers parse and emit versioned Tesselations board JSON?
   If so, `parseBoard`/a serializer and document types belong in an explicit
   persistence API. They are not required for the two in-memory workflows.
    - no need
5. **Geometry shape:** Does Umkehr want raw edge-oriented data, as recommended,
   or a Tesselations result already structurally identical to `JigsawPiece[]`? The
   latter makes the first integration shorter but leaks Umkehr's unusual first
   `PathSegment`-as-start-point encoding into Tesselations.
    - the recommendation is fine
6. **Coordinate normalization:** Should `PieceSet` coordinates remain in
   Tesselations's natural centered layout, or should the converter translate the
   aggregate top-left to `(0, 0)`? Returning aggregate bounds supports either,
   but choosing a canonical convention simplifies adapters and snapshots.
    - centered layout
7. **Bounds precision:** Does Umkehr require tight Bezier extrema for piece
   bounds, or are conservative control-point bounds acceptable? Its rendering
   and interaction code uses piece bounds, so tight bounds are recommended.
    - tight please
8. **Edge IDs:** Must IDs be stable across Tesselations releases/serialization, or
   only unique and reciprocal within one result? A cell-pair scheme can be made
   stable, but that stability should be promised deliberately.
    - only within a single result, not needed across results
9. **Board-level adapter:** Which Umkehr fields should the integration derive
   from `PieceSet` (`imageSize`, `surfaceSize`, `grid`, and background), and
   which should remain caller input? Tesselations should not guess image or game
   policy without an explicit requirement.
    - tesselations shouldn't literally create a JigsawBoard object, but it should return the relevant data to make creating a jigsawboard easy.
