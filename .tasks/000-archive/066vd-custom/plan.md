# Custom CLI SVG path implementation plan

## Goal

Allow `tesselations generate` and `tesselations validate` to accept
`--svg <output-file> --path <path-file>`, where the path file contains SVG path
data exported by the draw studio. The supplied geometry must replace the
built-in edge path in SVG outlines, tile fills, and view-box calculations.

The library renderer must expose the same capability. Existing callers that do
not supply custom path data must receive byte-for-byte identical SVG output.

## Settled behavior

* `--path` is supported by `generate` and `validate`.
* `--path` without `--svg` is an error.
* `enumerate` does not support SVG or custom-path output.
* Input is checked early. For `generate`, the path file is read and parsed
  before solver work begins, including when generation would later time out or
  fail to produce a board.
* Parsing accepts the studio-compatible open-path subset: absolute and relative
  `M`, `L`, `Q`, and `C`, including repeated coordinate groups, commas,
  whitespace, decimals, and exponents.
* Parsing rejects unsupported commands, closed or multiple subpaths, malformed
  coordinates, non-finite values, empty paths, paths without a segment, and
  coincident endpoints.
* Paths with any distinct finite start/end baseline are accepted and mapped to
  the renderer's native built-in baseline. Studio-normalized `(0,0)` to `(1,0)`
  files are the primary use case.
* The renderer exposes custom path data as a supported library option.
* `bug.path` remains an uncommitted example and is not used as a checked-in test
  fixture.

## Phase 1: Add production path parsing and geometry preparation

### 1.1 Implement the SVG path tokenizer/parser

Extend `src/svg/path.ts` or add a focused neighboring module if the file becomes
too crowded.

* Tokenize commands and finite SVG numbers without using browser DOM APIs.
* Parse one continuous open subpath beginning with `M` or `m`.
* Support implicit line segments after the first move coordinate pair.
* Support repeated argument groups for `L`, `Q`, and `C`.
* Resolve relative commands into absolute coordinates.
* Preserve line commands in `OpenPath`.
* Convert quadratic commands to exactly equivalent cubic commands using the
  standard two-thirds control-point conversion.
* Produce clear errors for empty input, unsupported commands, missing or
  incomplete arguments, extra moves/subpaths, close-path, non-finite numbers,
  zero segments, and equal start/end points.

Use the behavior and tests in `draw/path-data.js` and
`draw/path-data.test.js` as the compatibility reference, while keeping the
production implementation TypeScript-native and dependency-free.

### 1.2 Normalize custom paths to renderer coordinates

Add a helper that maps every point in a parsed path from its source start/end
baseline onto the existing built-in `p0`/`p1` baseline.

* Preserve the path's along-baseline and perpendicular shape under a similarity
  transform.
* Force the transformed first and last anchors to equal `p0` and `p1` exactly
  to avoid contour gaps caused by floating-point drift.
* Correctly handle angled and reversed source baselines.
* Keep `nativePathLength`, board centers, hex vertices, and stroke width based
  on the current built-in coordinate system.

### 1.3 Compute reusable custom-path geometry

Create one resolved geometry value containing:

* normalized forward `OpenPath`;
* reversed `OpenPath`;
* canonical serialized path data; and
* conservative bounds.

Calculate custom bounds from the start point, all endpoints, and all cubic
controls. This control-hull box may include extra whitespace but must never
clip the curve. Retain the existing hand-authored bounds for the default path
so default SVG serialization does not change.

Expose only the parsing/types needed for the public renderer API from
`src/index.ts`; keep renderer-specific preparation details internal where
possible.

### 1.4 Add path-level tests

Add `test/svg-path.test.ts` or extend the existing SVG geometry tests.

Cover:

* a short studio-style absolute cubic path;
* the shape represented by `bug.path`, using inline data rather than importing
  the untracked file;
* relative commands, implicit/repeated groups, comma separators, decimals, and
  exponents;
* exact line preservation and quadratic-to-cubic conversion;
* arbitrary angled and reversed baseline normalization;
* exact normalized endpoints at `p0` and `p1`;
* bounds containing every endpoint and control; and
* each malformed/unsupported input category with useful error messages.

## Phase 2: Parameterize the board SVG renderer

### 2.1 Add the public renderer option

Extend `renderBoardSvg` with an optional second argument, keeping the current
single-argument call valid. The public contract should accept raw custom path
data, for example:

```ts
interface RenderBoardSvgOptions {
  readonly pathData?: string;
}

renderBoardSvg(board: Board, options?: RenderBoardSvgOptions): string
```

Resolve the default or custom path once per render. If sharing a pre-parsed
value with the CLI requires an internal helper, keep that helper out of the
documented public API; do not introduce mutable module-level path state.

### 2.2 Replace all built-in-path assumptions per render

Update `src/svg/render-board.ts` so the selected path geometry drives:

* the source `<path>` emitted in `<defs>`;
* the forward/reversed source used to construct closed tile fill contours; and
* the bounds transformed into the final SVG `viewBox`.

Continue using the existing geometry transforms, shared-edge ownership,
metadata attributes, fill ordering, colors, and deterministic number
formatting. Ensure sign reversal and red/blue reflection still operate in the
same native coordinate system after normalization.

### 2.3 Preserve default compatibility

Do not run the default built-in path through new parsing or bounds derivation.
Reuse its existing constants so:

* `renderBoardSvg(board)` remains deterministic;
* the current canonical one-tile SHA-256 snapshot remains unchanged; and
* existing consumers need no migration.

### 2.4 Add renderer integration tests

Extend `test/svg-renderer.test.ts` to verify:

* custom data replaces the `<defs>` path with canonical normalized geometry;
* tile fill contours are derived from the custom path, not the built-in path;
* a tall custom curve expands the `viewBox` enough to avoid clipping;
* both colors and signs still transform correctly;
* shared occupied edges remain emitted once;
* repeated custom renders are identical; and
* invalid custom data fails before any SVG string is returned.

Retain all existing renderer tests, especially the default snapshot.

## Phase 3: Wire and validate the CLI options

### 3.1 Resolve SVG inputs before command work

In `src/cli/tesselations.ts`, add a shared helper that examines `--svg` and `--path`
for `generate` and `validate`.

The helper should:

1. Parse both values through the existing `fileFlag()` behavior.
2. Reject `--path` when `--svg` is absent with a direct message such as
   `--path requires --svg`.
3. Read the path file as UTF-8 when supplied.
4. Parse/prepare the path immediately, before board-file validation or solver
   execution, so missing and malformed path input fails early.
5. Return the SVG output path plus reusable custom render geometry/data.

Avoid parsing the same path twice if a small internal renderer helper can reuse
the prepared geometry without complicating the public API. Correctness and a
clear public `pathData` API take priority over eliminating this negligible work.

Call the helper at the beginning of both command handlers. Preserve the current
behavior that SVG is written only after a board is available and that a write
failure prevents JSON success output.

### 3.2 Pass custom data through both commands

* `runValidate()` should render the parsed board with the selected path whether
  the board is rule-valid or rule-invalid, then retain validation's exit code.
* `runGenerate()` should validate path input before generation, render only when
  `result.board` exists, and retain the solver result and JSON schema.
* Neither command should include path contents or path filenames in JSON stdout.
* No changes should be made to generation, validation, or enumeration logic.

### 3.3 Update CLI help

Document the modifier on the two relevant usage lines, making the dependency
on `--svg` clear. Do not show `--path` on the `enumerate` line.

### 3.4 Add CLI tests

Extend `test/cli.test.ts` with temporary path files.

Cover:

* successful `generate --svg ... --path ...` output and unchanged JSON stdout;
* successful custom rendering during `validate`, including a rule-invalid board
  that still exits 1 for validation rather than rendering;
* generated SVG evidence that the custom definition and fill are used;
* bare `--path` value handling;
* `--path` without `--svg`;
* missing/unreadable and malformed path files;
* malformed path rejection before generation, using a command that would
  otherwise time out to prove early validation order;
* failure before an SVG file is written for invalid custom data;
* existing unsolved generation behavior when valid SVG/path inputs are present;
  and
* help output for `generate`, `validate`, and absence from `enumerate`.

## Phase 4: Documentation and end-to-end verification

### 4.1 Document CLI and library usage

Update `README.md` with concise examples:

```sh
npm run tesselations -- generate --width 12 --height 8 \
  --svg board.svg --path edge.path
```

```ts
import { readFile } from "node:fs/promises";
import { renderBoardSvg } from "tesselations";

const pathData = await readFile("edge.path", "utf8");
const svg = renderBoardSvg(board, { pathData });
```

State that the file contains path-data text exported by the studio, not a full
SVG document, and that omitting the option uses the built-in edge path.

### 4.2 Run automated verification

Run:

```sh
npm test
npm run test:draw
```

The production suite must compile under strict TypeScript and pass all parser,
renderer, CLI, solver, and existing snapshot tests. The draw suite must remain
green even though studio code is not changed.

### 4.3 Run a real CLI smoke test

Using the working-tree `bug.path` without adding it to git:

1. Generate a small solved board with `--svg` and `--path bug.path`.
2. Confirm command stdout remains valid generation JSON and exit status is 0.
3. Confirm the output is standalone SVG, its `<defs>` path is custom, its tile
   fills use the corresponding contour, and the custom shape is not clipped.
4. Run the same command without `--path` and confirm the existing built-in path
   remains in use.

Do not commit `bug.path` or generated smoke-test artifacts.

## Completion criteria

The task is complete when:

* both `generate` and `validate` accept a studio path file alongside `--svg`;
* `--path` without `--svg` fails clearly;
* custom input is read and parsed before generation or validation work;
* flexible supported path syntax and invalid-input behavior are tested;
* custom geometry controls outlines, fills, and bounds consistently;
* library callers can pass custom path data to `renderBoardSvg`;
* default renderer output, CLI JSON schemas, and exit semantics are unchanged;
* `npm test` and `npm run test:draw` pass;
* a CLI smoke test with `bug.path` produces an unclipped custom-path SVG; and
* `bug.path` remains untracked.
