# Draw Studio board preview implementation plan

## Goal

Add a `Preview` command to Tesselations Path Studio that generates a 10 by 10 board
from the current Studio shape and renders it in a modal with the current red
and blue edge paths. The displayed and downloaded SVG must use the same solver,
tile fill palette, edge colors, geometry, and serialization as CLI `--svg`
output.

The preview keeps a stable seed so path changes can be compared on the same
board. The modal displays that seed and provides explicit `Regenerate`,
`Download SVG`, and close actions.

## Settled behavior

* `10x10` means `width: 10`, `height: 10`, for exactly 100 board cells.
* Preview generation and SVG rendering happen client-side through the existing
  production `generateBoard()` and `renderBoardSvg()` modules.
* The preview uses the current Studio shape and, for rhombus, the current
  rhombus angle.
* The preview always passes fresh normalized red and blue path data. An
  independently edited blue path is therefore shown exactly as authored; an
  untouched blue path uses the Studio's current reflected-red result.
* Clicking `Preview` creates a snapshot. The modal does not update live while
  paths are edited.
* One preview seed is retained for the Studio session. Reopening Preview or
  previewing changed paths reuses that seed so the board arrangement stays
  stable.
* `Regenerate` creates and stores a new random seed, then replaces the board in
  the open modal. It reuses the path/shape/angle snapshot captured when the
  modal was opened.
* The active seed is visible in the modal. It does not need to be editable.
* `Download SVG` downloads the exact SVG currently displayed in the modal.
* Generation or rendering failures leave the modal open, remove any stale
  board, show an accessible error, and disable download until a render
  succeeds.
* No CLI, production renderer, solver, model, palette, or Studio server behavior
  should change for this feature.

## Phase 1: Add a testable preview-generation adapter

### 1.1 Create a pure Studio preview module

Add `draw/board-preview.js` and import the production APIs directly:

* `generateBoard` from `src/solver/generate.ts`;
* `renderBoardSvg` from `src/svg/render-board.ts`.

Expose one focused function accepting:

```js
{
  shape,
  rhombusAngleDegrees,
  redPathData,
  bluePathData,
  seed,
}
```

The function should:

1. Build generation options with fixed `width: 10` and `height: 10`.
2. Include `rhombusAngleDegrees` only when `shape === "rhombus"`.
3. Include `seed` only when one was supplied.
4. Call `generateBoard()` and retain its resolved seed.
5. If no board is returned, return a failure result containing the solver
   status and resolved seed.
6. Render a solved board with both `pathData` and `bluePathData`.
7. Return a success result containing the SVG string and resolved seed.

Use a discriminated success/failure result rather than making DOM code inspect
solver internals. Do not duplicate fill colors, edge transforms, board layout,
or path parsing in this module.

The adapter may expose the generated board only if tests need it; otherwise
keep the surface to status, seed, and SVG. The SVG itself contains enough
metadata to verify cell count, shape behavior, colors, and path definitions.

### 1.2 Define deterministic seed behavior

When `seed` is omitted, allow `generateBoard()` to create it and return
`result.seed`. When `seed` is supplied, pass it through unchanged. The UI will
own the session-stable seed and decide when to omit it for regeneration.

Do not use the current time independently in both the adapter and solver. The
solver's returned seed must be the only value displayed and retained, ensuring
the visible seed reproduces the shown board through the same generation API.

### 1.3 Add adapter integration tests

Add `draw/board-preview.test.js` using Bun test. Use fixed seeds except for one
test that verifies an omitted seed is returned.

Cover:

* hex, square, and rhombus each return a solved SVG;
* output contains exactly 100 `data-tile-fill="true"` paths;
* output contains production palette fills plus red and blue stroke colors;
* explicit red and asymmetric blue data produce separate red/blue definitions;
* blue geometry reaches its definition without a second reflection;
* the same seed and inputs return identical SVG text;
* rhombus generation accepts and renders a representative non-default angle;
* the returned seed equals a supplied seed; and
* omitted seed generation returns a nonempty seed.

Update `package.json` so `npm run test:draw` includes the new test file. Keep the
existing geometry and path-data tests in that suite.

### Phase 1 acceptance

* Preview generation is testable without importing the DOM-heavy `draw/app.js`.
* A fixed-seed preview is deterministic and contains 100 production-rendered
  fills.
* The adapter bundles for the browser and has no server-only dependency.

## Phase 2: Add modal markup and application state

### 2.1 Add the Preview entry point

In `draw/index.html`, add a secondary `Preview` button to the existing toolbar
actions near `Path data`. Give it `aria-haspopup="dialog"` and point
`aria-controls` at the new preview dialog.

Preserve the existing Undo, Redo, Delete, Path data, and Clear behavior and
logical tab order. Check the toolbar at mobile widths because the action row is
already dense.

### 2.2 Add a dedicated preview dialog

Add a separate native `<dialog id="preview-dialog">`; do not reuse the path
data dialog. Include:

* a heading such as `10 x 10 preview`;
* an icon close button with an accessible label and tooltip;
* a seed label and read-only `<output>`;
* an `aria-live` status/error element;
* a dedicated SVG preview surface; and
* `Regenerate` and `Download SVG` command buttons.

The dialog should open even when generation fails so the error has enough
space and a predictable focus context. `Download SVG` begins disabled and is
enabled only when the current render succeeds.

### 2.3 Add preview state to `draw/app.js`

Track only modal-specific data:

```js
preview: {
  seed: null,
  svg: null,
  snapshot: null,
}
```

The exact nesting can follow existing state style. The snapshot should contain
shape, optional rhombus angle, and freshly normalized red/blue path strings.
It should not retain mutable path objects.

The seed survives dialog close and ordinary Preview clicks for the rest of the
page session. It resets naturally on page reload. Closing the dialog may clear
the rendered DOM if useful, but must not clear the retained seed.

### Phase 2 acceptance

* Preview is reachable by mouse, touch, and keyboard.
* The modal has distinct, accessible preview, regeneration, download, and close
  controls.
* Seed and preview state are isolated from path editing and undo/redo state.

## Phase 3: Wire snapshot, regenerate, error, and download flows

### 3.1 Capture fresh Studio paths

On Preview click, compute both paths synchronously from the current editing
state:

```js
serializePath(normalizeEditorPath(currentPath("red")))
serializePath(normalizeEditorPath(currentPath("blue")))
```

Do not rely only on `state.normalizedPathData`; an animation-frame render may
still be pending after the most recent pointer event. Capture the active shape
and include the angle only for rhombus.

Store this immutable snapshot before invoking the adapter. Reopening Preview
after further edits replaces the snapshot but passes the retained seed, giving
the same placement arrangement with new edge geometry.

### 3.2 Render and insert the SVG

Create one app-level function that accepts the stored snapshot and either the
retained seed or a request for a fresh seed. It should:

1. Clear any prior error and disable Download.
2. Invoke the preview adapter.
3. Store and display the returned seed.
4. On failure, clear stored SVG and the preview surface, then show a concise
   message containing the solver status.
5. On success, store the exact SVG string and replace the preview surface with
   its single SVG root.
6. Enable Download only after successful insertion.

Parse the owned renderer output with `DOMParser(..., "image/svg+xml")`, verify
that the root is an SVG rather than `parsererror`, and import it into the
document before `replaceChildren()`. Treat parse failure like any other render
failure. This keeps arbitrary `innerHTML` out of the app and gives the inserted
SVG a clear validation point.

Open the dialog as part of the Preview flow even if adapter or DOM parsing
fails. Log unexpected exceptions to the console while keeping user-facing text
brief.

### 3.3 Implement stable seed and Regenerate

Ordinary Preview behavior:

* if no session seed exists, omit it and store the adapter's resolved seed;
* otherwise pass the stored seed;
* never replace a valid stored seed merely because the paths or shape changed.

Regenerate behavior:

* retain the snapshot from the current modal session;
* omit the prior seed when calling the adapter so it resolves a fresh one;
* store and display the newly returned seed; and
* replace the current board rather than appending another SVG.

Disable Regenerate only while generation is actively executing. Generation is
currently synchronous and fast, so a loading animation or worker is not
required. Keep the function boundaries compatible with adding asynchronous
generation later if board size becomes configurable.

### 3.4 Implement exact SVG download

Download the stored SVG string, not a reserialized copy of the inserted DOM.
This preserves the production renderer's deterministic output exactly.

Use a UTF-8 SVG Blob and a temporary object URL. Trigger a temporary anchor
with a stable filename such as `tesselations-<shape>-10x10.svg`, then revoke the URL
and remove the anchor after the click. Do not include the raw random seed in
the filename unless it is sanitized first.

If no successful SVG is stored, keep Download disabled and make its handler a
no-op. A failed regeneration must clear the previously stored SVG so the user
cannot accidentally download stale output under the new visible seed.

### 3.5 Maintain dialog lifecycle and focus

Use `showModal()` only when the dialog is not already open. Let native Escape
and the close form/button handle dismissal. On close, clear transient status
text but retain the session seed. Verify that focus returns to the Preview
button after ordinary close and remains within the dialog after Regenerate or
Download.

### Phase 3 acceptance

* First Preview creates a board and visible seed; later Preview clicks reuse
  that seed.
* Editing either path and reopening Preview changes edge geometry without
  changing placements.
* Regenerate changes the visible seed and board, using the same modal snapshot.
* Failures cannot leave a stale visible or downloadable SVG.
* Downloaded bytes equal the stored renderer output.

## Phase 4: Style the responsive preview experience

### 4.1 Extend existing dialog styles

Reuse the path dialog's border, radius, backdrop, heading, and button language
without nesting decorative cards. Give the preview dialog its own wider,
viewport-constrained dimensions.

The preview surface should:

* provide a white background for the production palette;
* constrain width and height to the viewport;
* allow the renderer's native aspect ratio to determine layout;
* center the SVG without imposing a square crop;
* use overflow behavior that keeps extreme valid path bounds inspectable; and
* retain stable dimensions while status and seed text change.

Style the inserted SVG with `display: block`, `width: 100%`, and a
viewport-relative `max-height`. Do not override its production fills, strokes,
stroke width, or `viewBox`.

### 4.2 Make seed and actions robust

Render the seed in a compact monospace output that can wrap or scroll without
forcing the modal wider than the viewport. Keep the action row usable on small
screens; allow text buttons to wrap to another row rather than shrink labels
until they overflow.

Ensure error text has a stable minimum height and does not overlap the SVG or
actions. Continue using the app's existing focus-visible treatment and color
contrast conventions.

### Phase 4 acceptance

* Hex, square, acute rhombus, and obtuse rhombus boards fit without clipping or
  distortion on desktop and mobile.
* Seed, error text, and all actions remain readable at 320 px width and short
  viewport heights.
* Adding Preview does not make the main toolbar overlap or overflow.

## Phase 5: Full verification and documentation cleanup

### 5.1 Run automated verification

Run:

```sh
npm run test:draw
npm test
bun build draw/index.html --outdir /tmp/tesselations-draw-preview-build
```

The production suite is required because the browser adapter imports solver
and renderer modules directly. The explicit browser build verifies that Bun
continues to resolve the cross-directory TypeScript graph.

### 5.2 Verify in the browser

Start the Studio with `npm run draw` and use browser automation/screenshots at
desktop and mobile viewports. Check:

* Preview opens with a nonblank 100-cell board and visible seed.
* The modal closes by its button and Escape, with sensible focus restoration.
* Reopening uses the same seed and board placements.
* Red and independently edited blue paths both appear correctly.
* Regenerate changes the seed and replaces the board.
* Download produces a parseable SVG matching the displayed board.
* Hex, square, and representative acute/obtuse rhombus previews are correctly
  framed.
* Large path excursions are included by the renderer's `viewBox`.
* Desktop and 320 px mobile layouts have no overlap, clipping, or horizontal
  page overflow.

For canvas/image-level verification, load or screenshot the inserted SVG and
confirm it has non-background pixels across the expected board area rather
than relying only on DOM presence.

### 5.3 Keep scope focused

Update README only if the Studio controls are documented there already and the
new workflow would otherwise be misleading. Do not add a CLI preview command,
server endpoint, configurable board dimensions, editable seed field, live
preview, or generalized SVG export framework in this task.

### Phase 5 acceptance

* All production, CLI, and Studio tests pass.
* The Studio browser bundle builds without Node-only code.
* Automated browser verification covers interaction, responsive layout, and
  nonblank SVG rendering.
* The worktree contains no generated SVG, browser-build, or screenshot artifacts
  outside the designated temporary/test artifact locations.

## Expected files

* `draw/board-preview.js`: pure production solver/renderer adapter.
* `draw/board-preview.test.js`: deterministic adapter integration tests.
* `draw/index.html`: Preview button and modal markup.
* `draw/app.js`: snapshot, seed, dialog, regeneration, error, and download
  behavior.
* `draw/styles.css`: responsive modal and SVG presentation.
* `package.json`: include the new adapter test in `test:draw`.

Existing rhombus changes in the worktree are a dependency of the three-shape
preview and must not be reverted or refactored as part of this task.
