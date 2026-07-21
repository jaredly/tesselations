# Fundamental path drawing app research

## Summary

This can be a small, dependency-free browser app backed by `Bun.serve`. SVG is
the best fit for both the drawing surface and the eight previews: the input is
already destined to become SVG path data, the existing renderer places one
fundamental path on each hex edge with affine transforms, and SVG pointer
coordinates remain resolution independent.

The recommended shape is a standalone `draw/` directory containing a Bun
server, one HTML file, CSS, and plain browser JavaScript. Bun can import the HTML
as a route and bundle its linked JavaScript and CSS automatically; this avoids a
hand-written static-file server without introducing a framework or runtime
dependency. The installed Bun version is `1.3.14`, which supports this setup.
Bun documents HTML imports in `Bun.serve({ routes: ... })` as its supported
full-stack/static asset path ([Bun full-stack server documentation](https://bun.com/docs/bundler/fullstack)).

All drawing and tile rerendering should happen in the browser. No API endpoint,
websocket, or server round trip is needed while the pointer moves.

## Relevant repository behavior

The app should reproduce the existing model and renderer conventions rather
than invent a second interpretation of the tiles:

* `src/model/tile.ts` defines tile types `0..7`. The three low bits select the
  signs of red edges `0,1,2`; blue edges `3,4,5` use those signs in reverse
  order and negated: `[R s0, R s1, R s2, B -s2, B -s1, B -s0]`.
* The requested gallery needs only rotation `0` unless rotation controls are
  added. Rendering the eight base types therefore does not require all 48
  oriented states.
* `src/svg/geometry.ts` uses a flat-top hexagon. Directions `0..5` traverse its
  six vertices consecutively, and `edgePathTransform()` maps the fundamental
  path onto each side.
* Red uses the source path as drawn. Blue reflects it vertically across its
  local baseline before edge placement.
* A negative sign reverses the arrow with a 180-degree rotation, not merely by
  swapping the endpoint labels. This behavior is covered by
  `test/svg-geometry.test.ts`.
* The current renderer emits the open path as stroked `<use>` elements. At HEAD,
  tile fills from task `0663r-fills` have been researched and planned but are
  not implemented in `src/svg/render-board.ts`.
* The repository is currently a strict TypeScript/Node package with no runtime
  dependencies, no browser code, and no Bun scripts. `package.json` has an npm
  lockfile and declares Node `>=22`; Bun should be added for this tool without
  unnecessarily converting the existing library or test runner.

The existing `fundamentalPath` has artwork-specific coordinates and a baseline
from `p0 = (-0.20248701, -7.888353)` to
`p1 = (12.621706, -7.888353)`. The editor should not force users to draw in
those coordinates. It should use a simple local baseline such as `A=(0,0)` and
`B=(1,0)` internally, then scale that normalized path onto preview edges.

## Recommended file layout

```text
draw/
  server.js       Bun.serve entry point
  index.html      application structure and SVG hosts
  app.js          pointer interaction and rendering
  geometry.js     pure smoothing, tile-label, and transform helpers
  styles.css      responsive application styling
  geometry.test.js
package.json      add draw and draw:test scripts
```

Keeping pure geometry outside `app.js` makes the important behavior testable
without a DOM. This is a small app, so further component or state abstraction
would add more structure than value.

The server can use the Bun-supported HTML route form:

```js
import page from "./index.html";

const server = Bun.serve({
  routes: { "/": page },
  development: true,
});

console.log(`Drawing app: ${server.url}`);
```

`index.html` can link `app.js` and `styles.css`; Bun processes both through the
HTML import. A script such as `bun --hot draw/server.js` reloads server modules,
while Bun's full-stack development server supplies browser HMR for bundled
assets. Bun's standalone `--hot` behavior by itself does not refresh a browser,
so the HTML-route development server is the relevant feature here
([Bun HMR documentation](https://bun.com/docs/bundler/hot-reloading)).

## Interaction model

Use one compact SVG drawing area with a visible horizontal baseline, fixed A
and B markers, and a generous invisible hit target. Pointer Events support
mouse, pen, and touch through one code path.

1. On `pointerdown`, clear the previous raw stroke, capture the pointer, convert
   the event through the SVG's screen transformation, and record the first
   point.
2. On `pointermove`, append a point only after it is a small screen-space
   distance from the prior accepted point. Schedule at most one render per
   animation frame.
3. On `pointerup` or `pointercancel`, release capture, accept the last point,
   and perform a final render.
4. A clear command resets to a straight A-to-B path (or to no user stroke plus
   the two completion segments; this is an open product choice below).

The pointer samples should be stored in editor coordinates, then normalized
relative to A and B. The drawing surface should use `touch-action: none` only on
the SVG itself so touch drawing does not scroll the page while the rest of the
page remains normally scrollable.

The gallery should contain eight equal-size previews labeled `0` through `7`,
laid out in a responsive grid. Every accepted pointer sample rerenders the
editor stroke and all eight previews in the same animation frame. One shared
`<path>` in gallery `<defs>` plus 48 `<use>` elements (six per tile) is enough;
changing its `d` attribute updates the whole gallery.

## Completing incomplete paths

Completion should be deterministic and should not mutate the user's samples:

```text
displayed points = [A?] + smoothed user points + [B?]
```

Prepend an exact A only when the first smoothed/user point is outside a small
snap radius around A. Otherwise replace that endpoint with exact A. Apply the
same rule to B. This avoids tiny almost-zero connector segments and guarantees
that the path's mathematical endpoints are exactly A and B.

The added front and back pieces should remain explicit straight `L` segments,
as requested. Smoothing only the user-drawn interior prevents a completion
segment from bowing away from A or B. With no user samples, the fallback is the
single straight segment `M A L B`.

Do not automatically reverse a B-to-A stroke. The task describes a directed
path from A to B, and silently reversing input would also reverse intentional
arrow artwork. If reverse-drawing support is desired, it should be an explicit
decision.

## Modest smoothing

A small fixed pipeline is preferable to a configurable signal-processing UI:

1. Distance-filter raw samples to remove pointer jitter and excessive events.
2. Preserve the first and last user samples exactly.
3. Convert the remaining polyline to a midpoint-based quadratic SVG path: use
   each interior point as a `Q` control and the midpoint to the next sample as
   its endpoint, then finish at the final sample.

This is inexpensive enough for every animation frame, rounds small pointer
jitter, and is less prone to overshoot than a general cubic spline. It also
keeps the source as native SVG commands, so the same `d` value can be reused by
all previews. The distance threshold should be expressed in editor units after
screen-to-SVG conversion; roughly 2 CSS pixels at the rendered editor size is a
reasonable initial value.

The straight completion segments must be serialized separately from the
smoothed user subpath. If there are too few user points for a quadratic curve,
fall back to lines.

## Preview geometry

Normalize the completed source baseline to `(0,0) -> (1,0)`. For each hex side
`start -> end`, apply the same operation order as the production renderer:

1. reflect local `y` for blue;
2. rotate 180 degrees around the baseline midpoint for sign `-1`; and
3. uniformly scale, rotate, and translate the unit baseline onto the hex side.

With a normalized source point `(x,y)`, the four local variants are:

| Color/sign | Local point before edge placement |
|---|---|
| red, `+1` | `(x, y)` |
| red, `-1` | `(1-x, -y)` |
| blue, `+1` | `(x, -y)` |
| blue, `-1` | `(1-x, y)` |

These formulas are the normalized equivalent of `edgePathTransform()` and are
useful as direct unit-test expectations. An SVG transform matrix can express
each composition, allowing every preview side to remain a `<use>` of the shared
path.

Use the renderer's established stroke colors (`#d32f2f` red and `#1976d2`
blue), round caps and joins, and a faint regular-hex guide. Stable preview
dimensions and `viewBox` values will keep the gallery from shifting as the path
changes. The view boxes need enough fixed padding for expected excursions from
the baseline; clipping behavior for very large excursions is an open question.

## State and scope

The minimum application state is:

```js
{
  rawPoints: [],
  activePointerId: null,
  framePending: false,
}
```

There is no need for persistence or server state in the first version. Keeping
the exact generated `d` visible or downloadable is also outside the stated
requirements, though a copy action would make experimentation more useful if
desired later.

The app should not import `src/svg/path.ts` as its initial value. The browser
tool is an editor for arbitrary new paths, while the current literal uses a
different coordinate system. A future import/export feature can normalize the
existing path through structured commands after task `0663r-fills` resolves how
path data will be represented.

## Testing and verification

Pure Bun tests should cover:

1. Tile types `0..7` produce the exact six labels from `src/model/tile.ts`.
2. All four color/sign transformations map normalized A and B to the expected
   oriented endpoints and reflect the off-baseline coordinate correctly.
3. No samples produces exactly `A -> B`.
4. A stroke away from both endpoints gets straight front and back connectors.
5. Samples within the snap radius become exact A/B without tiny connectors.
6. Smoothing preserves user-stroke endpoints, returns finite coordinates, and
   handles one- and two-point inputs.
7. Repeated rendering from identical samples produces identical path data.

Browser verification should exercise mouse and touch/pen-style pointer events,
draw outside both endpoints, clear, resize between desktop and mobile widths,
and confirm that all eight previews update during the stroke. It should also
inspect the SVG at extreme but plausible path heights to catch preview clipping
and layout overlap. The implementation should be visually checked in the actual
browser after starting the Bun server.

The existing `npm test` suite should continue to pass because this tool should
not change solver or renderer behavior. Run the new browser-geometry tests with
`bun test draw` (or the final package script) separately unless the project
chooses to make Bun a required part of the default test command.

## Risks and dependencies

* Duplicating the small tile-label formula in browser JavaScript creates a drift
  risk. A parity test against the eight expected label arrays contains that risk
  without coupling the no-framework app to the TypeScript build output.
* Smoothing SVG commands cannot be transformed point-by-point through a plain
  `<use>`, but this is not necessary: SVG composes the complete path with each
  side's affine matrix.
* If filled tile contours are required, `<use>` elements are insufficient. As
  task `0663r-fills` notes, a true fill needs one closed path made from six
  transformed command sequences. That materially expands this task and should
  be decided before implementation.
* An unconstrained drawing can extend far outside the editor or preview view
  boxes. Either clip intentionally, dynamically fit all previews, or constrain
  input; dynamic fitting gives the least surprising experimentation tool but
  introduces visible zoom changes while drawing.
* Rendering 48 SVG uses on each animation frame is modest. Rebuilding all DOM
  nodes on every pointer event is unnecessary; create them once and update the
  shared source `d` and any computed view box.

## Open questions

1. **Should the eight previews show stroked boundaries only, or the colored
   filled contours planned in task `0663r-fills`?** The current production
   renderer supports only strokes. Strokes keep this task small; filled tiles
   require generating six transformed command sequences per preview.
    - stroked only
2. **Should each tile preview use only rotation `0`, or should the UI also offer
   a shared rotation control?** “Each tile type (0 through 7)” most directly
   implies the eight unrotated base types.
    - unrotated is fine
3. **What should Clear display?** Recommended: the valid straight A-to-B
   baseline, so previews are never geometrically incomplete. An empty editor
   with the implicit connector is visually equivalent but communicates state
   differently.
    - sure
4. **Should users be allowed to start at B and finish at A?** Recommended: no
   automatic reversal; always add A and B connectors in the specified order.
    - yeah it's fine. connect the nearest endpoint to A, start or end doesn't matter
5. **How should large excursions be framed in the previews?** Recommended:
   dynamically compute one shared gallery view box from all transformed path
   bounds, with a stable minimum extent and padding. This shows all artwork but
   can cause zoom changes while drawing.
    - yeah sounds fine
6. **Is path export/import part of the intended “play around” workflow?** It is
   not required by the task. A read-only `d` output plus copy button would make
   successful experiments usable by `src/svg/path.ts`, but coordinate
   normalization and command format need a defined contract.
    - sure
7. **Should the Bun app be part of the default `npm test`/package workflow, or
   remain an opt-in tool?** Recommended: add `draw` and `draw:test` scripts and
   leave the existing Node build/test command unchanged.
    - yeah

## Implementation outline

1. Add the Bun HTML-route server and package scripts.
2. Build the responsive editor/gallery structure and fixed SVG preview groups.
3. Implement pure point filtering, smoothing, completion, tile-label, and
   matrix helpers with Bun tests.
4. Wire pointer capture and animation-frame rendering to the shared SVG path.
5. Verify all eight types against the production tile model and visually test
   desktop/mobile drawing, completion, smoothing, and extreme path shapes.
