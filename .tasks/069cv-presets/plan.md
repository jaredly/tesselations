# Studio presets implementation plan

## Goal

Add a shape-specific Examples row below the Studio path editor. Each example
shows the first representative tile for that preset and acts as a button that
loads the preset's complete red/optional-blue path value.

The completed change must:

* show the five supplied presets for hex and the supplied Rags preset for
  square;
* hide the Examples region for rhombus until rhombus presets exist;
* render tile type `0` as each preset's thumbnail;
* replace red and optional blue atomically when a preset is selected;
* remove an existing authored blue path when the selected preset omits blue;
* switch the editor to Path mode after loading;
* preserve shape, rhombus angle, and active edge color;
* clear all undo/redo histories so preset loading is not undoable;
* emit one normalized `onChange` value through the existing controlled-value
  flow;
* export the preset catalog and its type from `tessellations-studio`; and
* remain accessible and usable at desktop and mobile widths.

## Settled decisions

The task, research, and inline answers establish these behaviors:

* Preset thumbnails show the first representative tile, defined as tile type
  `0` for the resolved shape.
* The Examples region is omitted when the resolved shape has no catalog entry.
  Rhombus therefore shows no empty state.
* Loading a preset is a complete document replacement and is not undoable.
  Every per-color/per-mode history is reset.
* `jigsawTessellationPresets` is public package API.
* Loading a preset switches Studio to Path mode even when it was selected from
  Draw mode.
* A preset is a command, not a persistent selection. Do not add selected-button
  state that could become stale after editing.
* Preset lookup follows `resolvedShape`, so controlled and uncontrolled shape
  usage behave identically.

## Target public API

Add a catalog module with a readonly public item type:

```ts
export interface JigsawTessellationPreset {
    readonly id: string;
    readonly label: string;
    readonly paths: TessellationsStudioPaths;
}

export const jigsawTessellationPresets = {
    hex: [/* supplied presets */],
    square: [/* supplied preset */],
} as const satisfies Partial<
    Record<TileShape, readonly JigsawTessellationPreset[]>
>;
```

Re-export both from `draw/src/index.ts`:

```ts
export {jigsawTessellationPresets} from './presets.js';
export type {JigsawTessellationPreset} from './presets.js';
```

Do not add a `rhombus` property with an empty array. The absent key is the
catalog contract for a shape without presets. IDs need only be unique within a
shape; `rags` is intentionally present in both hex and square.

## Phase 1: Add and validate the public catalog

### 1.1 Add the preset module

Create `draw/src/presets.ts` and move the supplied data into it unchanged.
Import `TileShape` from `tessellations` and
`TessellationsStudioPaths` as a type from `studio-state.ts`.

Use readonly types and `as const` so consumers get stable shape keys and preset
metadata without widening the catalog to arbitrary mutable arrays. Keep the
large path strings out of `TessellationsStudio.tsx`.

### 1.2 Export and document the API

Update `draw/src/index.ts` with the value and type exports. Update
`draw/Readme.md` to:

* list `jigsawTessellationPresets` and `JigsawTessellationPreset` among package
  exports;
* describe that the built-in catalog is keyed by tile shape;
* state that a preset contains a required red path and optional authored blue
  path; and
* include a small access example without duplicating the full path strings.

The catalog is public data, but the new Examples UI remains built into
`TessellationsStudio`; no new component prop is required in this task.

### 1.3 Add catalog tests

Add `draw/src/presets.test.ts` covering:

* the expected hex and square IDs and labels in their supplied order;
* uniqueness of IDs within each shape;
* successful parsing of every red and blue path with
  `parsePathDataToNodes`;
* distinct `(0,0)` and `(1,0)` endpoints after parsing/normalization; and
* the absence of a rhombus catalog entry.

These tests make malformed future public presets fail in the package suite
instead of silently reaching Studio's external-data fallback.

### Phase 1 acceptance

* The supplied paths live in one typed catalog module.
* The catalog and item type appear in emitted package declarations.
* All preset paths satisfy Studio's supported open-path contract.
* No rhombus examples are invented.

## Phase 2: Implement atomic preset loading

### 2.1 Add a reducer action

Extend `StudioAction` in `draw/src/studio-state.ts` with a dedicated
user-initiated action, for example:

```ts
{
    readonly type: 'load-preset';
    readonly value: TessellationsStudioPaths;
    readonly label: string;
}
```

Reuse `pathsFromValue()` rather than applying `replace-active`. The reducer
case must:

* replace red and blue Path and Draw representations together;
* set `mode` to `'path'`;
* preserve `shape`, `rhombusAngleDegrees`, and `activeColor`;
* replace all histories with `emptyHistories()`;
* turn delete mode off;
* set a concise status such as `Loaded Beetles`; and
* update `externalError` consistently with the parsed replacement.

Keep `external-value` behavior distinct: it should continue preserving the
current editing mode when a parent changes `value`. Factor a small shared
complete-path replacement helper if that avoids duplicating the parsing and
state assembly, but do not make external prop changes switch to Path mode or
use preset status text.

### 2.2 Wire the component command

Add a preset-load handler in `draw/src/TessellationsStudio.tsx`. On selection:

1. cancel any active pointer interaction and pending animation-frame edit;
2. dispatch `load-preset` with the preset paths and label;
3. derive the normalized complete value from the returned next state;
4. assign it to `lastEmittedRef.current`; and
5. invoke `onChange` exactly once.

This preserves the component's optimistic controlled-value convention and
ensures the parent's echo is recognized rather than processed as a second
external update.

Do not implement preset loading by switching colors/modes and dispatching
multiple active-path edits. That would expose intermediate values, retain stale
blue data, and create incorrect history.

### 2.3 Test state transitions

Extend `draw/src/studio-state.test.ts` to prove that `load-preset`:

* loads both paths for Rags into both Path and Draw representations;
* removes authored blue when followed by a red-only preset;
* switches Draw mode to Path mode;
* preserves active color, shape, and rhombus angle;
* clears past and future histories for both colors and both modes;
* disables delete mode; and
* produces the expected loaded status.

Where practical, use catalog values in these tests so the reducer and public
data remain connected. Keep catalog validity assertions in
`presets.test.ts`.

### Phase 2 acceptance

* A preset selection is one reducer transition and one `onChange` call.
* Red-only presets restore reflected-blue behavior.
* No preset load can be undone through the existing active history.
* Loading from Draw mode leaves the same complete paths available in Path mode.

## Phase 3: Add reusable first-tile thumbnails

### 3.1 Extract a single-tile renderer

Refactor `draw/src/components/TilePreviews.tsx` just enough to reuse its tile
SVG rendering for a preset thumbnail. Extract an internal component such as
`TilePreviewSvg` that accepts:

* shape and rhombus angle;
* tile type;
* normalized red and effective blue path data;
* a preview view box; and
* accessibility attributes supplied by its caller.

It should retain the existing unique SVG definition IDs, polygon guide, edge
placement, colors, and transforms. `TilePreviews` should continue mapping all
tile types and wrapping each SVG in its existing figure/caption. The preset
strip will call the extracted renderer with `tileType={0}`.

Keep `TilePreviewSvg` internal to the Studio source; only the catalog is newly
public API. Avoid copying edge-placement markup into a second component.

### 3.2 Build preset preview geometry

Create `draw/src/components/PresetStrip.tsx`. For each preset:

* parse red and optional blue through existing path utilities;
* normalize them into the coordinate system expected by tile previews;
* reflect red across the baseline when blue is omitted;
* calculate a view box that contains the tile and both effective paths using
  the same preview geometry rules as the main tile catalog; and
* render `TilePreviewSvg` for tile type `0`.

This preview preparation can be a small pure helper in the component module.
The catalog is static, so use memoization only if it simplifies repeated
renders; do not add a cache with separate invalidation behavior.

The thumbnail must reflect the actual complete value that clicking the button
loads. In particular, red-only presets must preview the reflected red fallback
for blue edges, while Rags must preview its authored blue path.

### 3.3 Render the Examples region

In `TessellationsStudio.tsx`, select presets with:

```ts
const presets = jigsawTessellationPresets[resolvedShape];
```

TypeScript may require a small typed lookup helper because the readonly object
does not contain a rhombus key. Do not fall back to another shape.

When presets exist, render `PresetStrip` directly after `.path-editor` inside
`.editor-region`, passing the resolved shape, resolved rhombus angle, and load
handler. When no presets exist, render nothing, including no heading or empty
container.

Use a visible `Examples` heading and semantic labeled region. Each preset is a
`<button type="button">` with:

* a fixed-size tile thumbnail;
* its visible label;
* an accessible name such as `Load Beetles preset`; and
* no `aria-pressed` state.

Mark the thumbnail SVG decorative within the button so assistive technology
announces one clear command rather than a nested image.

### 3.4 Add responsive styles

Update `draw/src/styles.css` with scoped preset-region styles:

* a modest gap below the editor;
* one horizontal, non-wrapping row;
* horizontal overflow when five fixed-size buttons do not fit;
* stable button and thumbnail dimensions;
* visible labels that accommodate `Sea Creatures` without overlap or clipping;
* existing border-radius, neutral color, hover, and focus conventions; and
* touch targets appropriate for the existing mobile breakpoints.

The preset row must not widen `.editor-region` or the overall workspace. Avoid
nested card styling; each preset button is the repeated interactive item.

### 3.5 Add component tests

Extend `draw/src/TesseraStudio.test.tsx` to cover:

* five labeled preset buttons for the default hex shape;
* one Rags button after switching to square;
* no Examples region after switching to rhombus;
* controlled shape prop changes updating the row;
* each preset thumbnail rendering tile type `0`;
* clicking Rags emitting normalized red and blue paths once;
* clicking a red-only preset after Rags emitting no blue value;
* loading from Draw mode returning the editing control and heading to Path
  mode;
* retaining the active red/blue side after loading; and
* the parent value echo not clearing or duplicating the loaded state.

Use role/name queries for the region and buttons. Avoid assertions tied only to
CSS class names when an accessible query expresses the behavior.

### Phase 3 acceptance

* The row appears directly below the editor for hex and square only.
* Every thumbnail is tile type `0` rendered with the preset's effective paths.
* All buttons remain readable, focusable, and operable without changing layout.
* Shape changes cannot leave stale presets visible.

## Phase 4: Browser verification and release notes

### 4.1 Extend the browser workflow

Add a focused path to `draw/e2e/studio.spec.ts` that:

* confirms the default hex Examples row;
* loads Rags and verifies authored blue path data is available;
* loads a red-only preset and verifies blue returns to the reflected fallback
  contract;
* starts in Draw mode and confirms a preset load selects Path mode; and
* switches through square and rhombus to verify catalog visibility.

Keep the end-to-end assertions on user-visible controls and path data rather
than duplicating reducer internals.

### 4.2 Perform visual checks

Run the Studio locally and inspect at representative desktop and mobile
viewports. Confirm:

* thumbnails render nonblank and show the first tile;
* the five-item hex row scrolls horizontally without widening the page;
* `Sea Creatures` fits its button;
* keyboard focus remains visible while the row is scrolled;
* preset controls do not overlap the editor heading or tile grid;
* square's single item does not stretch unexpectedly; and
* rhombus leaves no empty spacing where the region was omitted.

Use Playwright screenshots for desktop and mobile verification. Check the
thumbnail SVG/canvas pixels or bounding boxes as appropriate to ensure the
visuals are not blank or clipped.

### 4.3 Update the changelog

Add a concise bullet to the `Unreleased` section of `draw/CHANGELOG.md`
describing the result, for example:

```md
- Added shape-specific visual presets that load complete paths into the Studio.
```

Do not update the root `CHANGELOG.md`; this task affects only the publishable
Studio package.

### 4.4 Run the full checks

Run:

```sh
pnpm --filter tessellations-studio test
pnpm --filter tessellations-studio typecheck
pnpm --filter tessellations-studio build
pnpm --filter tessellations-studio test:e2e
git diff --check
```

Also inspect the built `draw/dist/index.d.ts` to confirm that
`jigsawTessellationPresets` and `JigsawTessellationPreset` are exported without
leaking private component or reducer types.

### Phase 4 acceptance

* Unit, component, type, build, and browser checks pass.
* Desktop and mobile screenshots show a usable nonblank preset row.
* The package declaration exposes the settled public catalog API.
* Only `draw/CHANGELOG.md` receives the required Unreleased entry.

## Files expected to change

```text
draw/src/presets.ts                         New public preset catalog
draw/src/presets.test.ts                    Catalog validation
draw/src/index.ts                           Public catalog exports
draw/src/studio-state.ts                    Atomic load-preset action
draw/src/studio-state.test.ts               Replacement/history tests
draw/src/components/TilePreviews.tsx        Reusable single-tile SVG
draw/src/components/PresetStrip.tsx         Examples row and thumbnails
draw/src/TessellationsStudio.tsx            Preset lookup and load command
draw/src/TesseraStudio.test.tsx             Component behavior coverage
draw/src/styles.css                         Preset row layout and states
draw/e2e/studio.spec.ts                     User workflow coverage
draw/Readme.md                              Public catalog documentation
draw/CHANGELOG.md                           Unreleased entry
```

No root-library source, package metadata, or root changelog change is expected.
