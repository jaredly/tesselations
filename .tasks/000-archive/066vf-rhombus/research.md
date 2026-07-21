# Square tile support research

## Summary

Supporting squares is a topology change, not only a preview-shape change. The
current CLI's generation, enumeration, validation, metrics, JSON model, and SVG
renderer all assume a six-direction hex grid and an eight-type/six-rotation tile
catalog. The Draw Studio independently duplicates the same hex catalog and
preview geometry.

Assuming `A B C D` are consecutive clockwise vertices, the square system has
four base tile types (two independent direction bits), four rotations, and 16
oriented states. In clockwise edge order `[AB, BC, CD, DA]`, its canonical
labels should be:

```text
[red s0, red s1, blue -s1, blue -s0]
```

The minus signs are important. The brief describes the blue edges as `DC` and
`AD`, but the renderer and model enumerate a polygon perimeter consistently, so
those same sides are traversed as `CD` and `DA`. Thus a paired `BC`/`DC` arrow
and a paired `AB`/`AD` arrow have opposite signs when stored in clockwise edge
order. This is the direct four-edge analogue of the existing hex formula.

The recommended implementation is to introduce a small, explicit topology and
tile-catalog abstraction selected by a board `shape` (or `topology`) field. Keep
hex as the default for existing API calls and legacy JSON, add `--shape square`
to generation/enumeration, and serialize the chosen shape into new board
documents. Validation and rendering should obtain shape from the board itself;
they must not require a separate flag that can disagree with the document.

## Square model

Use these square vertices in SVG coordinates, where positive Y points down:

```text
A = (-S/2, -S/2)   B = ( S/2, -S/2)
D = (-S/2,  S/2)   C = ( S/2,  S/2)
```

Clockwise directions are therefore `AB`, `BC`, `CD`, and `DA`. Their grid
deltas are `[north, east, south, west]`, opposites are `(d + 2) % 4`, and east
plus south are convenient forward directions for inspecting each shared edge
once. Cell centers are simply `(q * S, r * S)`.

Let `s0` encode the paired arrows on `AB`/`AD` and `s1` encode `BC`/`DC`.
Reading the two bits the same way the hex catalog does gives:

| Type | AB | BC | CD | DA |
|---|---|---|---|---|
| 0 | red - | red - | blue + | blue + |
| 1 | red + | red - | blue + | blue - |
| 2 | red - | red + | blue - | blue + |
| 3 | red + | red + | blue - | blue - |

There are four 90-degree rotations, producing 16 catalog states. The existing
matching rule remains correct: two coincident edges match when colors agree and
stored signs are opposite. Neighboring polygons traverse their common edge in
opposite physical directions, so opposite stored signs represent arrows that
point in the same physical direction.

## Current hex assumptions

The relevant dependencies are distributed across the package:

* `src/model/hex-grid.ts` owns the six directions, axial deltas, opposite-edge
  calculation, coordinates, and neighbor lookup.
* `src/model/tile.ts` fixes tile types to `0..7`, rotations to `0..5`, six-edge
  tuples, the eight-type bit formula, `stateId = tileType * 6 + rotation`, and
  the global 48-state catalog.
* `src/model/board.ts` has no topology discriminator. A `width * height` cell
  array is therefore implicitly an axial hex parallelogram.
* `src/solver/bitset.ts`, `compatibility.ts`, `constraints.ts`, and
  `csp-solver.ts` import the global 48-state catalog. Counts of 8, the factor 6,
  `popcount48`, compatibility tables, type masks, and validation of allowed
  types/rotations are all fixed to hex.
* `src/validate/validate-board.ts` checks three hex forward directions and emits
  hex-specific placement ranges.
* `src/variety/metrics.ts` assumes eight type buckets, six rotation buckets,
  three axes, a hex `stateId`, and three forward neighbor directions. Target
  frequency arrays are required to contain eight values.
* `src/svg/geometry.ts` calculates axial centers and hex vertices. The renderer
  imports these functions and the hex directions directly.
* `src/svg/render-board.ts` uses eight fill colors, six sides, and hex adjacency
  for shared-edge ownership. The path transform itself is polygon-agnostic once
  given edge endpoints.
* `src/cli/tesselations.ts` has no shape option. `generate` and `enumerate` create hex
  boards; `validate` can only interpret input as hex; SVG output follows that
  same implicit interpretation.
* The public exports and README describe only hex boards, so adding squares is
  also a public API and documented-data-format change.

The CSP algorithm itself does not depend on hex geometry. Its domains,
propagation, MRV selection, count constraints, retries, and callbacks can all
be reused once they consume a selected catalog/topology instead of module-level
hex constants. `bigint` domains work unchanged for both 48 and 16 states.

## Recommended production design

### Make boards self-describing

Add a discriminant. A union can keep source compatibility while making every
square board explicit:

```ts
type TileShape = "hex" | "square";

interface BoardData {
  readonly width: number;
  readonly height: number;
  readonly cells: readonly (Placement | null)[];
}

type Board =
  | (BoardData & { readonly shape?: "hex" }) // omitted only for legacy hex
  | (BoardData & { readonly shape: "square" });
```

Generation options should also make `shape` optional and default it to
`"hex"`. The example treats a missing serialized shape as legacy hex; a schema
version bump is an alternative decision below. Every newly generated board and
CLI result should include the resolved shape so output is never ambiguous going
forward. Internally, normalize immediately to a required shape. A partial board
must have the same resolved shape as its generation request.

`validateBoard(board)`, `calculateVarietyMetrics(board)`, and
`renderBoardSvg(board)` should dispatch from `board.shape`. A CLI `validate
--shape` override is undesirable because the same JSON could then mean two
different boards depending on invocation.

### Separate catalog and topology from algorithms

Introduce resolved definitions along these lines (exact names are flexible):

```ts
interface TileSystem {
  readonly shape: TileShape;
  readonly directions: readonly number[];
  readonly forwardDirections: readonly number[];
  readonly tileTypes: readonly number[];
  readonly rotations: readonly number[];
  readonly orientedTiles: readonly OrientedTile[];
  opposite(direction: number): number;
  neighborIndex(width: number, height: number, index: number, direction: number): number | null;
}
```

Keep `hexSystem` and `squareSystem` immutable and precompute compatibility and
type masks once for each system. Passing the resolved system through normalized
solver options keeps simultaneous hex and square calls safe; changing global
catalog variables per request would make library use order-dependent.

The domain helpers should become state-count-agnostic (`popcount` rather than
`popcount48`) and accept or mask against the chosen system's all-states mask.
Array sizes, state IDs, placement guards, type weights, count bounds, and error
messages must derive from the selected catalog. A discriminated placement type
can preserve narrow TypeScript ranges, but generic numeric placement fields
validated against the selected system may be substantially simpler.

This can remain a focused refactor: the solver does not need a generalized
arbitrary-polygon plugin API. Two named, tested system records are enough.

### CLI behavior

Recommended command forms are:

```text
tesselations generate --shape square --width <n> --height <n> ...
tesselations enumerate --shape square --width <n> --height <n> ...
tesselations validate <board.json> ...
```

`--shape` should default to `hex` for generation and enumeration. The config
file should accept the same `shape` property, with an explicit CLI flag taking
precedence as other generation flags do. Generated JSON settings and board
documents should report the resolved shape. Validate reads it from the board,
using the decided legacy fallback for documents without it.

All current CLI features should follow the selected system: partial boards,
allowed types/rotations, weights, hard count bounds, candidate selection,
metrics, validation, enumeration, and optional SVG output. Treating "CLI
support" as only an SVG switch would leave square boards impossible to produce
or verify.

### SVG rendering

Generalize the renderer's layout record to provide vertices, cell centers, and
direction data for the selected shape. Square side length should remain the
fundamental path's native baseline length, matching the current hex convention.
The existing `edgePathTransform()` color reflection and sign reversal can be
reused without modification because it maps a source baseline to arbitrary
edge endpoints.

The fill construction also remains valid: transform a forward or reversed
open path for each perimeter side and serialize the four paths as one closed
contour. Board bounds, custom-path bounds if that work lands, and shared-edge
deduplication must use the selected topology. Square fills need four colors;
reusing the first four existing tile colors is the least surprising default,
subject to the palette question below.

## Draw Studio

The editor path format is already shape-independent: it normalizes one
fundamental edge path to `(0,0) -> (1,0)`, and `edgeMatrix()` can place it on any
line segment. Path editing, freehand drawing, history, and import/export do not
need separate square implementations.

Add a `Hex`/`Square` segmented shape control distinct from the existing
`Path`/`Draw` editing-mode control. Shape selection should change only the tile
gallery and persist the current edited path. For square mode the gallery shows
types `0..3`, rotation 0, using the four vertices and label table above. The
heading/accessibility labels should reflect the selected shape where useful.

Refactor the duplicated browser geometry into small `hexPreviewSystem` and
`squarePreviewSystem` records containing vertices, type count, and `tileEdges`.
Then parameterize:

* preview creation and side iteration;
* the guide polygon;
* tile captions and source IDs; and
* `previewViewBox()`, including its base polygon bounds and all transformed path
  controls.

When rebuilding the gallery after a shape switch, clear `previewSources` and
`previewSvgs` as well as the DOM. They are currently append-only because
`createPreviews()` runs once; retaining stale elements would cause every render
to keep updating detached hex previews.

The dashed diamond in the editor is not used by preview geometry and does not
constrain input. It can remain unchanged unless product intent says it depicts
the active tile rather than a general path excursion guide. The normalized path
data should remain identical when switching shapes, allowing one design to be
compared on both systems.

## Testing

Production model/topology tests should cover:

* the exact four square base label arrays above;
* all 16 state IDs and four rotations;
* square deltas, opposites, boundary neighbors, and exactly-once forward-edge
  traversal;
* compatibility masks and physical arrow matching on every square direction;
* square partial boards, allowed types/rotations, weights, and count bounds;
* generation, enumeration, complete validation, mismatch reporting, and
  deterministic seeded results for square boards;
* shape mismatch rejection for partial boards and invalid square placements;
* square metrics with four type and four rotation buckets; and
* legacy hex tests unchanged, including serialized input behavior.

Renderer tests should assert square cell placement, four-sided fills, no
duplicate shared strokes, red/blue transforms, rotations, bounds/viewBox, and
multi-cell output. CLI integration tests should exercise square generation,
validation, enumeration, config precedence, partial input, JSON shape output,
and `--svg`.

Studio unit tests should cover the four label arrays, square vertices, dynamic
square preview bounds, and preservation of the normalized path across shape
changes. Browser verification should switch repeatedly between shapes, edit in
both Path and Draw modes, import/export, test undo/redo, and inspect the four-
tile gallery on desktop and mobile for clipping or layout shifts.

## Risks

* Adding shape only to CLI parsing while retaining global hex catalogs can
  produce output that looks square but is solved and validated under hex rules.
  Shape must flow through the complete model.
* A board without a shape is inherently ambiguous after this feature. A
  documented legacy rule or schema bump is required before square JSON is
  accepted.
* `Placement` validity depends on shape: square permits types/rotations `0..3`,
  while hex permits types `0..7` and rotations `0..5`. The current standalone
  `isPlacement()` cannot remain the sole authority without shape context.
* Variety scoring magnitudes may shift because maximum entropy is lower with
  four types/rotations and square cells have fewer neighbors/axes. The metrics
  can be made structurally correct without guaranteeing that current default
  weights select equally desirable square boards.
* Existing names such as `Direction`, `Rotation`, `STATE_COUNT`, and
  `popcount48` expose hex assumptions. Leaving partially generalized names and
  types will make it easy to accidentally call hex logic for square boards.
* Square edge artwork may bow inward or outward differently from the same path
  on a hex. The affine transform is mathematically consistent, but visual
  self-intersection of extreme paths is still possible and should be checked.

## Open questions

1. Does "CLI support" include the full `generate`, `enumerate`, `validate`,
   metrics, and SVG workflow as assumed here, or is only square SVG rendering
   required?
    - yup full support
2. Are `A B C D` ordered around the square as assumed, and should square type
   numbers use bits `s0 = AB/AD` and `s1 = BC/DC`? This determines the stable
   meaning of types `0..3`.
    - yup
3. What should the serialized discriminator be called (`shape`, `grid`, or
   `topology`), and should missing shape mean legacy hex under schema version 1
   or require a schema-version bump?
    - lets call it 'shape', and it can default to hex
4. Should library generation default to hex for backward compatibility, or
   should callers be required to select a shape after this change?
    - hex default is fine
5. Should square tiles reuse fill colors 0 through 3 from the hex palette, or
   have a separate four-color palette?
    - sure
6. Should candidate variety scoring keep the existing weights unchanged, or be
   normalized by the selected system's maximum entropy, neighbor count, and
   axis count so hex and square scores are comparable?
    - let's normalize
7. Should the Studio remember the selected shape across reloads, and which
   shape should be initially selected? Hex is the backward-compatible default.
    - it doesn't need to remember. hex default is fine
8. Is the editor's dashed diamond intended to communicate hex-specific drawing
   bounds? If so, it needs a square-specific guide; if it is only a neutral
   excursion guide, it can remain unchanged.
    - the square guide should be a 45/45/90 triangle above and below (so a square diamond)
9. Are reflections intentionally excluded for squares as they are for the
   existing hex system, or should square reflection states be considered?
    - yeah reflections aren't necessary, as they would be redundant
