# Fundamental path drawing app implementation plan

## Goal

Build a dependency-free, no-framework web app for drawing a fundamental edge
path and previewing that path on all eight unrotated Tesselations tile types. Serve
the app with `Bun.serve`, update the editor and previews during pointer input,
apply modest smoothing, and guarantee an exact A-to-B path by orienting and
completing incomplete strokes.

The implementation must follow the decisions recorded in `research.md`:

* render stroked tile boundaries only, using the existing red and blue styles;
* show tile types `0..7` at rotation `0`;
* clear to the straight A-to-B baseline;
* allow drawing in either direction by connecting the raw endpoint nearest A to
  A and treating the other endpoint as the B end;
* dynamically frame large path excursions in every preview;
* provide path import and export; and
* add opt-in Bun scripts without changing the existing default Node test flow.

No changes are required in `src/svg/*`, the solver, CLI, or public library API.
Those files currently have unrelated working-tree changes and must be left
untouched.

## Target file layout

```text
draw/
  server.js
  index.html
  app.js
  geometry.js
  styles.css
  geometry.test.js
package.json
```

`geometry.js` will contain pure data and SVG-geometry operations. `app.js` will
own DOM construction, pointer state, and browser-only import/copy behavior.
This keeps most behavior directly testable with `bun test`.

## Phase 1: Scaffold the Bun app and static interface

### Add the Bun server

Create `draw/server.js` as a plain JavaScript Bun entry point:

1. Import `draw/index.html` as an HTML asset.
2. Pass it as the `/` route to `Bun.serve`.
3. Use `PORT` when supplied and otherwise default to `3000`.
4. Enable the development asset pipeline so linked JavaScript and CSS are
   bundled and browser HMR is available.
5. Log the actual `server.url` once listening.

There is no backend API and no mutable server state. All drawing and rendering
remain in the browser.

### Add package scripts

Update `package.json` with opt-in commands:

```json
"draw": "bun --hot draw/server.js",
"test:draw": "bun test draw/geometry.test.js"
```

Do not add dependencies, replace `package-lock.json`, change the Node engine,
or fold Bun tests into the existing `npm test` command.

### Build the application shell

Create semantic markup in `draw/index.html` for:

* a compact top toolbar with the tool name, clear action, and path-data action;
* the SVG drawing area with a visible A/B baseline and endpoint markers;
* a live status region that can announce input/import errors accessibly without
  shifting the layout;
* an eight-item tile preview grid; and
* a native `<dialog>` for path import/export with a textarea plus import, copy,
  and close commands.

The first viewport should be the actual drawing tool, not a landing page or
feature explanation. Controls need accessible names, visible focus states, and
tooltips/titles where an icon or compact symbol is not self-explanatory.

### Phase 1 acceptance criteria

* `npm run draw` starts `Bun.serve` and serves the app at the logged URL.
* HTML, CSS, and JavaScript assets load through Bun without 404 or MIME errors.
* The page contains the editor, eight stable preview hosts, and path-data
  dialog at both desktop and mobile widths.
* The existing package install and `npm test` workflow remain unchanged.

## Phase 2: Implement pure path and tile geometry

### Define coordinate conventions

In `draw/geometry.js`, export constants for a fixed editor coordinate system:

* a stable SVG `viewBox`;
* A and B on a horizontal baseline with enough drawing room above and below;
* a normalized preview path baseline `(0,0) -> (1,0)`; and
* the six flat-top unit-hex vertices in the same direction order as
  `src/svg/geometry.ts`.

Use finite plain `{ x, y }` points throughout. Keep screen-to-editor conversion
in `app.js`; pure helpers should not depend on DOM classes.

### Filter and orient pointer samples

Implement pure helpers that:

1. reject non-finite points;
2. remove consecutive samples closer than a configurable minimum distance;
3. retain the final pointer-up sample even when it is near the previous sample;
4. compare both raw endpoints to A; and
5. reverse the point array when its last endpoint is strictly nearer A than its
   first endpoint.

On an equal-distance tie, preserve the original order for deterministic output.
Orientation must happen before endpoint snapping, completion, or smoothing.

### Complete and smooth the stroke

Represent the rendered path as structured commands instead of immediately
building a string:

```js
{
  start: { x, y },
  commands: [
    { kind: "line", end: { x, y } },
    { kind: "quadratic", control: { x, y }, end: { x, y } },
  ],
}
```

Build it with these rules:

1. No user samples returns `M A L B`.
2. A one-point stroke produces straight completion through that point, avoiding
   duplicate zero-length commands.
3. If the oriented first sample is within the snap radius of A, replace it with
   exact A; otherwise prepend a distinct straight A-to-sample line.
4. Apply the equivalent rule at B.
5. Smooth only the user-stroke portion with midpoint quadratic commands.
6. Keep any added A/front and back/B completion segments as explicit lines so
   they cannot bow under smoothing.
7. Preserve exact A and B as the final structured path endpoints.

Provide deterministic number formatting and serialization to absolute SVG
`M`, `L`, and `Q` commands. Normalize negative zero and limit precision enough
to keep path data readable without visible loss.

### Normalize the editor path

Add a pure affine transformation that maps editor A to `(0,0)` and editor B to
`(1,0)`. Transform the path start, line endpoints, quadratic controls, and
quadratic endpoints. Serialize this normalized form as the canonical gallery
and export `d` value.

Although the current editor baseline is horizontal, implement this from its
two endpoints rather than scattering width constants through the code.

### Reproduce tile labels

Implement the rotation-zero tile label formula from `src/model/tile.ts`:

```text
[red s0, red s1, red s2, blue -s2, blue -s1, blue -s0]
```

where bit `i` of tile type `0..7` selects `si`. Validate the tile type and
return immutable/read-only-by-convention label data. Do not import compiled
`dist` files or browser-bundle the TypeScript library merely for this formula.

### Compute edge transforms

For each unit-hex edge, return the six-number SVG matrix that composes:

1. blue reflection over the normalized baseline;
2. 180-degree sign reversal when sign is `-1`; and
3. uniform scale, rotation, and translation from the unit baseline to the edge.

The helper must match these local expectations before edge placement:

```text
red/+1  (x, y)
red/-1  (1-x, -y)
blue/+1 (x, -y)
blue/-1 (1-x, y)
```

Add deterministic matrix formatting suitable for an SVG `transform`
attribute.

### Compute shared preview bounds

Derive conservative path bounds from every structured point and quadratic
control point; quadratic curves remain inside the convex hull of those points.
For every label used across tile types `0..7`, transform those points onto the
corresponding edge and union the results with the regular hex vertices.

Expand the shared bounds for stroke width and visual padding, then produce one
common gallery `viewBox`. Enforce a stable minimum view box based on the regular
hex so a near-baseline path does not make tiles jump larger. The common bounds
ensure all eight previews retain equal scale while large excursions remain
visible.

### Phase 2 tests

Create `draw/geometry.test.js` using `bun:test`. Cover:

* all eight exact tile label arrays against the production model convention;
* rejection of invalid tile types and non-finite points;
* point filtering, last-sample retention, endpoint orientation, and tie order;
* zero-, one-, two-, and many-point path construction;
* exact A/B snapping and explicit front/back completion lines;
* endpoint preservation through smoothing;
* deterministic normalized path serialization;
* all four color/sign local transforms, including off-baseline points;
* mapping normalized A/B to each of the six hex edge endpoints;
* finite matrices and bounds for every edge of all eight tile types; and
* view-box expansion for paths far above and below the baseline.

### Phase 2 acceptance criteria

* Every pure geometry behavior passes under `npm run test:draw`.
* Every completed path begins exactly at A and ends exactly at B.
* Drawing B-to-A yields the corresponding A-to-B sample order.
* All eight preview label sets match `orientedTile(tileType, 0)` semantics.
* Bounds contain every transformed path point/control and all hex vertices.

## Phase 3: Build the live SVG editor and previews

### Initialize the editor

In `draw/app.js`, populate the editor SVG with stable elements created once:

* background/hit region;
* baseline;
* A and B endpoint markers and labels;
* a raw-stroke layer while actively drawing, if useful for feedback; and
* the final completed/smoothed path.

Initialize state to no user samples, which renders the straight A-to-B path.
The clear action returns to the same state and updates the previews immediately.

### Create the preview gallery once

For tile types `0..7`:

1. Create one preview SVG with a stable aspect ratio and shared initial
   `viewBox`.
2. Add a faint regular-hex guide.
3. Add a local `<defs><path></path></defs>` source or reference a source scoped
   safely to that SVG.
4. Create six `<use>` nodes with the geometry matrix, red/blue stroke, round
   caps/joins, and useful `data-tile-type`, `data-edge`, `data-color`, and
   `data-sign` attributes.
5. Add a concise visible type label `0` through `7` outside the artwork area.

Create these nodes once. Live rendering should update source `d` values and
shared view boxes, not rebuild the gallery DOM.

### Wire pointer input

Use Pointer Events on the editor SVG:

1. On primary `pointerdown`, replace the prior stroke, call
   `setPointerCapture`, convert client coordinates with
   `getScreenCTM().inverse()`, and record the first point.
2. On captured `pointermove`, append distance-filtered coalesced events when
   available, then request a render.
3. Coalesce UI work behind a single `requestAnimationFrame`; multiple pointer
   events before that frame only update state.
4. On `pointerup`, append the exact release location, release capture, and force
   a final scheduled render.
5. On `pointercancel` or lost capture, retain the stroke accumulated so far,
   clear active-pointer state, and render a completed path.
6. Ignore secondary pointers and non-primary mouse buttons.

Apply `touch-action: none` only to the drawing SVG. Do not prevent scrolling or
selection across the rest of the page.

### Render one frame

Each animation-frame render should:

1. filter/orient the current samples;
2. build the smoothed and completed editor path;
3. serialize it for the editor;
4. normalize and serialize it for previews/export;
5. update each preview source path;
6. recompute and apply the common dynamic preview view box; and
7. update the path-data textarea only when the dialog is open, avoiding cursor
   disruption during import editing.

The computation is small (48 transformed uses), so no worker or canvas cache is
needed.

### Phase 3 acceptance criteria

* Mouse, pen, and touch use the same pointer path and pointer capture behavior.
* Tile previews visibly update during the stroke, limited to one DOM update per
  animation frame.
* Starting near either A or B produces the same directed A-to-B result after
  orientation.
* Starting or ending away from the markers produces visibly straight completion
  segments.
* Clear restores a straight baseline and all eight baseline-shaped previews.
* The preview grid does not reflow or clip when the path changes substantially.

## Phase 4: Add path import and export

### Define the interchange contract

The textarea value is a standalone SVG path `d` string whose baseline is
normalized from `(0,0)` to `(1,0)`. Export uses only absolute `M`, `L`, and `Q`
commands and exact normalized endpoints.

Import should accept general browser-supported open SVG path data, including
the current mixture of cubic and relative commands in `src/svg/path.ts`. Because
the app intentionally has no SVG parser dependency, use an offscreen/native
`SVGPathElement` to validate and sample imported geometry.

### Import behavior

On import:

1. Set the candidate `d` on an unattached or visually hidden SVG path.
2. Reject empty, non-finite, zero-length, closed-only, or browser-invalid data
   with an inline dialog error; do not alter the current drawing.
3. Read total length and sample the path at a modest fixed spatial interval,
   always including lengths `0` and `totalLength`.
4. Treat the sampled first and last points as the imported source baseline.
5. Reject coincident source endpoints because they cannot define A-to-B
   normalization.
6. Apply a similarity transform mapping the imported start to editor A and end
   to editor B, preserving perpendicular shape and source direction.
7. Store the transformed samples as the new stroke, close the dialog, and
   render immediately.

Sampling means import/export of arbitrary cubic or arc data is visually close
but not command-for-command lossless. The app's own exported `M/L/Q` data will
also be resampled on reimport. This limitation should be stated concisely near
the import field or in its accessible description.

### Export and copy behavior

Opening the path-data dialog should populate the textarea with the current
normalized `d`. Make the value selectable/editable for import. The copy action
uses `navigator.clipboard.writeText()` when available and reports success or
failure in the dialog status region; retain normal text selection as a fallback
when clipboard permission is unavailable.

Keep the latest valid drawing when a user edits invalid path data or closes the
dialog without importing.

### Phase 4 acceptance criteria

* Export always starts at normalized `(0,0)` and ends at `(1,0)`.
* The copy command copies the current normalized `d` without changing state.
* Import accepts the existing `fundamentalPath` syntax and redraws a visually
  equivalent normalized path.
* Invalid, empty, zero-length, and closed-loop-only inputs show a useful error
  and preserve the prior drawing.
* Importing a path whose baseline is angled or reversed still maps its declared
  start to A and declared end to B.

## Phase 5: Finish responsive styling and accessibility

### Visual layout

Implement a restrained, work-focused interface in `draw/styles.css`:

* keep the editor compact but large enough for accurate pointer input;
* use a two-region desktop layout and a single-column mobile layout;
* use the eight previews as repeated items with at most an 8px radius;
* avoid nested cards, decorative gradients, oversized headings, and ornamental
  backgrounds;
* keep editor and preview SVG dimensions stable with `aspect-ratio`, explicit
  grid tracks, and responsive min/max sizes;
* use a neutral page palette while preserving the canonical red/blue strokes;
  and
* ensure long imported path data wraps or scrolls inside the dialog rather than
  expanding the layout.

The actual drawn Tesselations geometry is the page's primary visual asset. No stock
or decorative image is needed.

### Accessibility and interaction details

* Associate every control with an accessible label.
* Provide keyboard activation for clear, path-data, import, copy, and close.
* Make dialog focus behavior native and return focus to its opener.
* Give the drawing SVG an accessible name and concise description.
* Ensure endpoint labels and strokes have sufficient contrast.
* Respect `prefers-reduced-motion`; no animation beyond immediate drawing is
  necessary.
* Make error/success announcements polite and avoid continuously announcing
  every pointer frame.

### Phase 5 acceptance criteria

* No content overlaps or escapes at representative mobile and desktop widths.
* Preview art remains equally scaled and fully visible after large excursions.
* All commands are reachable and operable by keyboard.
* Focus indicators, dialog focus handling, and status announcements work.
* The editor supports touch drawing without disabling page scroll elsewhere.

## Phase 6: Integration and visual verification

### Automated checks

Run:

```sh
npm run test:draw
npm test
git diff --check
```

Also verify a production-mode Bun start, or at minimum start the exact
`npm run draw` command and request `/` plus its generated assets successfully.

### Browser verification

Start the Bun development server and inspect the actual app with browser
automation at minimum at:

* desktop: approximately `1440x900`;
* mobile: approximately `390x844`; and
* one intermediate/tablet width.

Exercise and capture evidence for:

1. Initial straight A-to-B state and all eight unrotated tile types.
2. A normal A-to-B freehand stroke with visible smoothing.
3. A B-to-A stroke that is automatically oriented to A-to-B.
4. A stroke beginning and ending away from both endpoints, showing straight
   completion segments.
5. A tall excursion that expands the common preview framing without clipping.
6. Clear/reset.
7. Export/copy and import of both exported data and the repository's current
   cubic/relative `fundamentalPath`.
8. Invalid import error handling.
9. Touch-emulated pointer input and mobile dialog layout.

Inspect the browser console for runtime errors. Check SVG pixels/screenshots to
confirm every preview is nonblank, red/blue edge transforms differ correctly,
labels do not overlap art, and no control or text overlaps at any viewport.

### Final acceptance criteria

* The app is served by `Bun.serve` with no React, framework, or added runtime
  dependency.
* Drawing rerenders the editor and all eight tile types in real time.
* Smoothing is visible but modest, with exact A/B endpoints.
* Either drawing direction is accepted by orienting the nearest endpoint to A.
* Incomplete paths receive straight front/back completion segments.
* Previews are rotation-zero stroked tiles and dynamically show the entire path.
* Normalized path import/export works with clear validation behavior.
* Bun geometry tests and the existing full Node test suite pass.
* Desktop and mobile browser verification finds no blank SVGs, clipping,
  overlap, inaccessible controls, or console errors.
