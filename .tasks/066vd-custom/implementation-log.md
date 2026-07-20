# Custom CLI SVG path implementation log

## Phase 1: Path parsing and geometry preparation

Started implementation of the production SVG path parser, native-baseline
normalization, conservative bounds calculation, and focused unit coverage.

Completed:

* Added dependency-free parsing for absolute/relative `M`, `L`, `Q`, and `C`,
  including repeated groups and SVG number syntax.
* Added native-baseline normalization with exact `p0`/`p1` endpoints.
* Added conservative endpoint/control bounds calculation.
* Added focused parser, normalization, bounds, and rejection tests.

Issue encountered: the first relative-command test expected `x=6`, but the
chained relative endpoints correctly sum to `x=7`. Corrected the test fixture;
no parser workaround was needed.

## Phase 2: Renderer parameterization

Started converting the renderer from module-global built-in path use to a
per-call edge geometry selection while retaining the existing default record.

Completed:

* Added the public `RenderBoardSvgOptions.pathData` API.
* Routed definitions, closed fill contours, and view-box bounds through one
  resolved per-call geometry record.
* Retained the original built-in record and canonical default SVG hash.
* Added custom definition/fill, tall-bounds, edge-variant, shared-edge,
  determinism, and malformed-input renderer tests.

Focused parser, geometry, and renderer suites pass (29 tests). No renderer bugs
or compatibility workarounds were required.

## Phase 3: CLI integration

Started shared early resolution of `--svg` and `--path` for both single-board
commands, including explicit dependency validation and temporary-file tests.

Issue encountered: strict `exactOptionalPropertyTypes` did not preserve the
correlation between a defined custom path and the prior output-path guard.
Restructured the helper into explicit no-custom-path and missing-output branches
so `outputPath` narrows to `string`; no type assertion or runtime workaround was
used.

Completed:

* Added shared early SVG/path option resolution to `generate` and `validate`.
* Rejected `--path` without `--svg` and retained existing bare-value errors.
* Read and parsed custom path input before board parsing or solver execution.
* Preserved JSON stdout, validation/generation exit semantics, conditional SVG
  creation, and enumeration behavior.
* Updated CLI help and added success, dependency, filesystem, malformed-input,
  early-validation, and unsolved-generation tests.

CLI suite passes (8 tests). Early validation intentionally parses the small
path a second time inside the public renderer API when SVG output is eventually
produced; this keeps `renderBoardSvg(board, { pathData })` as the single public
contract without exposing an internal prepared-geometry type.

## Phase 4: Documentation and verification

Added README examples and format notes for both CLI and library custom-path
rendering. Started full regression and real `bug.path` smoke verification.

Completed:

* `npm test`: 62 tests passed, including strict TypeScript compilation.
* `npm run test:draw`: 29 tests passed.
* A `2x2` CLI generation using the working-tree `bug.path` solved successfully,
  emitted 4 closed fills and 19 owned edge uses, and preserved JSON stdout.
* Compared custom and default smoke SVGs: definitions differ, while fill/use
  counts match. The custom `viewBox` expanded from approximately
  `60.70 x 65.72` to `62.58 x 75.58`, covering the custom curve excursions.
* Confirmed `bug.path` and `/tmp` smoke artifacts are not part of the task diff.

Defensive bug found during final review: individually finite coordinates can
overflow to `Infinity` when normalized against an extremely small baseline.
Added a post-transform finiteness check and regression test so such input fails
clearly instead of serializing invalid SVG coordinates.
