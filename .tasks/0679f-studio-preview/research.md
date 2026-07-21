# Draw Studio board preview research

## Summary

The Draw Studio can render a 10 by 10 board preview in a modal without adding a
server API or duplicating the CLI's color rules. The Bun HTML pipeline already
bundles the browser app, and both `generateBoard()` and `renderBoardSvg()` are
browser-safe. Importing those production modules into the Studio gives the
modal the same board generation, tile fills, red/blue strokes, custom-path
normalization, shared-edge handling, and SVG bounds as CLI `--svg` output.

The recommended interaction is a secondary `Preview` button in the existing
toolbar actions. Clicking it should snapshot the current shape, rhombus angle,
and normalized red and blue paths, generate a 10 by 10 board, render it with
`renderBoardSvg()`, and open a native `<dialog>`. The generated SVG should scale
to the dialog while retaining its `viewBox`; "10x10" should mean 100 board
cells, not a 10-pixel SVG.

This work is small at the UI layer, but it should not extend the current
browser-only tile gallery renderer. That renderer deliberately draws only one
outline-only tile of each type and duplicates part of the production geometry.
The requested color-coded board is already implemented correctly by the
production renderer.

## Current architecture

### Studio runtime

`draw/server.js` imports `draw/index.html` into `Bun.serve()`. Bun bundles the
page's module graph, beginning at `draw/app.js`; the Studio is not a standalone
file that must run directly from disk. A browser-target build of
`src/solver/generate.ts` and `src/svg/render-board.ts` succeeds without Node or
Bun runtime globals, so the existing runtime boundary does not require a new
HTTP route.

The relevant Studio state in `draw/app.js` already contains everything needed
for a preview:

* `state.shape` selects `hex`, `square`, or the in-progress `rhombus` system.
* `state.rhombusAngleDegrees` contains the active rhombus angle.
* `currentPath("red")` and `currentPath("blue")` resolve the active editing
  mode and the reflected-red fallback for an untouched blue path.
* `normalizeEditorPath()` plus `serializePath()` produce the same normalized
  `(0,0)` to `(1,0)` path-data contract accepted by the production renderer.
* `state.normalizedPathData` caches those values during `render()`, but a
  preview click should calculate a fresh snapshot rather than assume a pending
  animation frame has already updated the cache.

There is currently one modal, `#path-dialog`, used for path import/export. Its
native `<dialog>` structure, heading, close button, backdrop, responsive width,
and focus behavior are a suitable pattern for a separate preview dialog.

### Production generation and rendering

`generateBoard()` in `src/solver/generate.ts` accepts shape, dimensions,
optional rhombus angle, and an optional seed. For this feature the input is:

```js
generateBoard({
  shape: state.shape,
  width: 10,
  height: 10,
  ...(state.shape === "rhombus"
    ? { rhombusAngleDegrees: state.rhombusAngleDegrees }
    : {}),
});
```

The result is not guaranteed by its type to contain a board; callers must
check `result.board` and surface `result.status` instead of passing `undefined`
to the renderer. Default 10 by 10 generation is currently fast in local Bun
measurements: roughly 5-16 ms for hex, 2-3 ms for square, and under 1 ms for the
one-state rhombus system. SVG serialization was roughly 1-3 ms. This is small
enough for a click handler today, though the synchronous solver does briefly
occupy the main thread.

`renderBoardSvg()` in `src/svg/render-board.ts` is the canonical implementation
of CLI output. It:

* fills each valid tile from `src/svg/colors.ts` by tile type;
* draws red edges with `#d32f2f` and blue edges with `#1976d2`;
* emits a shared edge only once;
* constructs fill contours from the same custom edge paths as the outlines;
* expands the `viewBox` for path excursions; and
* handles hex, square, and angle-aware rhombus layouts from the board model.

The Studio currently resolves blue to an actual normalized path even when it
is derived from red. The modal should therefore pass both paths explicitly:

```js
renderBoardSvg(result.board, {
  pathData: normalizedRedPathData,
  bluePathData: normalizedBluePathData,
});
```

Passing only red would ask the production renderer to synthesize blue by its
own reflection. That is geometrically equivalent for untouched blue, but it
would discard an independently edited blue path. Passing an already reflected
blue path through the red-only fallback transform would reflect it twice;
`bluePathData` is the option that intentionally avoids that.

## Recommended design

### UI and interaction

Add `Preview` as a secondary text command near `Path data` in the toolbar. It
opens a separate `#preview-dialog`; it should not overload the tile-gallery
section, whose purpose is comparing prototiles while editing.

The dialog should contain:

* a concise heading such as `10 x 10 preview`;
* an icon close button matching the path dialog;
* one bounded preview surface containing the generated SVG; and
* an `aria-live` status region for generation or rendering failures.

The SVG root has a `viewBox` but no fixed width or height. CSS should give it
`display: block`, `width: 100%`, and a viewport-relative `max-height`, with a
white surface so the existing fill colors remain legible. The dialog should be
wide enough to inspect a 100-cell board but constrained by the viewport. Hex
and skewed rhombus boards have different aspect ratios, so the container must
not impose a square aspect ratio or crop overflow.

Use the native dialog's modal focus trap and Escape behavior. The close button
needs an accessible label. When generation fails, keep the modal usable and
show the failure status rather than retaining an older SVG that could be
mistaken for the new preview.

### Rendering flow

A focused helper should own the non-DOM operation, either in `draw/app.js` or a
small `draw/board-preview.js` module:

1. Normalize and serialize fresh red and blue paths from `currentPath()`.
2. Build generation options with fixed dimensions `10` and `10`.
3. Include the rhombus angle only for rhombus mode.
4. Call `generateBoard()` and require a returned board.
5. Call `renderBoardSvg()` with both path strings.
6. Replace the modal's prior preview and open it.

Separating steps 2-5 into a pure helper would make the important integration
testable without constructing the full Studio DOM. It also keeps production
solver/renderer imports out of the already large interaction module.

The renderer returns a string created from validated board fields and
canonicalized numeric path commands. Inserting that owned output into a
dedicated preview element is reasonable. A `DOMParser` plus `replaceChildren()`
can make the expected single SVG root explicit; `innerHTML` is simpler but
should be confined to this renderer output rather than generalized to
arbitrary text. A Blob-backed `<img>` is less suitable because it adds object
URL cleanup and makes accessibility and SVG inspection harder.

### Build implications

No package dependency is needed. Bun resolves and bundles the production
TypeScript graph for the browser, including its `.js` internal specifiers. A
browser-target build of the two entry modules currently bundles 17 modules and
adds about 31 KB per separate entry before minification; a single Studio bundle
can share common modules. The final implementation should run an explicit
`bun build draw/index.html` smoke test so this cross-directory import remains a
verified contract.

Do not add `/preview` to `draw/server.js` unless client-side generation becomes
too expensive. A server route would require request validation, error response
semantics, and synchronization between live editor state and server input,
while providing no current correctness benefit.

## Error and state behavior

Although unconstrained 10 by 10 generation normally solves, the result union
also permits timeout, cancellation, search-limit, or unsatisfiable outcomes.
The UI should clear or hide the prior SVG before reporting such a result.
Unexpected parser/renderer exceptions should produce a short error in the
dialog and a useful console error for development.

The preview should be a snapshot. Editing a path, changing shape, or adjusting
the rhombus angle while the dialog is closed should affect the next click.
Automatically regenerating a 100-cell board on every pointer move would do
unnecessary solver and DOM work and cause the board arrangement to change
while the user is editing.

By default, `generateBoard()` creates a seed from time and randomness. Thus
separate clicks will normally show different hex or square arrangements, while
the current one-state rhombus system will look the same. This is a product
choice, not an implementation accident; see the open questions below.

## Testing and verification

### Automated tests

Add focused Bun tests for the pure preview helper:

* output contains one SVG root for each supported shape;
* generation uses exactly 100 cells and produces 100 tile-fill paths;
* output includes the production fill palette and red/blue stroke colors;
* red and blue use separate definitions when both Studio paths are supplied;
* a distinctive independently authored blue path reaches the blue definition
  without a second reflection;
* square and rhombus board metadata selects the matching renderer layout;
* the selected rhombus angle is preserved on the generated board; and
* a fixed test seed produces deterministic output.

DOM behavior has no current browser-test harness. At minimum, the existing
`npm run test:draw` and `npm test` suites should remain green, and
`bun build draw/index.html --outdir <temporary-directory>` should prove the
browser bundle. If the helper stays embedded in `app.js`, meaningful automated
coverage will be harder because importing it immediately touches `document`.

### Browser verification

Run the Studio and inspect desktop and mobile viewports. Verify that:

* the Preview button fits the already crowded mobile toolbar;
* opening, closing by button, and closing by Escape restore focus sensibly;
* all 100 fills and colored outlines are visible without clipping;
* extreme valid red/blue curves expand the SVG bounds;
* square, acute rhombus, obtuse rhombus, and hex previews fit the dialog;
* repeated preview clicks replace rather than append boards; and
* no dialog content overlaps at narrow widths or short viewport heights.

## Likely files changed

* `draw/index.html`: add the Preview button and preview dialog markup.
* `draw/app.js`: snapshot live paths and wire dialog interaction.
* `draw/board-preview.js`: optional recommended pure generation/render helper.
* `draw/styles.css`: responsive modal and SVG preview sizing.
* `draw/board-preview.test.js`: helper integration coverage if extracted.

No CLI, renderer, solver, model, palette, or server changes should be required.
The in-progress rhombus work in the current worktree should be treated as an
existing dependency rather than rewritten as part of this task.

## Open questions

1. Should each Preview click generate a new random board, or should the Studio
   keep a stable seed so path edits can be compared against the same layout?
   A stable per-session board is better for visual comparison; a new board per
   click is useful for sampling variety.
    - it can be stable, but let's show a seed with a regenerate button
2. Is "10x10" confirmed to mean a board with `width: 10` and `height: 10`, as
   assumed here, rather than a fixed physical or pixel output size?
    - yeah
3. Should the modal be a snapshot created only when Preview is clicked, as
   recommended, or update live while the user edits behind it?
    - only needs to be made when preview is clicked
4. Does the modal need an explicit `Regenerate` action, or is closing and
   clicking Preview again sufficient? If layouts are random, a Regenerate
   button makes that behavior discoverable.
    - see 1
5. Is viewing the SVG sufficient, or should the modal also offer download/copy
   SVG? The task asks only for rendering in a modal, so export is best left out
   unless it is an intended workflow.
    - let's allow download
6. Should a generation failure leave the modal open with an error, as
   recommended, or report only through the Studio's existing compact status
   output?
    - yeah
7. Should the preview use the current independently resolved blue path in all
   cases, or intentionally demonstrate the CLI's omitted-`--blue-path`
   reflected-red fallback until blue has been explicitly edited? Both render
   identically before an explicit blue edit; passing both paths is simpler and
   faithfully previews the current Studio state.
    - sure
