# Tessera

TypeScript tools for validating, generating, and enumerating Tessera hex- and
square-tile boards.

## Rules

Hex boards are axial `width * height` parallelograms with unconstrained exterior
edges. Each of their eight three-bit tile types may be rotated in 60-degree
steps. Square boards are orthogonal `width * height` grids with four two-bit
tile types and 90-degree rotations. Adjacent edges match when their colors
agree and their arrows point in the same physical direction.

Reflections are not represented as additional states because they are redundant
with the complete catalogs modulo tile type and rotation.

Board dimensions are currently capped at `20 x 20`.

## Setup

```sh
npm install
npm test
```

## CLI

Build and generate a board:

```sh
npm run tessera -- generate --width 12 --height 8 --seed example
```

Generate a square board:

```sh
npm run tessera -- generate --shape square --width 12 --height 8 --seed example
```

Generate several candidates and return the highest-scoring one:

```sh
npm run tessera -- generate --width 20 --height 20 --seed example --candidates 10
```

Complete a partial board:

```sh
npm run tessera -- generate --width 12 --height 8 --partial partial-board.json
```

Validate serialized board JSON:

```sh
npm run tessera -- validate board.json --require-complete
```

Render a generated or validated board with SVG path data exported by the draw
studio:

```sh
npm run tessera -- generate --width 12 --height 8 \
  --svg board.svg --path red.path --blue-path blue.path
```

Each path file contains path `d` data, not a complete `<svg>` or `<path>`
element. `--path` selects the red path and `--blue-path` selects the blue path;
both require `--svg`. The blue option may be used without `--path`, in which
case red remains built in. Omitting blue reflects the selected red path.

Enumerate solutions as NDJSON, followed by a summary record:

```sh
npm run tessera -- enumerate --width 2 --height 2 --max-solutions 100 --seed example
```

Generation accepts `--config options.json`. Explicit CLI dimensions, seed,
timeout, partial-board, and shape flags override the corresponding config
values. Shape is `hex` or `square` and defaults to `hex`.

Board documents include a `shape` field. For backward compatibility, input
documents without `shape` are interpreted as hex boards; newly emitted
documents always include the resolved shape.

## Library

```ts
import {
  generateBoard,
  generateVariedBoard,
  validateBoard,
} from "tessera";

const result = generateBoard({
  shape: "square",
  width: 12,
  height: 8,
  seed: "example",
  partialBoard,
  tileWeights: { 0: 2, 3: 2 },
  tileCountBounds: {
    0: { min: 4, max: 20 },
  },
});

if (result.board !== undefined) {
  validateBoard(result.board, { requireComplete: true });
}

const varied = generateVariedBoard({
  width: 12,
  height: 8,
  seed: "example-pool",
  candidateCount: 10,
  targetTileFrequencies: [1, 1, 1, 1, 1, 1, 1, 1],
});
```

Render any board as a standalone, responsive SVG string:

```ts
import { renderBoardSvg } from "tessera";

const svg = renderBoardSvg(board);

const customSvg = renderBoardSvg(board, {
  pathData: "M 0 0 C .25 -.5 .75 -.5 1 0",
  bluePathData: "M 0 0 C .25 .35 .75 .6 1 0",
});
```

Empty or malformed placements are left blank, and edge mismatches do not stop
rendering. Shared occupied edges are drawn once using the lower cell index as
the deterministic owner. The SVG uses a `viewBox` rather than fixed pixel
dimensions.

Omitting `shape` in library generation options or a board object retains the
legacy hex behavior. Square placements use tile types `0..3` and rotations
`0..3`; hex placements use tile types `0..7` and rotations `0..5`.

Custom renderer path data accepts one continuous open SVG subpath made from
absolute or relative `M`, `L`, `Q`, and `C` commands. Its distinct endpoints
are normalized onto each tile edge, matching the draw studio's `(0,0)` to
`(1,0)` export format.

`pathData` selects red edge geometry and `bluePathData` selects independently
authored blue geometry. If `bluePathData` is omitted, blue edges use the
resolved red path reflected across its baseline.

`tileWeights` and variety scoring are preferences, not guaranteed frequencies
or uniform random sampling. Use `tileCountBounds` for hard minimum and maximum
counts.

Generation is deterministic for the same options and seed. Candidate-pool
results include `candidateBaseSeed` and `selectedSeed`; the latter reproduces
the selected board with `generateBoard`.

## Solver behavior

The dependency-free CSP engine uses bigint domains (48 hex states or 16 square
states), precomputed compatibility, arc consistency, minimum-remaining-values
search, and deterministic random restarts. Every emitted solution is checked by
the independent validator.

The synchronous API can detect an already-aborted `AbortSignal` and checks the
signal throughout search. To deliver a new abort while a solve is running, call
the solver inside a Node worker or browser Web Worker so the controlling thread
remains responsive.

Exact enumeration streams solutions through a callback and does not retain them
by default. Symmetry deduplication is not implemented and fails explicitly when
requested.
