# Tesselations

Play with escher-style tesselations with hexagon, square, and rhombus fundamental tiles.

This package was inspired by the game "Tessera" (also "Busy Beetles") which has 6 different
"beetles" that can be joined together based on their edge (leg or head) profiles.

I took that idea and first made an algorithm to represent those beetles and their joining rules,
and then made a visual playground for trying out different edge profiles, without changing
the pairing rules of each of the tile types. (note that Tessera has only 6 of the 8 possible
tiles given the edge profile & pairing rules, while Busy Beetles has all 8).

I then extended the concept to the square and rhombus domains.

This package works in concert with tesselations-studio to enable my jigsaw puzzle game (tba)
to use beetle (or other) tesselations as the puzzle pieces.

## Setup

```sh
pnpm install
pnpm test
```

## Studio

The Draw Studio is the React/Vite `tesselations-studio` workspace package in
`draw/`. Start its Vite development server or run its tests through the root
commands:

```sh
pnpm draw
pnpm test:draw
pnpm test:draw:e2e
```

The package exports a controlled React component and a separate stylesheet:

```tsx
import { useState } from "react";
import { TesselationsStudio, type TesselationsStudioPaths } from "tesselations-studio";
import "tesselations-studio/styles.css";

const initialPaths: TesselationsStudioPaths = {
  red: "M 0 0 C .2 -.3 .8 -.3 1 0",
};

export function PathEditor() {
  const [paths, setPaths] = useState(initialPaths);
  return <TesselationsStudio value={paths} onChange={setPaths} />;
}
```

Omitting `blue` uses the reflected red path. Supplying `blue` authors it
independently; clearing the blue path removes it from the next controlled
value and returns to reflection.

## CLI

Build and generate a board:

```sh
pnpm tesselations generate --width 12 --height 8 --seed example
```

Generate a square board:

```sh
pnpm tesselations generate --shape square --width 12 --height 8 --seed example
```

Generate a 72.5-degree rhombus board:

```sh
pnpm tesselations generate --shape rhombus --rhombus-angle 72.5 \
  --width 12 --height 8 --seed example
```

Generate several candidates and return the highest-scoring one:

```sh
pnpm tesselations generate --width 20 --height 20 --seed example --candidates 10
```

Complete a partial board:

```sh
pnpm tesselations generate --width 12 --height 8 --partial partial-board.json
```

Validate serialized board JSON:

```sh
pnpm tesselations validate board.json --require-complete
```

Render a generated or validated board with SVG path data exported by the draw
studio:

```sh
pnpm tesselations generate --width 12 --height 8 \
  --svg board.svg --path red.path --blue-path blue.path
```

Each path file contains path `d` data, not a complete `<svg>` or `<path>`
element. `--path` selects the red path and `--blue-path` selects the blue path;
both require `--svg`. The blue option may be used without `--path`, in which
case red remains built in. Omitting blue reflects the selected red path.
SVG borders are thin and black by default; pass `--color-borders` to render
red and blue border strokes instead. The flag requires `--svg`.

Enumerate solutions as NDJSON, followed by a summary record:

```sh
pnpm tesselations enumerate --width 2 --height 2 --max-solutions 100 --seed example
```

Generation accepts `--config options.json`. Explicit CLI dimensions, seed,
timeout, partial-board, and shape flags override the corresponding config
values. Shape is `hex`, `square`, or `rhombus` and defaults to `hex`. Explicit
`--rhombus-angle` overrides config `rhombusAngleDegrees`; the rhombus default is
60 degrees. Angles must be finite and strictly between 0 and 180 degrees.

Board documents include a `shape` field. For backward compatibility, input
documents without `shape` are interpreted as hex boards; newly emitted
documents always include the resolved shape. Rhombus documents also include
their resolved `rhombusAngleDegrees`; the field is invalid for other shapes.
Schema-version-1 documents use the current staggered region semantics; the
former parallelogram interpretation is not retained as a compatibility mode.

## Library

```ts
import {
  piecesFromSolvedBoard,
  solveBoard,
} from "tesselations";

const result = solveBoard({
  shape: "rhombus",
  rhombusAngleDegrees: 72.5,
  width: 12,
  height: 8,
  seed: "example",
  partialBoard,
  tileWeights: { 0: 2, 1: 2 },
  tileCountBounds: {
    0: { min: 4, max: 20 },
  },
});

if (result.status === "solved") {
  const pieceSet = piecesFromSolvedBoard(result.board, {
    redPathData: "M 0 0 C .25 -.5 .75 -.5 1 0",
    bluePathData: "M 0 0 C .25 .35 .75 .6 1 0",
  });
  console.log(pieceSet.pieces.length, pieceSet.bounds);
}
```

`solveBoard` returns a discriminated result. A `"solved"` result always has a
complete, non-null board; timeout, cancellation, unsatisfiable, and search-limit
results do not have a `board` property. Solving is deterministic for the same
options, seed, and current topology.

Use `partialBoard` or `fixed` to complete an existing layout:

```ts
const result = solveBoard({
  width: 2,
  height: 1,
  seed: "partial-example",
  partialBoard: {
    width: 2,
    height: 1,
    cells: [{ tileType: 0, rotation: 0 }, null],
  },
});
```

Custom piece path data accepts one continuous open SVG subpath made from
absolute or relative `M`, `L`, `Q`, and `C` commands. Its distinct endpoints
are normalized onto each tile edge, matching the draw studio's `(0,0)` to
`(1,0)` export format.

`redPathData` selects red edge geometry and `bluePathData` selects independently
authored blue geometry. If `bluePathData` is omitted, blue edges use reflected
red geometry. An optional positive `sideLength` scales the complete result.

Piece centers remain in Tesselations's natural centered coordinate system. Edge
points and piece bounds are local to their piece center; `PieceSet.bounds` is
the tight aggregate bound in the shared coordinate system. Translate every
center by `(-bounds.left, -bounds.top)` when a consumer needs a positive image
origin.

Each `PieceEdge` contains ordered `Line` or `Cubic` commands plus color, sign,
direction, neighbor, and `edgeId` metadata. Both owners of a shared physical
edge receive the same ID within one result. IDs are not stable identifiers
across separate calls or releases.

An `@umkehr/jigsaw` mask can be created without coupling Tesselations to that
package:

```ts
import type { PathSegment } from "@umkehr/jigsaw";

const piece = pieceSet.pieces[0];
if (piece === undefined) throw new Error("Expected at least one piece");
const mask: PathSegment[] = [
  { type: "Line", to: piece.edges[0].start },
  ...piece.edges.flatMap((edge) =>
    edge.commands.map((command) => ({
      ...command,
      edgeId: edge.edgeId,
    })),
  ),
];
```

`PieceSet` also supplies columns, rows, aggregate bounds, placement metadata,
centers, tight local bounds, and reciprocal neighbor offsets. A Jigsaw adapter
can derive `pieceCount`, `grid`, translated image/surface dimensions, pieces,
and neighbors from those fields while choosing its own image, background, and
surface policy.

Omitting `shape` when solving selects hex. Square placements use tile types
`0..3` and rotations `0..3`; rhombus placements use types `0..1` and rotations
`0..1`; hex placements use tile types `0..7` and rotations `0..5`. Tile weights
are preferences rather than guaranteed frequencies; use `tileCountBounds` for
hard minimum and maximum counts.

## Solver behavior

The dependency-free CSP engine uses bigint domains (48 hex states, 16 square
states, or 4 rhombus states), precomputed compatibility, arc consistency,
minimum-remaining-values search, and deterministic random restarts. Every
emitted solution is checked by the independent validator.

The synchronous API can detect an already-aborted `AbortSignal` and checks the
signal throughout search. To deliver a new abort while a solve is running, call
the solver inside a Node worker or browser Web Worker so the controlling thread
remains responsive.

Exact enumeration streams solutions through a callback and does not retain them
by default. Symmetry deduplication is not implemented and fails explicitly when
requested.
