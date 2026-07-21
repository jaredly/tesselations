# Custom CLI SVG path research

## Summary

The CLI can support a studio-exported edge path without changing generation or
validation. Both single-board commands already funnel SVG output through
`renderBoardSvg(board)`. The change should add a `--path <file>` modifier to
those SVG-producing commands, read the file as UTF-8, parse its SVG path data
into the renderer's structured `OpenPath`, and pass that path to the renderer.
When `--path` is absent, output should remain byte-for-byte identical to the
current built-in-path output.

`bug.path` is the expected studio format: path-data text, not an `<svg>` or
`<path>` element. It is one continuous open subpath beginning at `(0, 0)` and
ending at `(1, 0)`, with absolute cubic commands. The studio always normalizes
exports to that baseline. The production renderer cannot safely substitute the
text only in `<defs>`: it also uses a structured version of the path to build
tile fills and uses path bounds to calculate the SVG `viewBox`. All three uses
must share the parsed custom geometry.

The main implementation concern is scale. The built-in path baseline is about
12.824 units long, while studio exports use a unit baseline. Board geometry and
stroke width currently use the built-in scale. The least disruptive approach
is to map an imported path from its own start/end baseline onto the built-in
`p0`/`p1` baseline once, then use the resulting native-scale path everywhere.
This preserves current board dimensions and stroke weight while replacing the
edge shape exactly up to the baseline similarity transform.

## Current flow

`src/cli/tesselations.ts` has a small flag parser shared by all commands. `fileFlag()`
already implements the desired required-value behavior and produces errors such
as `--svg requires a file path`.

The two SVG call sites are:

* `runValidate()`: parses and validates the board, writes SVG if requested,
  prints the validation JSON, and retains validation's success/failure status.
* `runGenerate()`: generates a board, writes SVG only when a board exists,
  prints generation JSON, and returns failure for timeout/cancellation.

Both currently call `renderBoardSvg(board)` directly. `enumerate` deliberately
does not support SVG output because it can produce multiple boards.

The renderer in `src/svg/render-board.ts` has four coupled dependencies on the
built-in path:

1. `fundamentalPath` is emitted as the reusable `<defs><path>` outline.
2. `fundamentalOpenPath` and its reverse are transformed into six sides and
   serialized into each tile's closed fill path.
3. `fundamentalPathBounds` is transformed and unioned into the SVG bounds.
4. Geometry helpers use `p0`, `p1`, and `nativePathLength` to map the source
   baseline onto tile edges and lay out the hex grid.

Because fills are derived separately from the `<use>` outlines, replacing only
the definition's `d` attribute would make outlines custom but leave fills on
the old contour. Because the view box includes transformed built-in bounds, a
custom path with larger excursions could also be clipped.

## Studio export contract

The draw studio derives `state.normalizedPathData` by mapping editor endpoints
`POINT_A`/`POINT_B` onto `(0, 0)`/`(1, 0)` and serializing the result. In the
current default Path mode, editable nodes serialize as absolute `M` followed by
one or more absolute `C` commands. Coordinates are rounded to six decimals.

The studio's own importer accepts a wider but still constrained subset:

* absolute and relative `M`, `L`, `Q`, and `C`;
* repeated coordinate groups;
* comma or whitespace separators;
* decimal and exponent number forms; and
* exactly one continuous, open subpath with distinct endpoints.

It rejects arcs, horizontal/vertical lines, smooth commands, close-path, empty
paths, multiple moves/subpaths, non-finite values, incomplete groups, and
coincident endpoints. Lines and quadratics are converted to the cubic-node
model without changing their geometry.

The CLI requirement only needs the narrower studio *export* form, but sharing
the same accepted subset and error semantics is preferable. The browser module
cannot be imported directly into Node/TypeScript cleanly, so the parser should
be implemented in `src/svg/path.ts` (or a nearby production SVG module) and
covered by Node tests. The existing dependency-free tokenizer in
`draw/path-data.js` is a suitable algorithm to port. This avoids relying on DOM
SVG parsing, which is unavailable in the CLI runtime.

## Recommended design

### Parse to the existing path model

Add a production parser returning the existing `OpenPath` representation:

```ts
parseOpenPathData(source: string): OpenPath
```

`OpenPath` supports line and cubic commands. The parser can preserve `L`,
convert `Q` to its exactly equivalent cubic, and preserve `C`. It should
resolve relative coordinates, validate finite numbers, require one open
subpath, require at least one segment, and require distinct start/end points.
It should serialize from the parsed model rather than copying untrusted input
into the output SVG. Canonical serialization also keeps output deterministic
and prevents arbitrary markup in the path file from reaching the SVG.

Although the studio export is normalized, accepting any distinct finite
baseline is low-cost and matches the studio import behavior. Normalize the
parsed path by mapping its start and end onto the renderer's built-in `p0` and
`p1`. This makes `(0,0)` to `(1,0)` files work as intended and also handles an
angled or reversed valid baseline consistently.

### Make render geometry per-call

Introduce a render option rather than mutating module globals. One reasonable
public shape is:

```ts
interface RenderBoardSvgOptions {
  readonly pathData?: string;
}

renderBoardSvg(board: Board, options?: RenderBoardSvgOptions): string
```

The renderer should resolve `pathData` once at the start into a small geometry
record containing:

* forward `OpenPath`;
* reversed `OpenPath`;
* canonical serialized `d`; and
* conservative local bounds.

The default record should reuse the current constants. A custom record should
be parsed, baseline-normalized to `p0`/`p1`, serialized, reversed, and bounded.
All outline, fill, and bounds work then consumes that record. Keeping
`nativePathLength`, cell centers, edge endpoints, and stroke width unchanged
preserves the renderer's established coordinate system.

An alternative is to expose `OpenPath` in the render options and parse only in
the CLI. That is slightly more layered, but it makes the public renderer API
reference a type from a module not currently exported by the package and
pushes normalization requirements onto every caller. Accepting `pathData` at
the renderer boundary is harder to misuse and also makes the feature available
to library consumers naturally.

### Calculate custom bounds

The current `fundamentalPathBounds` is a hand-authored conservative box around
all endpoints and controls. Add a helper that computes the minimum/maximum of:

* the path start;
* every command endpoint; and
* both controls of every cubic command.

This is conservative for cubic Beziers because the curve lies in the convex
hull of its control points. It can over-pad the `viewBox`, but it cannot clip
the path. Lines need only their endpoints. Exact Bezier extrema are unnecessary
for this feature and would change current default output if applied globally.

### Wire the CLI once per command

Use the existing `fileFlag(parsed.flags, "path")` and `readFile(..., "utf8")`.
The custom data should be read only when SVG will actually be rendered. A small
helper can prevent the generate/validate paths from drifting, for example by
resolving render options from `--path` immediately before `writeFile()`.

Recommended usage text:

```text
tesselations validate <board.json> [--svg <file> [--path <file>]]
tesselations generate ... [--svg <file> [--path <file>]]
```

The nesting communicates that `--path` customizes `--svg`; it is not an input
to solving or validation. `enumerate` should remain unchanged.

## Error behavior

Expected failures should continue through `main()`'s existing rejection handler,
write one readable message to stderr, and return status 1. Relevant cases are:

* bare `--path`;
* missing or unreadable path file;
* empty path data;
* malformed or unsupported SVG commands;
* multiple or closed subpaths;
* incomplete or non-finite coordinates; and
* coincident start/end points.

Parsing should happen before writing the output file so invalid custom data
does not leave a misleading SVG. For generation, reading/parsing only after a
board exists preserves the current guarantee that an unsolved generation does
not create SVG output and avoids an unnecessary path-file read.

## Test coverage

### Path parser tests

Add focused tests near `test/svg-geometry.test.ts` or in a new
`test/svg-path.test.ts`:

* parse `bug.path`-shaped absolute cubic data;
* accept relative commands, repeated groups, decimals, and exponents if the
  wider studio-compatible subset is implemented;
* convert quadratics exactly and retain lines/cubics;
* normalize arbitrary, angled, and reversed baselines onto `p0`/`p1`;
* reject unsupported, closed, multiple, empty, incomplete, non-finite, and
  coincident paths; and
* compute conservative bounds containing every endpoint/control.

Prefer an inline short fixture for parser unit tests. A CLI integration test can
write a path file into its existing temporary directory, avoiding dependence on
the untracked repository-root `bug.path` fixture.

### Renderer tests

* Render one tile with custom path data and assert the `<defs>` path differs
  from the built-in path.
* Assert the tile fill contains transformed custom commands, proving outlines
  and fills share the custom geometry.
* Use a path with a large perpendicular excursion and assert the `viewBox`
  expands, proving custom bounds are used.
* Exercise both signs and colors, including a shared occupied edge.
* Assert repeated custom renders are deterministic.
* Keep the existing default one-tile SHA-256 snapshot unchanged.

### CLI tests

* `generate --svg <svg> --path <path>` reads and uses the custom file while
  preserving JSON stdout and exit status.
* `validate ... --svg <svg> --path <path>` uses the same custom path even for a
  rule-invalid board and retains validation's failure status.
* Bare `--path`, missing files, and malformed data report clear failures and do
  not produce a valid-looking SVG.
* Help documents `--path` only for the two single-board SVG commands.
* Unsolved generation still creates no SVG; whether it should validate/read an
  otherwise bad `--path` is an explicit behavior choice noted below.

Run `npm test` for production/CLI coverage and `npm run test:draw` to ensure the
studio's existing import/export behavior remains intact. No browser or visual
test is necessary if the integration assertions prove definition, fill, and
bounds substitution, though opening one generated SVG with `bug.path` is a
useful manual smoke check.

## Likely files changed

* `src/cli/tesselations.ts`: parse/read `--path`, pass custom data, update help.
* `src/svg/path.ts`: parse, baseline-normalize, and bound an `OpenPath`.
* `src/svg/render-board.ts`: accept options and use resolved per-call geometry.
* `test/cli.test.ts`: custom-path CLI and error/help coverage.
* `test/svg-renderer.test.ts`: custom outline/fill/bounds/default regression.
* `test/svg-geometry.test.ts` or `test/svg-path.test.ts`: parser and path helpers.
* `README.md`: document CLI and library custom-path usage if the library option
  is exposed.

No solver, board model, tile model, or draw-studio code needs to change.

## Open questions

1. **Is `--path` valid without `--svg`?** The clearest contract is to reject it
   with an error such as `--path requires --svg`, because otherwise the option
   is silently ineffective. The current CLI generally ignores unknown or
   irrelevant flags, so accepting and ignoring it would also be consistent
   with existing loose flag handling.
    - not valid

2. **Should `--path` be supported on both `generate` and `validate`?** Both are
   described as the CLI `--svg` renderer and share renderer behavior, so the
   recommendation is yes. `enumerate` should not gain either option.
    - sure

3. **How strict is the file format?** The task says a path exported from the
   studio, which guarantees normalized absolute `M`/`C` data. The recommendation
   is to accept the studio import subset (`M/L/Q/C`, absolute or relative) and
   normalize any distinct baseline. A stricter export-only parser would be
   smaller but less reusable and would reject benign hand-edited exports.
    - yeah let's be flexible

4. **When should generation read/validate the path file?** Reading only if a
   board was solved preserves current lazy SVG behavior. It means an unsolved
   command with a missing or malformed `--path` reports the solver failure, not
   the path error. Reading before generation gives earlier option validation
   but does unnecessary I/O and changes that behavior.
    - let's do input checking early

5. **Should the library renderer expose custom path data?** The CLI needs a way
   to supply geometry to `renderBoardSvg`; making it a supported optional second
   argument is the cleanest API and avoids a CLI-only renderer fork. If this is
   intentionally a CLI-only feature, the option can remain exported only as an
   implementation consequence and be omitted from README documentation.
    - yup

6. **Should the repository keep `bug.path` as a committed example/fixture?** It
   is currently untracked and is referenced by the task as an example. Tests do
   not need it, but committing it would provide a ready CLI sample. Otherwise,
   leave it as task input and use inline/temp-file test data.
    - not committed
