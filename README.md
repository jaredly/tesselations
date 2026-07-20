# Tessera

TypeScript tools for validating, generating, and enumerating Tessera hex-tile
boards.

## Rules

The board is an axial `width * height` parallelogram with unconstrained exterior
edges. Each of the eight three-bit tile types may be rotated in 60-degree steps.
Adjacent edges match when their colors agree and their arrows point in the same
physical direction.

Reflections are not represented as additional states because reflecting the
complete eight-tile catalog produces states already present in the catalog,
modulo tile type and rotation.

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

Enumerate solutions as NDJSON, followed by a summary record:

```sh
npm run tessera -- enumerate --width 2 --height 2 --max-solutions 100 --seed example
```

Generation accepts `--config options.json`. Explicit CLI dimensions, seed,
timeout, and partial-board flags override the corresponding config values.

## Library

```ts
import {
  generateBoard,
  generateVariedBoard,
  validateBoard,
} from "tessera";

const result = generateBoard({
  width: 12,
  height: 8,
  seed: "example",
  partialBoard,
  tileWeights: { 0: 2, 7: 2 },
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
```

Empty or malformed placements are left blank, and edge mismatches do not stop
rendering. Shared occupied edges are drawn once using the lower cell index as
the deterministic owner. The SVG uses a `viewBox` rather than fixed pixel
dimensions.

`tileWeights` and variety scoring are preferences, not guaranteed frequencies
or uniform random sampling. Use `tileCountBounds` for hard minimum and maximum
counts.

Generation is deterministic for the same options and seed. Candidate-pool
results include `candidateBaseSeed` and `selectedSeed`; the latter reproduces
the selected board with `generateBoard`.

## Solver behavior

The dependency-free CSP engine uses 48-bit domains, precomputed compatibility,
arc consistency, minimum-remaining-values search, and deterministic random
restarts. Every emitted solution is checked by the independent validator.

The synchronous API can detect an already-aborted `AbortSignal` and checks the
signal throughout search. To deliver a new abort while a solve is running, call
the solver inside a Node worker or browser Web Worker so the controlling thread
remains responsive.

Exact enumeration streams solutions through a callback and does not retain them
by default. Symmetry deduplication is not implemented and fails explicitly when
requested.
