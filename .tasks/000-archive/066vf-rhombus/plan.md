# Square tile support implementation plan

## Goal

Add square tiles as a first-class alternative to the existing hex tiles across
the complete library and CLI workflow and in the Draw Studio.

The completed feature must support:

* generating, enumerating, validating, scoring, and SVG-rendering square boards;
* square partial boards and the existing generation constraints;
* selecting squares with `--shape square` or config JSON;
* self-describing square board JSON while treating a missing `shape` as hex;
* editing one fundamental path and previewing it on either hexes or squares in
  the Studio; and
* all existing hex behavior, with hex remaining the default.

Keep the implementation dependency-free. The CSP algorithm and fundamental
path transforms are reusable; parameterize them with a selected tile system
rather than creating parallel square solvers or renderers.

## Settled behavior

The inline research answers establish this contract:

* `shape` is `"hex"` or `"square"`; omitted shape means `"hex"`.
* Library generation and CLI generation/enumeration default to hex.
* `A B C D` are consecutive clockwise square vertices.
* Square type bits are `s0 = AB/AD` and `s1 = BC/DC`.
* In clockwise stored edge order `[AB, BC, CD, DA]`, square base labels are
  `[red s0, red s1, blue -s1, blue -s0]`.
* Square types are `0..3`, rotations are `0..3`, and there are 16 oriented
  states. Reflections are not additional states.
* Square SVG fills reuse palette entries 0 through 3.
* Variety scoring is normalized for the selected shape rather than comparing
  raw hex and square magnitudes.
* Studio shape selection is not persisted; it starts in hex mode each load.
* Studio path data and edit history survive a shape switch.
* The Studio uses its current hex drawing guide in hex mode and a square
  diamond in square mode. With editor endpoints `A=(40,210)` and `B=(280,210)`,
  the square's other guide vertices are `(160,90)` and `(160,330)`, forming
  45/45/90 triangles above and below the baseline.

## Shared invariants

1. A board's resolved shape determines its directions, neighbors, tile ranges,
   rotations, state IDs, compatibility tables, metrics, and rendered geometry.
2. Missing shape resolves to hex at every public boundary. Newly serialized
   boards include the resolved shape explicitly.
3. Square boards must explicitly carry `shape: "square"`; they must never be
   inferred from placement ranges.
4. A partial board must resolve to the same shape as its generation request.
5. State IDs are local to a shape and stable: `tileType * rotationCount +
   rotation` (hex `0..47`, square `0..15`).
6. Matching remains color equality plus opposite stored signs, because adjacent
   polygons traverse a shared physical edge in opposite directions.
7. Selected system data is passed per call. No mutable global shape selection
   may affect concurrent or interleaved library calls.
8. The same normalized Studio path is used for both preview shapes; switching
   shape does not transform or reset path data.

## Target structure

Exact filenames may follow the surrounding code, but aim for these ownership
boundaries:

```text
src/model/
  shape.ts              Shape type, resolution, and selected-system lookup
  tile-system.ts        Shared system/catalog interfaces and helpers
  hex-grid.ts           Existing hex topology, retained compatibility exports
  square-grid.ts        Square directions and row-major neighbors
  tile.ts               Existing hex API plus shape-aware catalog dispatch
  board.ts              Optional shape input and explicit serialized shape
src/solver/
  bitset.ts             State-count-agnostic bigint helpers
  compatibility.ts      Per-system compatibility tables
  constraints.ts        Shape-aware option normalization
  csp-solver.ts         Consume the normalized selected system
src/svg/
  geometry.ts           Shape-aware layout plus shared path transforms
  render-board.ts       Dispatch layout/catalog from board shape
draw/
  geometry.js           Hex and square preview-system definitions
  app.js                Shape state, control, guide, and gallery rebuilding
  index.html            Hex/Square segmented control and mutable guide
  styles.css            Shape-control layout using existing control styles
```

Do not force a broad arbitrary-polygon plugin API. Two immutable named systems
behind a small shared interface are sufficient.

## Phase 1: Introduce shape, topology, and catalogs

### 1.1 Define shape resolution

Add `TileShape = "hex" | "square"` and a strict resolver that:

* returns `"hex"` for `undefined`;
* accepts exactly `"hex"` and `"square"`; and
* rejects all other runtime values with a clear error.

Allow `shape?: TileShape` on public board/generation inputs so existing board
literals continue to compile. Add a helper such as `boardShape(board)` and use
it at every shape-sensitive boundary rather than scattering `?? "hex"`.

Update `BoardDocument` and `boardDocument()` so newly emitted documents always
contain explicit `shape`. Keep `schemaVersion: 1`; `parseBoard()` accepts a
missing shape as legacy hex and returns a normalized board with explicit shape.

### 1.2 Add square grid topology

Implement and test square directions in clockwise edge order:

```text
0 = north (AB)
1 = east  (BC)
2 = south (CD)
3 = west  (DA)
```

Use deltas `[(0,-1), (1,0), (0,1), (-1,0)]`, opposites `(d + 2) % 4`, and
forward directions `[1,2]` (east and south). Retain row-major coordinates and
indexing. Test every interior neighbor, every boundary, opposites, and that the
forward set visits each adjacency exactly once.

### 1.3 Add immutable tile-system records

Define a selected-system record containing at least:

* shape, directions, forward directions, and neighbor/opposite functions;
* tile types, rotations, and their counts;
* oriented tiles and state count;
* state-ID calculation and runtime placement validation; and
* the all-states mask or enough data to derive it.

Move the current hex constants/catalog behind `hexSystem` without changing
their values. Add `squareSystem` with four types and rotations and these base
edges:

| Type | AB | BC | CD | DA |
|---|---|---|---|---|
| 0 | red - | red - | blue + | blue + |
| 1 | red + | red - | blue + | blue - |
| 2 | red - | red + | blue - | blue + |
| 3 | red + | red + | blue - | blue - |

Preserve existing hex-focused exports (`TILE_TYPES`, `ROTATIONS`,
`ORIENTED_TILES`, `orientedTile`, and grid helpers) as compatibility wrappers.
Shape-aware code must call the selected system rather than those wrappers.

### 1.4 Make placement validation shape-aware

Retain the existing `Placement` representation with numeric `tileType` and
`rotation`, but validate it against the selected catalog. The existing
`isPlacement()` may remain a legacy hex-default wrapper; add/use a system-aware
guard internally. Invalid-placement messages must report the ranges appropriate
to the board shape.

### Phase 1 tests and acceptance

* Existing hex topology and all 48 catalog states are unchanged.
* The four square base arrays match the table exactly.
* Four rotations of each square type produce 16 stable states.
* Square rotation cycles after four turns and no reflections are generated.
* Missing board shape parses as hex; explicit square parses as square; invalid
  shapes fail.
* `boardDocument()` emits explicit `shape` for legacy and square inputs.
* Square placement validation rejects type 4 and rotation 4 while hex still
  accepts its existing ranges.

## Phase 2: Generalize validation and the CSP engine

### 2.1 Make bigint domains state-count-agnostic

Rename/remove the 48-specific assumptions in `src/solver/bitset.ts`:

* derive `allStatesMask(stateCount)` for the selected catalog;
* make popcount and state iteration operate within a supplied mask/count; and
* retain `bigint` state masks and singleton detection.

Do not maintain separate 48-bit and 16-bit solver implementations.

### 2.2 Precompute per-system compatibility

Build immutable compatibility tables for each tile system from its directions,
opposite function, catalog, and the shared `edgesMatch()` rule. Likewise build
type masks per selected catalog. A lookup may cache by the two known system
objects, but must not depend on a mutable current-shape global.

Test all square directions and states against direct edge comparison, while
retaining existing hex compatibility expectations.

### 2.3 Normalize shape-aware generation options

Add optional `shape` to `GenerateOptions` and required resolved shape/system to
`NormalizedOptions`. Derive from the selected system:

* allowed tile and rotation validation;
* initial all-state domains;
* state IDs for fixed and partial placements;
* tile weight and count-bound array lengths; and
* all related error messages.

Resolve omitted request shape to hex. Reject a partial board whose resolved
shape differs from the request, even when dimensions match. Generated boards
must carry explicit shape.

### 2.4 Pass the system through search

Update propagation, MRV, state ordering, count-bound enforcement, domain-to-
board conversion, and the final independent validation call to consume the
normalized selected system. Replace hard-coded counts of 8, the factor 6,
global catalogs, directions, and hex neighbor lookup.

Keep restart, timeout, cancellation, deterministic random ordering, mutation
trail, and enumeration callback behavior unchanged.

### 2.5 Generalize the validator

Resolve the board shape once, validate placements against that catalog, and
inspect the system's forward directions and neighbor function. Keep the current
handling of empty cells, `requireComplete`, dimensions, localized mismatch
issues, and exactly-once adjacency checking.

The issue direction can be a numeric direction valid for the selected shape;
avoid forcing square directions through the old six-value hex type.

### Phase 2 tests and acceptance

* Existing generation, enumeration, constraint, timeout, and validation tests
  remain green for default hex calls.
* Seeded square generation returns a complete explicitly square board and is
  deterministic for the same options.
* Every generated square board passes independent complete validation.
* Square enumeration reports correct limits/counts and emits only square boards.
* Square fixed cells, partial boards, allowed types/rotations, weights, and
  count bounds work; invalid square values fail clearly.
* Cross-shape partial boards are rejected.
* A known square mismatch produces one localized issue for its shared edge.
* Interleaved hex and square calls cannot contaminate one another's catalogs or
  compatibility masks.

## Phase 3: Normalize variety metrics and scoring

### 3.1 Make metric collection topology-aware

Update `calculateVarietyMetrics()` to use the selected system for type and
rotation buckets, forward adjacencies, axes, neighbors, and state IDs in
neighborhood signatures. Square output has four type buckets and four rotation
buckets; hex output retains eight and six.

Keep the existing raw metric fields for observability and compatibility. Add
the denominators or normalized component record needed by scoring rather than
changing a field named `equalTileNeighborPairs` from a count into a ratio.

### 3.2 Define normalized score components

Normalize each default score input to a shape-independent range:

* tile entropy: divide by `log2(tileTypeCount)`;
* rotation entropy: divide by `log2(rotationCount)`;
* equal-type neighbor pairs: divide by the number of evaluated occupied shared
  adjacencies;
* maximum axis run: divide by the longest available axis line in that board;
* repeated neighborhoods: divide by the number of evaluated cells; and
* target-frequency error: divide its L1 distance by 2.

Use 0 when a denominator is 0. Store enough normalization context in the
metrics result for `scoreVariety(metrics)` to remain a pure function. Continue
to expose raw counts alongside normalized components.

Validate target frequency arrays against the selected tile count: eight values
for hex and four for square. Apply the existing weights to normalized
components. Document that this intentionally changes candidate ranking for hex
as well as enabling comparable square scoring.

### Phase 3 tests and acceptance

* Raw hex count/bucket behavior remains correct.
* Square metrics use four type/rotation buckets and two grid axes.
* Every normalized component is finite and in `[0,1]` for valid boards.
* Ideal uniform distributions reach normalized entropy 1 for either shape.
* Empty/partial boards do not divide by zero.
* Four- and eight-entry target arrays are accepted only for the matching shape.
* Candidate generation is deterministic under the new normalized scoring.

## Phase 4: Render square boards as SVG

### 4.1 Add shape-aware render layouts

Separate polygon/grid layout from the shared path transform. A render layout
must provide directions, local vertices, cell centers, edge endpoints, and
board bounds for its shape.

For square side length `S = nativePathLength`, use SVG-coordinate vertices:

```text
A = (-S/2, -S/2)   B = ( S/2, -S/2)
D = (-S/2,  S/2)   C = ( S/2,  S/2)
```

and centers `(q*S, r*S)`. Verify each direction's edge midpoint points toward
the neighbor delta. Retain current flat-top hex output and coordinate values.

Remove the hex `Direction` dependency from helpers that only need arbitrary
edge endpoints. Preserve red/blue reflection, sign reversal, bounds transforms,
path normalization, and deterministic matrix formatting.

### 4.2 Dispatch rendering from board shape

Resolve shape at the start of `renderBoardSvg()` and use the selected catalog
and layout for:

* placement validation and oriented labels;
* side iteration and closed fill construction;
* cell placement and board bounds;
* neighbor lookup and shared-edge ownership; and
* edge metadata.

Square tiles emit four contour sides and four outline uses for a `1x1` tile.
Reuse fill palette entries 0 through 3. Continue drawing fills below outlines,
leaving malformed/empty cells blank, rendering rule-invalid geometry, and
letting the lower cell index own a shared occupied edge.

If custom renderer path options from task `066vd-custom` are present when this
work begins, keep path selection orthogonal to shape selection: one resolved
path geometry is transformed through the selected layout. Do not regress
custom-path fills or view-box bounds.

### Phase 4 tests and acceptance

* Existing default hex SVG snapshot and geometry tests remain unchanged unless
  an explicit serialized shape metadata addition requires an intentional update.
* A square `1x1` tile emits one four-sided fill and four outline uses.
* Two adjacent occupied squares emit seven uses, with deterministic ownership.
* All 16 square states render metadata matching their catalog labels.
* Empty, malformed, and mismatched square boards retain current renderer
  semantics.
* Square view boxes contain the polygon and all transformed path bounds,
  including extreme custom paths if supported.
* Square grid cells share identical physical edge endpoints without gaps.

## Phase 5: Expose full CLI and public API support

### 5.1 Parse shape from CLI and config

Support:

```text
tesselations generate --shape square --width <n> --height <n> ...
tesselations enumerate --shape square --width <n> --height <n> ...
tesselations validate <board.json> ...
```

Add a strict string flag helper or equivalent validation. Generation and
enumeration resolve shape in this precedence order:

1. explicit `--shape`;
2. config `shape`;
3. default `hex`.

Validation reads shape from the board document and does not accept an override.
Include resolved shape in generation `settings`, generated board documents, and
enumerated solution boards. Partial input must still match the selected shape.

All existing modifiers, including candidates, SVG output, and custom paths if
implemented, must compose with `--shape square`.

### 5.2 Preserve and document library compatibility

Export the new shape/system-facing public types and square functionality from
`src/index.ts` without exposing solver-internal caches or renderer matrices.
Existing calls with omitted shape continue to mean hex:

```ts
generateBoard({ width, height });                 // hex
generateBoard({ shape: "square", width, height });
renderBoardSvg(legacyBoardWithoutShape);           // hex
```

Update README rules, CLI examples, board JSON description, library examples,
tile ranges, and SVG behavior for both shapes. State explicitly that serialized
missing shape is legacy hex and reflections are not represented.

### 5.3 Add CLI integration coverage

Test:

* default generation still emits a hex board;
* explicit square generation and enumeration;
* config square selection and CLI-over-config precedence;
* invalid/bare shape flags;
* square partial-board success and cross-shape rejection;
* square validation success and failure from JSON;
* legacy shape-less validation as hex;
* square candidate metrics and four-entry target frequencies; and
* square `--svg` output, including `--path` composition if available.

### Phase 5 acceptance criteria

* CLI JSON stdout and exit-code conventions remain unchanged apart from
  additive shape data and shape-specific metric lengths.
* Every single-board CLI workflow can render square SVG.
* Help and README accurately describe shape selection and defaults.
* Strict TypeScript declaration generation succeeds for existing and new calls.

## Phase 6: Add square mode to Draw Studio

### 6.1 Define browser preview systems

Refactor `draw/geometry.js` so preview geometry is selected from immutable hex
and square records rather than global `HEX_VERTICES` plus an eight-type
`tileEdges()` implementation. Each record supplies vertices, type count, and
base-edge labels. Reuse the existing generic `edgeMatrix()`.

Parameterize `previewViewBox()` by preview system. Its initial polygon bounds,
type loop, side loop, and transformed path controls must all use the selected
record. Keep default parameters compatible with existing hex unit tests where
practical.

### 6.2 Add shape state and segmented control

Add a `Hex`/`Square` segmented control separate from the Path/Draw editing
control. Initialize `state.shape` to `"hex"`; do not use local storage or other
persistence.

On shape change:

* keep nodes/raw points, active edit mode, normalized path data, and undo/redo
  history;
* safely finish/cancel any active pointer interaction before rebuilding;
* clear the preview DOM and reset `previewSources`/`previewSvgs` so detached
  previews are not updated;
* create eight hex previews or four square previews at rotation 0;
* update preview view boxes immediately; and
* update pressed states and relevant accessible labels.

Do not record shape selection in path undo history.

### 6.3 Switch the editor guide

Give the existing guide path a stable DOM reference and update its `d` value:

```text
hex:    M 40 210 L 160 2.153903 L 280 210 L 160 417.846097 Z
square: M 40 210 L 160 90       L 280 210 L 160 330        Z
```

The guide remains non-interactive and does not constrain path handles or
freehand input. The A/B baseline and normalized export remain unchanged.

### 6.4 Studio tests and browser verification

Extend `draw/geometry.test.js` with:

* the exact four square label arrays;
* square vertices and side directions;
* square edge transforms for both colors and signs;
* finite conservative square preview bounds; and
* hex regression coverage through the new system interface.

Run the Studio and verify in a real browser at desktop and mobile widths:

1. Default load shows eight hex previews and the current hex guide.
2. Square selection shows four previews and the square diamond guide.
3. Repeated switching does not duplicate or update detached previews.
4. A path edited/imported in either shape remains byte-for-byte identical after
   switching.
5. Path and Draw modes, undo/redo, delete, clear, import, and copy still work.
6. Tall and wide paths are not clipped in either preview shape.
7. Controls, captions, and preview tiles do not overlap at narrow widths.

### Phase 6 acceptance criteria

* Shape switching is immediate, accessible, and does not reset editor work.
* Hex remains the default after every reload.
* Square previews exactly implement the production square type convention.
* The Studio has no duplicated shape state in path serialization.

## Phase 7: End-to-end verification

Run the complete automated suites:

```sh
npm test
npm run test:draw
```

Then run CLI smoke tests for both shapes with fixed seeds:

```sh
npm run tesselations -- generate --shape hex --width 3 --height 2 --seed shape-smoke --svg /tmp/tesselations-hex.svg
npm run tesselations -- generate --shape square --width 3 --height 2 --seed shape-smoke --svg /tmp/tesselations-square.svg
npm run tesselations -- enumerate --shape square --width 2 --height 2 --max-solutions 5 --seed shape-enumerate
```

Validate the generated board JSON through the CLI and confirm:

* both documents carry explicit shape;
* the hex and square outputs pass complete validation;
* square metrics contain four type and rotation buckets plus finite normalized
  score components;
* the SVGs are visibly the selected shapes and are not clipped; and
* repeated commands with the same seed are deterministic.

Start the Draw Studio, complete the browser verification in Phase 6, and retain
screenshots only as task artifacts if the repository's normal workflow calls
for them. Do not commit temporary SVGs, generated JSON, or browser screenshots.

## Completion criteria

The task is complete when square is a coherent board shape across the data
model, solver, validator, variety scoring, renderer, CLI, public API, and Draw
Studio; all existing hex workflows remain supported by default; both automated
suites pass; and browser/CLI smoke verification confirms the two systems do not
leak state or semantics into one another.
