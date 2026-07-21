# Editable SVG path implementation plan

## Goal

Extend the existing `draw` app with two explicit editing modes:

* **Path mode** is the default and edits a structured cubic Bezier path through
  anchors and independent control handles.
* **Draw mode** preserves the current freehand `rawPoints` workflow, including
  distance filtering, orientation, completion, and quadratic smoothing.

Both modes must continue to render the same normalized fundamental path across
all eight tile previews in real time. Switching modes may discard the current
work; there is no conversion or state preservation between the two models.

The implementation follows the decisions recorded in `research.md`:

* A and B are fixed and cannot be moved or deleted.
* Opposite handles are independent.
* Dragging a curve keeps its anchors fixed and moves its two controls so the
  grabbed curve point follows the pointer directly.
* Double-clicking a segment inserts an anchor without changing its geometry.
* Deleting an anchor uses a simple splice rather than curve fitting.
* Command-click and Control-click both delete path elements.
* Touch users get a latched Delete toggle instead of a modifier-key gesture.
* Editable import supports exact absolute/relative `M`, `L`, `Q`, and `C`
  commands; arcs may be rejected.
* Undo and redo are included. This plan interprets the inline "yeah let's do"
  response to the undo/redo question as affirmative.

No changes are needed in `src/`, the solver, renderer, CLI, or public package
API. Keep the work inside the standalone draw tool and its task documents.

## Target files

```text
draw/
  app.js                 mode state, rendering, pointer/keyboard interaction
  geometry.js            freehand geometry plus cubic editing operations
  geometry.test.js       freehand, cubic, transform, and bounds tests
  path-data.js           SVG path tokenizer/parser and cubic conversion
  path-data.test.js      import grammar and conversion tests
  index.html             mode, history, and touch-delete controls; SVG layers
  styles.css             editor overlays, segmented control, responsive states
package.json             include both draw test files in test:draw
```

Do not add a framework or general SVG dependency. The supported import subset
is small enough to parse explicitly, provided malformed and unsupported syntax
fails clearly.

## Shared invariants

Keep these invariants explicit in pure helpers and application state:

1. The displayed fundamental path always begins exactly at `POINT_A` and ends
   exactly at `POINT_B`.
2. Path mode always contains at least the fixed A and B nodes.
3. Every stored coordinate is finite.
4. A disabled handle is stored at exactly the same coordinates as its owning
   anchor; it is not merely hidden.
5. Draw mode retains the existing raw-sample behavior and output.
6. Previews and export consume the currently active mode only.
7. Switching modes resets both models to the straight baseline, clears active
   interactions and delete mode, and starts a new undo history.
8. A structural mutation never leaves an active pointer interaction referring
   to stale node or segment indices.

## Phase 1: Extend the pure path model

### Preserve the shared command representation

Keep the existing structured path shape in `draw/geometry.js`, but extend its
command union with cubic commands:

```js
{ kind: "line", end }
{ kind: "quadratic", control, end }
{ kind: "cubic", control1, control2, end }
```

Update these existing helpers to handle cubic commands without changing their
line/quadratic behavior:

* `serializePath()` emits absolute `C` data with deterministic formatting.
* `transformPath()` transforms both cubic controls and the endpoint.
* `pathControlPoints()` returns both cubic controls for conservative bounds.
* `normalizeEditorPath()` remains the common A/B-to-unit-baseline transform.
* `previewViewBox()` continues to union every transformed control point, which
  is conservative because a cubic remains within its control-point hull.

Do not remove `filterPoints()`, `orientPointsTowardA()`, or
`buildCompletedPath()`; Draw mode still depends on them.

### Define editable nodes

Represent Path mode as an array of nodes in editor coordinates:

```js
{
  anchor: { x, y },
  incoming: { x, y },
  outgoing: { x, y },
}
```

Add pure helpers to:

1. create the baseline A/B node array with collapsed handles;
2. deep-clone and validate a node array;
3. determine whether a handle is collapsed by exact coordinate equality;
4. convert nodes into a structured path containing one cubic per adjacent node
   pair; and
5. reject mutation results that violate finite coordinates, node count, or
   fixed endpoint invariants.

For adjacent nodes `i` and `i + 1`, serialize the segment from the first anchor
using `nodes[i].outgoing`, `nodes[i + 1].incoming`, and the second anchor.

### Add cubic evaluation and closest-point search

Add pure helpers for:

* linear interpolation;
* cubic position at parameter `t`;
* first and second cubic derivatives if Newton refinement uses them;
* squared point distance; and
* closest parameter on one cubic.

Implement closest-parameter search deterministically:

1. Scan a fixed 24-32 point grid over `[0,1]`.
2. Select the best interval around the closest sample.
3. Refine within that bounded interval using Newton steps with clamping or a
   stable interval method.
4. Always compare `t=0` and `t=1` explicitly.
5. Return a finite clamped `t` even for straight or fully degenerate cubics.

The function must be accurate enough for visible insertion and dragging, but
it does not need symbolic root solving.

### Add exact subdivision

Implement De Casteljau subdivision at a supplied `t`. Update the preceding
outgoing handle, insert the new node at the evaluated point with its two split
handles, and update the following incoming handle.

Subdivision must preserve the curve exactly. Clamp or reject endpoint-like
values so a double-click cannot insert a duplicate node at A, B, or an existing
anchor.

### Add pure edit operations

Implement helpers that return a new node array for:

* translating an interior anchor and both owned handles by a delta;
* moving only one incoming or outgoing handle;
* collapsing one handle exactly onto its owner;
* deleting an interior node with a simple splice;
* splitting a chosen segment at `t`; and
* directly reshaping a segment at fixed `t` and pointer delta.

For direct reshaping, use the agreed minimum-motion solution:

```text
w1 = 3 * (1 - t)^2 * t
w2 = 3 * (1 - t) * t^2
u  = w1^2 + w2^2

C1' = C1 + (w1 / u) * D
C2' = C2 + (w2 / u) * D
```

Reject direct curve movement when `u` is below a documented small threshold;
anchor hit targets will own interaction near segment endpoints. Do not clamp
the resulting handles silently, because that would cause the selected curve
point to stop following the pointer.

### Phase 1 tests

Extend `draw/geometry.test.js` to cover:

* baseline node creation and exact A/B invariants;
* line/quadratic regression behavior from all 16 existing tests;
* cubic serialization, transformation, normalization, and conservative bounds;
* cubic evaluation at endpoints and representative interior parameters;
* closest-parameter accuracy on straight, curved, endpoint, and degenerate
  segments;
* exact subdivision equivalence on both parameter intervals;
* anchor translation moving both owned handles;
* independent handle movement;
* exact handle collapse;
* simple interior-node splicing and protected A/B deletion; and
* direct curve movement placing the selected point at its expected translated
  position while anchors remain unchanged.

### Phase 1 acceptance criteria

* Existing freehand geometry tests remain unchanged or retain equivalent
  assertions and all pass.
* Path mode can represent, normalize, serialize, and bound any valid cubic node
  array.
* Subdivision does not visibly or numerically change the original curve within
  the chosen test tolerance.
* Every edit is immutable from the caller's perspective and preserves fixed A/B
  endpoints.

## Phase 2: Implement exact editable SVG import

### Tokenize the supported path subset

Create `draw/path-data.js` with a small deterministic tokenizer for:

* command letters `M/m`, `L/l`, `Q/q`, and `C/c`;
* signed integers and decimals;
* leading-dot decimals;
* scientific notation;
* comma and whitespace separators; and
* implicit repeated parameter groups after a command.

Follow SVG's special `M/m` rule: additional coordinate pairs after the first
move are line commands. Require exactly one continuous open subpath.

Explicitly reject:

* `A/a` as out of scope;
* `H/h`, `V/v`, `S/s`, and `T/t` as outside the agreed import subset;
* `Z/z`, because the fundamental path must be open;
* a second `M/m` subpath;
* missing or extra parameters;
* non-finite numbers;
* coincident overall start/end points; and
* trailing tokens after an incomplete command.

Errors should identify the unsupported command or malformed portion without
exposing stack traces in the UI.

### Convert commands into nodes

Resolve relative coordinates while parsing, then convert every segment to the
cubic node model:

* line `P0 -> P1`: `C1=P0`, `C2=P1`;
* quadratic `P0, Q, P1`:
  `C1=P0 + 2/3*(Q-P0)`, `C2=P1 + 2/3*(Q-P1)`;
* cubic: retain `C1`, `C2`, and `P1` exactly.

After parsing, map the imported start/end baseline onto editor A/B with
`mapPointBetweenBaselines()`. Transform anchors and handles through the same
mapping, then force the first and last anchors to exact A/B values.

### Keep Draw mode import behavior

Retain the existing hidden SVG path sampling function for Draw mode so
freehand mode preserves its current general browser-supported import behavior.
Dispatch import based on the selected mode:

* Path mode uses the exact `M/L/Q/C` parser and creates nodes.
* Draw mode uses native path validation/sampling and creates `rawPoints`.

Update the dialog description when the mode changes so users know whether an
import is exact editable data or sampled freehand data. Export always reflects
the selected mode: Path mode emits `M/C`; Draw mode retains `M/L/Q` as needed.

### Phase 2 tests

Create `draw/path-data.test.js` covering:

* absolute and relative forms of every supported command;
* repeated coordinate groups and the extra-moveto-pairs rule;
* comma, whitespace, sign-without-separator, decimal, and exponent syntax;
* exact line and quadratic-to-cubic conversion;
* mixed `L/Q/C` input;
* angled and reversed source baselines mapped exactly to A/B;
* unsupported arcs, shorthand commands, close path, and multiple subpaths;
* malformed arity and invalid numbers; and
* no state mutation on parse failure at the application boundary.

Update `test:draw` to run both focused test files, for example:

```json
"test:draw": "bun test draw/geometry.test.js draw/path-data.test.js"
```

### Phase 2 acceptance criteria

* The app's existing normalized `M/L/Q` export imports exactly into Path mode.
* Production-style relative `l` and cubic `C` input imports exactly.
* Unsupported `A` data returns a clear error and preserves the current path.
* Draw mode retains its existing sampled import behavior.

## Phase 3: Add mode-aware application state and controls

### Restructure state

Replace the single freehand-only state with explicit mode state:

```js
{
  mode: "path",
  nodes: createBaselineNodes(),
  rawPoints: [],
  interaction: null,
  framePending: false,
  deleteMode: false,
  touchControlsAvailable: false,
  history: { past: [], future: [] },
  normalizedPathData: "...",
  pathDataDirty: false,
}
```

Path mode should be selected on initial load because adjustment is the primary
new workflow. A mode switch must:

1. cancel/release any active pointer interaction;
2. select the new mode;
3. reset `nodes` and `rawPoints` to the straight baseline state;
4. turn off touch Delete mode;
5. clear undo/redo history;
6. update mode-dependent help/accessibility text and import description; and
7. render immediately.

The reset is intentional and implements the decision not to preserve or
convert work between modes.

### Add mode and history controls

Add a compact segmented control to `draw/index.html` for Path and Draw. Use
real buttons with an accessible group label and `aria-pressed` or equivalent
single-selection semantics.

Add Undo and Redo icon buttons with accessible names and tooltips. Disable them
when their corresponding history stack is empty. Use familiar existing icon
support if present; do not add a library solely for these two controls.

Retain Path data and Clear. Clear should reset only the active model to its
straight baseline and create one undoable history entry when it changes state.

### Derive the active path

Split path derivation into mode-specific helpers:

* Path mode converts `state.nodes` directly to cubic commands.
* Draw mode runs the existing filter/orient/build pipeline over
  `state.rawPoints`.

The remainder of `render()` stays shared:

1. serialize the editor path;
2. normalize and serialize preview/export data;
3. update preview source paths;
4. recompute the common preview view box;
5. render or hide Path-mode overlays; and
6. update the open path-data dialog only when the field is not dirty.

### Implement snapshot history

History snapshots only need the active model (`nodes` or `rawPoints`) because
mode switches clear history. Record one pre-change snapshot for:

* a completed anchor, handle, or curve drag that changed geometry;
* point insertion;
* handle or anchor deletion;
* successful import;
* Clear; and
* a completed Draw-mode freehand stroke.

Do not add one history entry per pointermove. Clear the redo stack whenever a
new edit is committed. Implement toolbar Undo/Redo plus standard
Command/Control-Z and Command/Control-Shift-Z; optionally support
Command/Control-Y as a redo alias. Ignore shortcuts while the path-data textarea
is handling text editing.

### Phase 3 acceptance criteria

* Path mode is initially selected and starts as a straight A-to-B path.
* Draw mode behaves like the existing app.
* Switching modes visibly resets to the baseline and clears history.
* Both modes drive the same editor path, export value, bounds, and tile
  previews.
* Undo/redo changes one completed user operation at a time and never crosses a
  mode switch.

## Phase 4: Render the editable path UI

### Add stable SVG layers

Update `draw/index.html` so the editor contains stable groups in this order:

1. background hit area and baseline;
2. visible path;
3. wide transparent per-segment hit paths;
4. handle connector lines;
5. visible control circles with larger transparent hit circles;
6. interior anchor markers and their hit targets; and
7. fixed A/B endpoint markers and labels.

The path should remain a single visible `<path>`. Rebuild or reconcile the
small overlay groups from `state.nodes` during Path-mode renders. Pointer
capture must be set on the stable editor `<svg>`, not on an overlay child that
may be replaced.

Give hit paths `fill="none"`, a wide transparent stroke, and
`pointer-events="stroke"`. Put segment indices and node/handle identity in
`data-*` attributes so delegated events on the editor can identify targets.

### Render anchors and handles

For each node:

* render an interior anchor marker, except that the existing fixed endpoint
  presentation owns A and B;
* render incoming/outgoing connector lines only when the handle is not
  collapsed;
* render each non-collapsed control as a visible circle plus a larger invisible
  hit target; and
* keep fixed A/B visually distinguishable from editable interior anchors.

Use exact equality to decide whether a control is collapsed. Do not show a
nearby-but-distinct handle as deleted.

Hide all edit overlays and segment hit paths in Draw mode so its background
continues to receive freehand pointer input.

### Update text and statuses

Replace freehand-only copy with mode-specific labels:

* Path mode describes adding and adjusting points.
* Draw mode retains the freehand description.
* Status output distinguishes moving a point, moving a handle, reshaping a
  segment, adding/deleting, drawing, importing, undoing, and clearing without
  announcing every animation frame.

Keep instructions concise and in accessible descriptions/tooltips rather than
adding a visible tutorial panel.

### Phase 4 acceptance criteria

* Path mode clearly shows anchors and only active handles.
* Controls are circles and their connector lines identify the owning anchor.
* Overlay hit targets do not obscure the visible path or steal the wrong
  target's interaction.
* Draw mode has no residual path-edit controls and preserves the existing
  freehand cursor/interaction surface.

## Phase 5: Implement Path-mode interactions

### Use one delegated pointer lifecycle

On primary-button `pointerdown`, inspect the closest interactive target and
create an interaction record containing:

```js
{
  pointerId,
  kind: "anchor" | "incoming" | "outgoing" | "curve",
  nodeIndex,
  segmentIndex,
  t,
  startPointer,
  startNodes,
  dragStarted: false,
}
```

Capture the pointer on the editor SVG. On pointermove, cross a small
screen-space drag threshold before changing geometry, then calculate all edits
from `startNodes` and total pointer delta. Coalesce only rendering through
`requestAnimationFrame`; do not accumulate geometry deltas from coalesced
events.

On pointerup, commit one history entry only if geometry changed. On cancel or
lost capture, restore `startNodes` so an interrupted drag is not half-committed.

### Implement target behavior

* **Interior anchor drag:** translate its anchor and both handles.
* **Handle drag:** move only the selected handle.
* **Curve drag:** find and retain closest `t` from pointerdown, then apply the
  direct-following control formula from Phase 1.
* **Fixed endpoint interaction:** do not move A or B.

Large anchor hit targets should win over curve paths near segment endpoints.
If curve movement fails the low-denominator guard, leave geometry unchanged
rather than allowing handles to jump.

### Insert anchors

On desktop `dblclick` of a segment hit path:

1. convert the event position to editor coordinates;
2. find the closest `t` on that identified cubic;
3. ignore insertion too close to either segment endpoint;
4. push one history snapshot;
5. split the segment exactly; and
6. render the inserted anchor and resulting handles.

The pointer drag threshold prevents the two click sequences from modifying
controls before `dblclick` arrives. Anchor and handle events must stop the
segment insertion handler.

For touch, add a small double-tap recognizer scoped to the same segment: two
stationary taps within a bounded time and screen-space distance insert at the
second tap. Cancel the pending tap when movement crosses the drag threshold,
the target segment changes, or Delete mode is active. Do not depend on the
browser synthesizing `dblclick` from touch.

### Implement desktop deletion

On `metaKey` or `ctrlKey` activation of a handle or interior anchor:

* handle: collapse it exactly onto its owner;
* interior anchor: remove it using the simple splice;
* A/B: do nothing; and
* path segment/background: do nothing.

Apply deletion before starting a drag and create one history entry. Prevent the
platform context menu only for a Control-click that the editor actually handles.

### Implement touch Delete mode

Add a latched Delete toggle to the Path-mode controls. Make it available when
`matchMedia("(pointer: coarse)")` matches or after the app observes a touch
pointer, which also covers hybrid devices. The button must expose its active
state through `aria-pressed` and remain visible once touch capability is
observed.

While Delete is active:

* tapping a visible handle collapses it;
* tapping an interior anchor removes it;
* tapping A, B, a curve, or the background does nothing;
* curve/anchor/handle dragging and double-tap insertion do not start; and
* the mode remains latched until the user toggles it off or switches modes.

This keeps deletion predictable and prevents a destructive tap from also
becoming a drag.

### Phase 5 acceptance criteria

* Double-click/double-tap adds an anchor at the path without changing the
  visible curve at insertion time.
* Dragging an interior anchor moves its handles with it.
* Dragging one control changes only that control.
* Dragging a curve makes the grabbed curve point follow the pointer while both
  anchors stay fixed.
* Command-click and Control-click delete the intended handle/node, with no
  unwanted context menu for handled Control-clicks.
* Touch Delete mode is discoverable, visibly latched, target-specific, and
  mutually exclusive with drag/add gestures.
* A and B remain exact and immutable through every interaction.

## Phase 6: Preserve Draw mode and finish import/export

### Keep freehand pointer behavior isolated

When `state.mode === "draw"`, retain the existing pointer flow:

1. a new primary stroke replaces the prior raw points;
2. pointer capture stays on the editor;
3. coalesced samples pass the existing minimum-distance filter;
4. the final release point is retained;
5. cancellation retains the accumulated stroke as it does today; and
6. the current orientation, endpoint completion, and smoothing pipeline renders
   the result.

Do not let Path-mode overlay delegation or touch Delete state affect Draw mode.
Commit one undo snapshot at the start/end of the completed freehand gesture,
not for each sample.

### Dispatch path-data actions by mode

Opening the dialog always shows the current normalized displayed path.

On import:

* Path mode calls the exact parser, maps the parsed cubic nodes to A/B, resets
  active interaction/delete state, and commits one history operation.
* Draw mode calls the existing native sampler, assigns `rawPoints`, and commits
  one history operation.

On failure, preserve the current geometry, leave the dialog open, and show a
mode-appropriate error. On success, clear the dirty flag, close the dialog,
update all previews immediately, and make the import undoable.

Keep existing clipboard behavior and selected-text fallback. Update dialog
copy to state that Path import accepts `M/L/Q/C` and Draw import is sampled.

### Phase 6 acceptance criteria

* Existing freehand behavior is visibly unchanged in Draw mode.
* Clear, import, export, copy, undo, and redo act on the selected mode only.
* Switching away and back does not restore either mode's prior work.
* Path import preserves editable segment boundaries and controls for the
  supported commands.
* Draw import retains general browser sampling, including arc paths.
* Invalid input never clears or partially changes the active model.

## Phase 7: Styling and accessibility

### Style the editor controls

Update `draw/styles.css` with:

* a compact Path/Draw segmented control with stable dimensions;
* familiar Undo/Redo icon buttons and disabled states;
* a clearly active but restrained touch Delete toggle;
* distinct anchor and control-handle styling;
* thin, low-contrast handle connector lines;
* visible hover/focus/active feedback without changing marker dimensions;
* direct-manipulation cursors for anchors, handles, and segments;
* the existing crosshair cursor only in Draw mode; and
* large invisible hit targets that do not change visual marker size.

Keep the existing work-focused layout and canonical red/blue previews. Do not
add nested cards, decorative graphics, gradients, or explanatory feature text.

### Keyboard and assistive behavior

* Mode, history, touch Delete, Clear, Path data, Copy, Import, and Close controls
  must be keyboard-operable native controls.
* Undo/redo shortcuts must not intercept normal textarea editing.
* The mode control and Delete toggle must expose selected/pressed state.
* Update the SVG title/description when modes change or provide one concise
  description covering both modes.
* Keep status announcements operation-level rather than pointer-frame-level.
* Fixed endpoints and editable nodes need distinguishable visuals; SVG overlay
  markers do not need full keyboard geometry editing unless separately scoped.
* Retain `touch-action: none` only on the editor SVG so the rest of the mobile
  page scrolls normally.

### Responsive behavior

At narrow widths, allow the mode/history/edit controls to wrap into stable
rows without shrinking hit targets or overlapping headings. The touch Delete
toggle should fit without pushing Path data or Clear outside the viewport.
Ensure marker sizes and hit targets remain usable at every rendered SVG scale.

### Phase 7 acceptance criteria

* No toolbar, status, editor overlay, dialog, or preview content overlaps from
  the 320px minimum width through wide desktop.
* Control and anchor circles remain visually stable during hover, drag, delete,
  insertion, and mode changes.
* Focus states and disabled history states are clear.
* Coarse-pointer users can reach Delete mode without a keyboard.
* The page remains a compact editing tool rather than a feature-description
  page.

## Phase 8: Integration and verification

### Automated checks

Run:

```sh
npm run test:draw
npm test
git diff --check
```

Build or serve the Bun HTML entry through its real pipeline and confirm `/` and
generated assets load without errors. Verify no changes leaked into `src/` or
the package's public build output.

### Desktop browser verification

At approximately `1440x900` and an intermediate/tablet width, exercise:

1. Initial Path-mode baseline, fixed A/B, and eight previews.
2. Double-click insertion on a straight and a curved segment.
3. Independent handle drag and handle collapse by Command-click.
4. Interior anchor drag and simple-splice deletion.
5. Direct curve drag at center and nearer each endpoint, checking for jumps.
6. Undo/redo for each edit type, import, and Clear.
7. Exact `M/L/Q/C` imports with absolute and relative commands.
8. Arc/invalid import errors preserving the prior path.
9. Path export/copy and reimport.
10. Switching to Draw mode, freehand drawing in both directions, import/export,
    and switching back to confirm reset behavior.

Confirm Control-click suppression is scoped to handled targets and normal
context menus are not disabled elsewhere. Inspect the console throughout.

### Touch/mobile browser verification

At approximately `390x844` with touch input:

1. Confirm the Delete toggle appears and can be latched/unlatched.
2. Double-tap a segment to insert an anchor without triggering zoom or a drag.
3. Drag anchors, handles, and the curve with Delete off.
4. Delete a handle and interior anchor with Delete on.
5. Confirm A/B, curves, and background are inert in Delete mode.
6. Confirm switching modes turns Delete off.
7. Draw a freehand path in Draw mode.
8. Open, edit, import, and close the path dialog without viewport overflow.
9. Scroll the page outside the SVG and verify touch action is not globally
   blocked.

### Visual checks

Capture or inspect desktop and mobile screenshots after representative edits.
Confirm:

* control circles and anchor markers are crisp and do not obscure each other;
* handle lines identify ownership without competing with the main path;
* every tile preview remains nonblank, equally scaled, and unclipped;
* a tall or wide edited curve expands the shared preview framing;
* controls and text do not resize or shift the surrounding layout; and
* no stale Path overlays remain after switching to Draw.

### Final acceptance criteria

* Path mode provides exact cubic anchor/handle editing with immutable A/B.
* Point insertion preserves geometry, direct curve dragging follows the
  pointer, and handle/node deletion follows the agreed semantics.
* Desktop modifiers and touch Delete mode both provide reliable deletion.
* Draw mode preserves the previous freehand workflow as a reset-on-switch
  option.
* Undo/redo operates per completed edit within the current mode.
* Exact supported import, sampled Draw import, normalized export, and clipboard
  behavior all work without corrupting state on errors.
* All draw and repository tests pass, the Bun app serves correctly, and browser
  verification finds no clipping, overlap, blank SVG, or console errors.
