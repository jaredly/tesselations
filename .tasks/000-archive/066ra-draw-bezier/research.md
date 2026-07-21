# Editable SVG path research

## Summary

The draw app should replace `rawPoints` as its source of truth with an editable
sequence of cubic Bezier nodes. Each node contains an anchor plus an incoming
and outgoing control handle. Consecutive nodes always serialize as an absolute
SVG `C` segment. A handle is disabled by storing it at exactly the same
coordinate as its owning anchor, which directly implements the requested
command-click deletion behavior.

This is a model change, not only an interaction change. The current app samples
freehand input, filters it, and rebuilds line and quadratic commands on every
render. That process cannot retain stable anchors or handles between edits. The
new node list should be canonical; editor overlays, normalized path data, and
the eight previews should all be derived from it.

Cubic segments are the best common representation for the editor. SVG defines
a cubic segment by its two endpoints and two controls, exactly matching the
requested UI ([SVG 2 paths](https://www.w3.org/TR/SVG/paths.html)). Lines and
quadratics can be converted to equivalent cubics on import, while
`src/svg/path.ts` already uses line/cubic structured commands for production
artwork.

## Current implementation

The app is a dependency-free Bun/browser tool under `draw/`:

* `draw/app.js` owns pointer interaction, preview DOM, and path import/export.
* `draw/geometry.js` owns point filtering, quadratic smoothing, serialization,
  normalization, tile transforms, and conservative preview bounds.
* `draw/index.html` has one editor `<path>`, fixed A/B markers, eight previews,
  and the path-data dialog.
* `draw/geometry.test.js` has 16 passing pure-geometry tests. There are no DOM
  or browser interaction tests.

The current state is:

```js
{
  rawPoints: [],
  activePointerId: null,
  framePending: false,
  normalizedPathData: "M 0 0 L 1 0",
  pathDataDirty: false,
}
```

`currentPath()` filters and orients `rawPoints`, then `buildCompletedPath()`
generates explicit line connectors and midpoint-smoothed quadratic commands.
Starting a new pointer gesture replaces the entire prior drawing. Imports are
accepted by a hidden native `<path>`, sampled with `getPointAtLength()`, and fed
back through the same smoothing pipeline. Consequently, imported command types
and controls are intentionally lost.

The preview side is already suitable for the new editor. It consumes a
normalized `d` string, and `previewViewBox()` conservatively includes path
controls. It only needs to include both controls of each cubic rather than the
single control of a quadratic.

## Recommended path model

Store nodes in editor coordinates so pointer edits do not repeatedly transform
coordinates:

```js
{
  nodes: [
    {
      anchor: { x, y },
      incoming: { x, y },
      outgoing: { x, y },
    },
    // ...
  ],
  interaction: null,
  framePending: false,
  normalizedPathData: "...",
  pathDataDirty: false,
}
```

For nodes `i` and `i + 1`, the segment is:

```text
P0 = nodes[i].anchor
C1 = nodes[i].outgoing
C2 = nodes[i + 1].incoming
P3 = nodes[i + 1].anchor
```

and serializes as `C C1.x C1.y C2.x C2.y P3.x P3.y`.

The first and last anchors should remain exact `POINT_A` and `POINT_B`. The
initial/cleared state has only those two nodes, with all handles collapsed onto
their respective anchors. Its cubic is geometrically the straight A-to-B
baseline, and no handles are visible.

This invariant keeps all paths valid for tile placement:

* there are always at least two nodes;
* node 0 is exactly A and the last node is exactly B;
* every coordinate is finite; and
* a collapsed handle equals its owning anchor exactly.

The model deliberately does not need separate line and cubic segment variants.
A straight segment is a cubic whose outgoing handle equals its start and whose
incoming handle equals its end. This also makes a deleted handle recoverable:
dragging the curve can move the collapsed handle away from its anchor again.

## Editor rendering and hit testing

Render one visual path from the node model, plus an editor overlay containing:

* one anchor marker per node;
* one circle for every non-collapsed incoming/outgoing handle;
* faint handle lines from each visible handle to its owning anchor; and
* a wide transparent stroked path per cubic segment for hit testing.

Segment-specific hit paths are preferable to one hit path because the event
target immediately identifies the segment to split or reshape. Put hit paths
above the visible curve but below anchor and handle targets. Visible controls
can remain small while transparent hit circles provide a roughly 10 CSS-pixel
pointer target. Pointer capture should stay on the stable editor `<svg>`, so
rerendering overlay children cannot cancel an active drag.

Every interactive element should carry its node/segment index in `data-*`
attributes. Convert client coordinates through `editor.getScreenCTM().inverse()`
as the app does today. Continue coalescing visual work through one
`requestAnimationFrame`; edits mutate the model immediately and rendering only
derives DOM from that model.

The path's cursor should communicate direct manipulation rather than freehand
drawing. Handle and anchor targets should use a move cursor. The editor title,
description, section heading, and status strings currently describe freehand
drawing and will need corresponding edits.

## Pointer interactions

Use one explicit interaction record captured on primary-button
`pointerdown`:

```js
{
  pointerId,
  kind: "anchor" | "incoming" | "outgoing" | "curve",
  nodeIndex,
  segmentIndex,
  t,
  startPointer,
  startNodes,
}
```

Always derive the current edit from the pointer-down snapshot and total pointer
delta. This avoids accumulating rounding error across coalesced move events.

### Dragging an anchor

Move an interior anchor and both of its handles by the same delta. Translating
the handles with the anchor preserves the local curve shape. A and B should be
fixed unless endpoint editing is explicitly requested.

### Dragging a control handle

Move only the selected handle. Do not mirror, align, or length-couple the
opposite handle by default; the task asks for control-point adjustment but does
not establish a smooth-node constraint. Independent handles also support
cusps, which are useful for arrow-like tile edges.

### Dragging the curve

First find the closest parameter `t` on the targeted cubic to the pointer-down
position. A practical deterministic solver is a coarse scan of 24-32 values,
followed by a few bounded Newton or interval-refinement steps on squared
distance. Native `getPointAtLength()` can locate points along a whole path but
does not provide the cubic parameter needed for exact control adjustment.

For a cubic at fixed `t`, only the two controls move. Let pointer displacement
be `D` and the control Bernstein weights be:

```text
w1 = 3 * (1 - t)^2 * t
w2 = 3 * (1 - t) * t^2
u  = w1^2 + w2^2
```

Then apply:

```text
C1' = C1 + (w1 / u) * D
C2' = C2 + (w2 / u) * D
```

This is the minimum-total-control-motion solution to
`w1 * deltaC1 + w2 * deltaC2 = D`, so the selected curve point follows the
pointer exactly while the nearer handle takes more of the adjustment. It also
reactivates collapsed handles naturally.

The formula becomes ill-conditioned as `t` approaches 0 or 1 because controls
have almost no influence at an endpoint. Anchor hit targets should intercept
that area. The implementation should additionally reject curve drags below a
small denominator threshold rather than producing a large handle jump.

### Gesture conflicts

`dblclick` is delivered after two click sequences, so a path `pointerdown`
should not alter controls until movement passes a small drag threshold. A
stationary double-click then only inserts a node. Node and handle targets should
stop propagation so they do not also begin a curve drag or insertion.

## Adding a point without changing the curve

Double-clicking a segment should insert an anchor at the closest `t` and split
the cubic exactly using De Casteljau subdivision. For `P0, C1, C2, P3`:

```text
Q0 = lerp(P0, C1, t)
Q1 = lerp(C1, C2, t)
Q2 = lerp(C2, P3, t)
R0 = lerp(Q0, Q1, t)
R1 = lerp(Q1, Q2, t)
S  = lerp(R0, R1, t)
```

Replace the old segment with:

```text
P0 -> S  controls Q0, R0
S  -> P3 controls R1, Q2
```

In node terms, update `P0.outgoing` to `Q0`, insert a node with anchor `S`,
incoming `R0`, and outgoing `R1`, then update `P3.incoming` to `Q2`. The path's
geometry is unchanged at insertion time, including when the original segment
is straight.

## Deletion behavior

On command-click of a visible handle, assign that handle a clone of its owning
anchor and rerender. Do not merely hide it in CSS: exact coordinate equality is
the requested path geometry and should survive export.

On command-click of an interior anchor, remove its node. The two adjacent
segments become one cubic using the prior node's outgoing handle and the next
node's incoming handle; the removed node's two handles disappear with it. This
is the simplest predictable meaning of deletion, but it does change the curve
and cannot generally preserve the exact two-cubic shape with one cubic.

Command-clicking A or B should be ignored because deleting either breaks the
fundamental path contract. The UI should not advertise them as deletable.

Use `event.metaKey` for the literal macOS Command gesture. Whether Control-click
should be an alias is an open portability decision below.

## Import and export

Export becomes simpler and more faithful: normalize the node coordinates from
A/B to `(0,0)/(1,0)` and serialize one `M` followed by absolute `C` commands.
Import is the largest compatibility decision.

The current sampling import cannot be reused as-is. Sampling discards segment
boundaries and controls; converting 24-500 samples into editable anchors would
produce an unwieldy editor, while fitting a small number of cubics is a
substantial separate algorithm with approximation tolerances.

For exact editable import, parse commands and convert them to cubics:

* `L P1` becomes controls `P0, P1`;
* `Q Q1 P1` becomes controls
  `P0 + 2/3 * (Q1 - P0)` and `P1 + 2/3 * (Q1 - P1)`;
* `C C1 C2 P1` is already canonical;
* `H`, `V`, `S`, and `T` can first expand to their explicit line/cubic/quadratic
  forms; and
* an elliptical arc requires approximation with one or more cubics unless arcs
  are rejected.

Relative commands and implicit repeated coordinate groups also have to follow
the SVG grammar. The supported SVG DOM methods validate and sample a path, but
the current SVG 2 `SVGPathElement` interface does not expose a portable command
list. Exact general import therefore requires a real parser, either a focused
local module or a dependency. A hand-written partial parser should clearly
reject unsupported commands rather than silently changing geometry.

The existing app exports only `M/L/Q`, and the production source uses `M/L/C`.
At minimum, supporting absolute and relative `M/L/Q/C` would preserve the
repository's current workflows. The dialog note must stop claiming that all
imports are sampled if that behavior is removed.

## Geometry changes

`draw/geometry.js` should replace or retire the freehand-specific helpers:

* `filterPoints()` and `orientPointsTowardA()` are no longer needed;
* `buildCompletedPath()` becomes node-to-cubic conversion/serialization;
* `serializePath()` and `transformPath()` gain cubic support or become
  cubic-only;
* `pathControlPoints()` includes both controls for every segment;
* add cubic evaluation, derivatives/closest-parameter search, subdivision,
  anchor/handle edit, and deletion helpers; and
* retain normalization, tile labels, edge matrices, and preview view-box logic.

Keeping edit operations pure is important. `app.js` should identify the target
and manage pointer lifecycle, while geometry helpers return the updated node
list. This keeps nearly all behavior testable without browser DOM emulation.

If import parsing becomes more than a small conversion function, put it in a
separate `draw/path-data.js` with its own tests rather than mixing grammar code
into geometry or event handling.

## Testing and verification

Pure tests should cover:

1. The baseline node model serializes to a straight A-to-B cubic and hides all
   controls.
2. Node serialization is deterministic and normalization preserves exact
   `(0,0)` and `(1,0)` endpoints.
3. Cubic evaluation returns exact endpoints and expected interior values.
4. Closest-parameter search handles straight, curved, degenerate, and endpoint
   cases within a documented tolerance.
5. Subdivision evaluates identically to the original cubic on both halves and
   inserts an anchor exactly on the path.
6. Curve dragging moves the selected point by the requested delta and leaves
   both anchors fixed.
7. Anchor dragging translates both owned handles; direct handle dragging moves
   only the selected handle.
8. Handle deletion collapses it exactly; interior-node deletion reconnects the
   expected neighboring handles; endpoint deletion is rejected.
9. Cubic controls expand preview bounds and all existing tile transform tests
   continue to pass.
10. Every supported import command converts to equivalent cubic geometry, and
    malformed/unsupported data preserves the prior editor state.

Browser verification should cover click targeting and target precedence,
double-click versus drag, pointer capture outside the editor, command-click,
desktop resizing, and the mobile layout. Because command-click and double-click
do not map naturally to touch, touch behavior must follow the scope decision
below. Verify the eight previews during every edit and inspect the console for
pointer-capture or SVG errors.

Baseline verification on 2026-07-20: `npm run test:draw` passes all 16 existing
tests with Bun `1.3.14`.

## Risks

* Curve dragging near an anchor is numerically sensitive. Large invisible
  anchor targets and a denominator guard are required.
* Rebuilding a pointer-capturing child during a drag can terminate the gesture;
  capture on the stable editor SVG instead.
* A hit path with `stroke: transparent` still needs `fill: none` and explicit
  `pointer-events: stroke`; otherwise its fill or paint behavior can steal
  events unexpectedly.
* Node indices change after insertion/deletion. No interaction should retain a
  stale index across a structural edit.
* Exact subdivision can make handles visible on a geometrically straight
  segment. That is correct: the controls preserve the original cubic's
  parameterization, not merely its outline.
* Sampling arbitrary imports is incompatible with a compact editable model.
  Keeping the old claim of general SVG import without a parser would conceal
  lossy behavior.
* The requested gestures are primarily mouse/trackpad gestures and do not, by
  themselves, provide keyboard or touch parity.

## Open questions

1. **Are A and B fixed?** Recommended: yes. They are the normalization baseline
   and tile-edge contract. Allow interior anchors to move/delete, but render A
   and B as fixed endpoint markers and ignore deletion gestures on them.
    - yes
2. **Are opposite handles independent?** Recommended: yes. Moving one control
   should not mirror or align the other; independent handles permit corners and
   match the task literally. A smooth/mirrored-node mode can be added later if
   desired.
    - yes
3. **What exact curve-drag behavior is intended?** Recommended: keep anchors
   fixed and use the minimum-motion formula above so the grabbed curve point
   follows the pointer exactly. A simpler alternative moves both surrounding
   handles by the raw pointer delta, but then the curve lags behind the cursor.
    - yeah let's try to match it directly
4. **How broad must SVG import remain?** Recommended minimum: exact `M/L/Q/C`
   import with absolute and relative forms, plus explicit errors for other
   commands. Full browser-supported path syntax, especially `A`, needs a proper
   parser and arc-to-cubic conversion.
    - yeah we can ignore A
5. **Should Control-click alias Command-click?** Recommended: accept `metaKey`
   or `ctrlKey`, except where Control-click opens a platform context menu, and
   suppress that context menu only on editor targets. This makes deletion usable
   off macOS without changing the documented Command gesture.
    - sure
6. **Is touch support required for structural editing?** Double-click and
   Command-click have no dependable touch equivalent. Recommended: keep handle,
   anchor, and curve dragging touch-capable, but treat add/delete on touch as a
   later toolbar or long-press design unless mobile editing is in scope now.
    - let's do touch detection and have it be 'modal' on touch devices, so there's a toggle button for 'delete'
7. **Should deleting an anchor simply splice neighboring handles, or attempt a
   best-fit replacement cubic?** Recommended: simple splice. Exact preservation
   is generally impossible, and curve fitting would make a destructive command
   less predictable.
    - simple splice
8. **Is undo/redo in scope?** It is not requested, but insertion and deletion
   are destructive and the current app has no persistence. Recommended for a
   follow-up: snapshot the small node array per completed gesture and expose
   standard Command-Z/Shift-Command-Z actions.
    - yeah let's do delete

Additional nodes:
- let's preserve the current rawPoints behavior as an option, so users can select 'draw' mode or 'path' mode. No need to preserve state between modes.

## Implementation outline

1. Define the cubic node model and pure evaluation, serialization,
   normalization, subdivision, closest-point, and edit helpers.
2. Replace freehand state and events with target-aware pointer interactions and
   stable editor-level pointer capture.
3. Render segment hit paths, anchors, control handles, and handle lines; update
   editor copy and cursors.
4. Decide and implement the import contract, then update path-data dialog copy.
5. Extend pure tests, run the existing repository suites, and verify all
   gestures and responsive layouts in the browser.
