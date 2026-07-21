# General rhombus support implementation plan

## Goal

Add a third first-class tile shape, `rhombus`, across the library, CLI, SVG
renderer, and Draw Studio. A rhombus board is the standard translation grid of
one fixed rhombus angle. It uses two complementary physical tile types, no
reflections, and only the 0-degree and 180-degree orientations that preserve a
non-square rhombic cell.

The completed feature must support:

* user-selected arbitrary nondegenerate rhombus angles;
* generation, enumeration, validation, constraints, metrics, and partial
  boards using the rhombus catalog;
* self-describing rhombus board JSON and CLI/config angle selection;
* default and custom-path SVG rendering on a skewed rhombic lattice;
* angle-adjustable previews for both rhombus tile types in the Draw Studio; and
* unchanged hex and square behavior, with hex remaining the default shape.

Do not modify `.tasks/066xj-rhombus-one`; that is a separate future system with
opposite-side colors and a one-state catalog.

## Settled behavior

The research and inline answers establish this contract:

* `shape: "rhombus"` represents a row-major translation grid of one fixed
  rhombus, not a non-lattice tiling.
* The user can select any finite interior angle strictly between 0 and 180
  degrees. The angle changes rendering geometry, not compatibility.
* Use a resolved default of 60 degrees when a rhombus angle is omitted for
  generation or Studio startup. Newly serialized rhombus boards always include
  the resolved angle.
* Name the board/config field `rhombusAngleDegrees` and the CLI option
  `--rhombus-angle <degrees>` so units and scope are explicit.
* Reflections are not valid placement states.
* Matching remains equal color plus arrows pointing in the same physical
  direction, represented by opposite stored signs on a shared boundary.
* The system has two shape-local tile types. Type `0` is the former square type
  `1`; type `1` is its arrow complement, the former square type `2`:

  | Rhombus type | AB | BC | CD | DA |
  |---|---|---|---|---|
  | 0 | red + | red - | blue + | blue - |
  | 1 | red - | red + | blue - | blue + |

* Rhombus rotations are shape-local values `0` and `1`, meaning 0 and 180
  degrees. Rotation `1` shifts source edges by two positions, not one.
* Every neighbor must use the complementary tile type and complementary
  rotation. A connected board is therefore a forced checkerboard after one
  cell is selected.
* Do not add the second complementary pair `{square 0, square 3}` initially.
  It would add only a global catalog choice, not local variety. The catalog can
  be extended later without changing geometry.
* `shape: "rhombus"` at 90 degrees remains this two-type system. It does not
  acquire square quarter-turn states or square tile rules.
* Blue edges continue to use the existing reflected fundamental path.
* Rhombus fills use the first two palette entries.

## Shared invariants

1. Shape selects topology, catalog, valid rotations, compatibility, metrics,
   and rendering behavior. Angle is rhombus geometry only.
2. Missing shape still resolves to legacy hex. Angle must never be used to
   infer shape.
3. Every emitted board has explicit shape. Every emitted rhombus board also has
   explicit `rhombusAngleDegrees`.
4. Rhombus angle validation is centralized and identical for library options,
   config, board parsing, SVG rendering, and Studio numeric input.
5. A rhombus partial board must match request dimensions, shape, and resolved
   angle.
6. State IDs remain dense and shape-local. For two types and two rotations,
   rhombus state IDs are `tileType * 2 + rotation`, or `0..3`.
7. Rotation values are catalog indices, not universally one-edge turns. The
   tile-system construction must explicitly map a rotation to its edge offset.
8. Selected systems and resolved geometry are immutable per operation; no
   mutable global shape or angle may affect interleaved calls.
9. Existing public hex and square exports and serialized behavior remain
   backward compatible.

## Target changes

Exact file boundaries may follow the implementation, but expected ownership is:

```text
src/model/shape.ts          Add rhombus shape and strict angle resolution
src/model/board.ts          Carry/serialize/parse resolved rhombus angle
src/model/tile-system.ts    Represent rotation-to-edge offsets explicitly
src/model/tile.ts           Add the two-type/four-state RHOMBUS_SYSTEM
src/solver/constraints.ts   Normalize angle and partial-board geometry
src/svg/geometry.ts         Add parameterized rhombus lattice geometry
src/svg/render-board.ts     Resolve board geometry once per render
src/cli/tesselations.ts          Parse shape and --rhombus-angle/config precedence
src/variety/metrics.ts      Cover the constrained two-type system
draw/geometry.js            Add dynamic rhombus preview geometry/catalog
draw/app.js                 Add angle state/control and shape switching
draw/index.html             Add Rhombus mode and angle controls
draw/styles.css             Fit the additional controls responsively
README.md                   Document rules, JSON, CLI, and library usage
```

Reuse the four-direction square neighbor topology internally. Do not rename or
remove the existing square-specific public helpers merely to share it.

## Phase 1: Shape, angle, and catalog

### 1.1 Add shape and angle resolution

Extend `TileShape` and `resolveShape()` to accept `rhombus`, preserving omitted
shape as hex. Add one helper/constant pair for rhombus angle handling:

```ts
const DEFAULT_RHOMBUS_ANGLE_DEGREES = 60;
resolveRhombusAngleDegrees(value: unknown): number;
```

The resolver defaults `undefined` to 60 and rejects non-numbers, non-finite
values, and values `<= 0` or `>= 180`. Preserve finite decimals; do not round
or silently clamp them.

Add `rhombusAngleDegrees?: number` to board and generation inputs. Emitted
rhombus boards/documents contain the resolved value. Hex and square documents
omit it; parsing should reject a supplied rhombus-only angle on those shapes so
typos do not silently survive.

Keep schema version 1 if adding the optional shape-specific field is considered
backward compatible. Missing shape continues to mean hex.

### 1.2 Generalize rotation edge offsets

The current tile-system factory assumes `rotation === source-edge offset`,
which is correct for hex and square but not for rhombus. Extend construction so
each system supplies an explicit edge offset, for example:

```ts
rotationEdgeOffset(rotation): number
```

Hex and square return their existing rotation value. Rhombus maps `0 -> 0` and
`1 -> 2`. Keep dense state IDs based on the rotation's catalog index, not its
edge offset.

Do not introduce a general polygon plugin API. This is a small addition to the
existing immutable `TileSystem` contract.

### 1.3 Define the rhombus system

Create `RHOMBUS_TILE_TYPES = [0, 1]`, `RHOMBUS_ROTATIONS = [0, 1]`, and
`RHOMBUS_SYSTEM` using the four square directions, forward directions,
opposites, and row-major neighbor function. Its base edges are exactly the two
rows in the settled table above.

Update `tileSystem()` dispatch and public exports. Retain all legacy hex and
square wrappers unchanged.

### Phase 1 acceptance

* Shape and angle resolution accept valid inputs and reject all invalid
  boundaries/types.
* Hex and square catalogs and state IDs are byte-for-byte unchanged.
* Rhombus has two types, two half-turn rotations, four dense states, and the
  exact expected edge arrays.
* Direct compatibility confirms that every state has one compatible neighbor
  state in every direction: complementary type plus complementary rotation.
* Same-type, same-rotation, and reflection-like alternatives are rejected.
* Board parsing/serialization applies the shape-specific angle rules and legacy
  shape-less hex behavior.

## Phase 2: Solver, validation, and metrics

### 2.1 Thread resolved geometry through generation

Add resolved `rhombusAngleDegrees` to normalized options and generated boards
when shape is rhombus. Angle does not enter compatibility tables or domains.
Reject partial rhombus boards whose resolved angle differs from the generation
request; compare the validated numeric values exactly because no rounding is
performed.

All existing constraints should derive their ranges from `RHOMBUS_SYSTEM`:

* allowed tile types `0..1`;
* allowed rotations `0..1`;
* tile weights and target frequencies of length two; and
* count bounds over the two shape-local types.

### 2.2 Verify forced checkerboard solving

Use the existing CSP and compatibility cache. Do not special-case generation
unless profiling demonstrates a real need. Propagation from any selected cell
should force the connected board.

Test generation and enumeration on odd/even board dimensions. A one-cell board
has four oriented solutions; every larger connected rectangular board also has
four assignments, determined by the first cell. Confirm fixed placements select
the expected global checkerboard and contradictory fixed/partial placements are
unsatisfiable.

### 2.3 Extend independent validation

Resolve the board's shape and angle once. Validate rhombus placement ranges and
use the four-direction topology to inspect each adjacency exactly once. Angle
validation belongs to the board contract even though it cannot cause an edge
mismatch.

Add known-valid patterns, wrong complement, wrong rotation, malformed angle,
incomplete board, and invalid placement tests with localized issues.

### 2.4 Cover variety behavior

Add rhombus metrics coverage for two type and two rotation buckets. Valid boards
have near-balanced counts, subject to odd cell parity, and maximal runs are
short because both type and rotation alternate on each grid step.

Candidate scores will generally tie because all four solutions differ only by
global type/orientation choice. Preserve the existing candidate API and
deterministic first-best behavior; do not reject variety options or add a
shape-specific fast path in this task. Document the limited variety.

### Phase 2 acceptance

* Deterministic rhombus generation returns explicit shape and angle and passes
  independent complete validation.
* Enumeration counts and limit handling match the four-state global symmetry.
* Fixed cells, partial boards, constraints, weights, and count bounds work with
  rhombus ranges and reject invalid values clearly.
* Cross-shape and cross-angle partial boards are rejected.
* Hex and square solver, validator, and normalized metric tests remain green.

## Phase 3: Parameterized SVG geometry

### 3.1 Add rhombus lattice geometry

For side length `S` and angle `theta` in radians, define:

```text
u = (S, 0)
v = (S cos(theta), S sin(theta))

A = -(u + v) / 2
B =  (u - v) / 2
C =  (u + v) / 2
D = (-u + v) / 2

center(q, r) = q*u + r*v
```

This gives clockwise SVG edge order `[AB, BC, CD, DA]` and translation-grid
centers. Add helpers for vertices, centers, and endpoints, plus acute, 90-degree,
obtuse, and decimal-angle tests.

### 3.2 Resolve layouts with board geometry

Change `renderLayout(shape)` into an API that can resolve immutable per-render
geometry from the board shape and angle. Avoid optional angle reads in the
cell/edge loops. Preserve existing hex and square layout outputs and canonical
hex SVG snapshots.

Board bounds must account for skewed cell centers and all four vertices rather
than assuming the extrema occur at orthogonal corners.

### 3.3 Render standard and custom paths

Reuse the current affine edge transform, blue reflection, shared-edge ownership,
fill construction, and path-bound expansion. Render each rhombus placement
using its selected half-turn edge labels while the polygon geometry remains the
same centrally symmetric rhombus.

Test:

* a single tile's four colors/signs and fill;
* multi-cell skewed placement at acute and obtuse angles;
* coincident opposite custom paths on shared boundaries;
* exactly-once shared outlines;
* half-turn metadata and edge transforms;
* expanded view boxes for extreme path controls; and
* the 90-degree rhombus geometry without dispatching to square rules.

### Phase 3 acceptance

* Generated rhombus SVGs are finite, nonblank, and geometrically continuous.
* Default and custom paths render without duplicate shared edges or clipped
  path bounds at representative angles.
* Existing hex and square renderer/geometry snapshots remain unchanged.

## Phase 4: CLI, serialization, and documentation

### 4.1 Add CLI/config inputs

Accept:

```text
tesselations generate --shape rhombus --rhombus-angle <degrees> ...
tesselations enumerate --shape rhombus --rhombus-angle <degrees> ...
```

Config JSON accepts `rhombusAngleDegrees`; the explicit CLI flag wins. Omission
resolves to 60 degrees for rhombus. Reject `--rhombus-angle` with hex or square,
missing values, non-finite values, and degenerate angles.

Validation reads shape and angle from board JSON rather than accepting a
separate override. Generation settings and emitted boards report the resolved
angle.

### 4.2 Document the system

Update README rules, examples, public API types, serialized documents, valid
tile/rotation ranges, state counts, angle default/range, and the forced
checkerboard behavior. Explain that rhombus rotation `1` means 180 degrees and
that a 90-degree rhombus still uses rhombus rules.

### Phase 4 acceptance

* CLI tests cover generation, validation, enumeration, config precedence,
  defaults, errors, partial boards, JSON, SVG, and `--path` composition.
* Help text lists all three shapes and the angle option without changing legacy
  defaults.
* README examples reproduce valid boards with the documented contract.

## Phase 5: Draw Studio

### 5.1 Add rhombus shape and angle controls

Add `Rhombus` to the existing shape segmented control. Show the angle control
only in rhombus mode. Use a range input paired with a compact numeric degree
input; keep their values synchronized and validate before applying geometry.
The Studio starts rhombus mode at 60 degrees and does not need to persist shape
or angle across reloads.

Preserve the normalized path, path edit history, drawing mode, and imported path
data when switching shape or changing angle.

### 5.2 Add dynamic previews and guide

Create a rhombus preview-system factory from the selected angle with two tile
types and `[R+, R-, B+, B-]` / `[R-, R+, B-, B+]` edges. Recompute vertices,
guide points, edge transforms, and preview bounds after every accepted angle
change.

Show both physical tile types at canonical rotation 0. Keep captions stable and
ensure preview source IDs remain unique across repeated shape switches. Update
the editor guide to a rhombus using the selected angle while retaining the
existing horizontal `A -> B` editing baseline.

### 5.3 Automated and browser verification

Add Studio tests for angle validation, acute/right/obtuse vertices, exact edge
arrays, dynamic bounds, blue reflection, state preservation, and repeated
shape/angle changes.

Run browser verification at desktop and mobile widths. Check shape switching,
slider and numeric input synchronization, Path and Draw modes, undo/redo,
import/export, extreme custom paths, clipping, control wrapping, and the
two-preview gallery. Ensure controls and labels never overlap at narrow widths.

### Phase 5 acceptance

* The Studio can edit one path and compare it across hex, square, and arbitrary
  rhombus angles without resetting work.
* Both rhombus types render correctly and remain fully visible at tested angles
  and viewport sizes.
* Existing hex and square Studio behavior and tests remain green.

## Phase 6: End-to-end verification

Run and record:

```text
npm test
npm run test:draw
git diff --check
```

Also exercise fixed-seed CLI generation at acute, 60-degree, 90-degree, and
obtuse angles; independently validate each board; render default/custom SVGs;
and enumerate a small board to confirm four total solutions. Inspect output JSON
for explicit shape/angle and ensure a legacy shape-less document still parses
as hex.

Start the Draw Studio dev server on an available port and complete the browser
checks from Phase 5. Keep an implementation log with phase status, test counts,
decisions, and any environmental limitations.

The task is complete only when model, solver, validation, metrics, rendering,
CLI, serialization, documentation, Studio, automated tests, and visual checks
all agree on the same rhombus catalog and angle contract.
