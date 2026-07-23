# Studio preset research

## Summary

The preset row belongs inside `TessellationsStudio`'s editor region, immediately
after the editor SVG. Presets should be selected from the resolved tile shape so
controlled and uncontrolled shape changes produce the same UI. With the supplied
data, hex shows five presets, square shows one, and rhombus has no presets.

Loading a preset should replace the complete controlled path value in one
operation:

* `red` becomes the preset's red path;
* `blue` becomes the preset's blue path when present;
* omitting `blue` restores Studio's existing reflected-red fallback; and
* `onChange` receives the normalized complete value once.

This is not equivalent to importing into the currently active editor. The
current reducer stores separate path representations for red and blue and for
Path and Draw modes. Applying the preset through the existing
`external-value`-style parsing path keeps all four internal representations
synchronized and handles an omitted blue path correctly.

The recommended implementation is:

1. Add the supplied catalog and its types in `draw/src/presets.ts`.
2. Add a small `PresetStrip` component that renders the current shape's presets
   as labeled thumbnail buttons.
3. Render the strip directly below `.path-editor` in
   `TessellationsStudio.tsx`.
4. Add an atomic reducer action for a user-initiated complete path replacement,
   sharing parsing logic with external controlled-value updates.
5. Emit the normalized replacement through the component's existing
   `lastEmittedRef`/`onChange` convention.

Unless preset undo is explicitly required, loading a preset should reset the
per-color/per-mode histories just like an external controlled-value
replacement. The current history model cannot represent a single undoable
transaction that changes red, optional blue, Path mode, and Draw mode together.

## Current component structure

`draw/src/TessellationsStudio.tsx` owns the complete Studio UI and local editor
state. Its main workspace is a two-column grid:

* `.editor-region` contains the section heading and `.path-editor` SVG; and
* `.preview-region` contains the tile-type catalog.

At the `820px` breakpoint the workspace becomes one column. The editor SVG has
a stable `16 / 21` aspect ratio and fills the editor column. A preset strip
inserted after that SVG therefore naturally appears below the editor on both
desktop and mobile without changing the tile-preview column.

The resolved shape is already computed as:

```ts
const resolvedShape = controlledShape ?? state.shape;
```

Preset lookup should use `resolvedShape`, not `state.shape`. Otherwise a
controlled `shape` prop could display tile previews for one shape and presets
for another.

`draw/src/components/TilePreviews.tsx` is the only existing visual collection
component. It provides useful SVG edge-placement logic, but it renders every
tile type for a shape and wraps them in non-interactive figures. It should not
be reused wholesale for each preset. A dedicated compact preset thumbnail is
simpler; shared low-level geometry helpers can still be used if the chosen
thumbnail is a tile rather than the fundamental edge.

## Preset data model

The supplied constant has two shape keys and no rhombus entry. A type that
models that intentionally is preferable to inventing an empty rhombus array:

```ts
export interface JigsawTessellationPreset {
    readonly id: string;
    readonly label: string;
    readonly paths: TessellationsStudioPaths;
}

export const jigsawTessellationPresets = {
    hex: [/* supplied presets */],
    square: [/* supplied presets */],
} satisfies Partial<Record<TileShape, readonly JigsawTessellationPreset[]>>;
```

The implementation may use a more specific mapped type if convenient, but it
should preserve literal shape keys and readonly preset data. Preset IDs only
need to be unique within a shape; `rags` intentionally occurs under both hex
and square. React keys can include the shape (`${shape}:${preset.id}`) if the
component structure ever shares one list.

Keep the catalog out of `TessellationsStudio.tsx`. The path strings are large,
and a separate data module keeps rendering and interaction code readable. It
also gives the catalog a focused unit-test target.

All supplied paths use supported open cubic SVG commands, start at `(0,0)`,
and end at `(1,0)`, matching `TessellationsStudioPaths`. They should still go
through the same parser and normalization path as controlled input rather than
being trusted by a separate code path. This protects future catalog additions
and makes emitted values consistent with manual imports and edits.

## Loading behavior

Studio currently initializes or externally replaces controlled paths through
`pathsFromValue()` in `draw/src/studio-state.ts`. That function:

* parses red into both editable nodes and a draw path;
* parses authored blue into both representations;
* stores both blue representations as `null` when blue is omitted; and
* falls back safely for invalid external data.

That is the correct transformation for a preset. By contrast,
`replace-active` only changes one color in the current editing mode, so using it
would leave the other color and the inactive mode stale. Simulating a preset
with a sequence of color/mode switches would also expose intermediate values,
disturb the user's current controls, and fragment history.

Add a reducer action such as:

```ts
{readonly type: 'load-paths'; readonly value: TessellationsStudioPaths}
```

It can share a helper with `external-value` while setting an appropriate status
such as `Loaded Beetles` (which would require passing the label) or the generic
`Preset loaded`. It should preserve shape, rhombus angle, active color, and
editing mode, disable delete mode, replace all path representations, and reset
histories unless undo is added as a separate requirement.

The click handler should cancel any active pointer interaction first, dispatch
the complete replacement locally, derive `normalizedStudioPaths(next)`, store
that value in `lastEmittedRef`, and invoke `onChange` once. This matches normal
editor changes and prevents the parent echo from being treated as a second
external replacement.

Loading a red-only preset while an authored blue path exists must remove blue,
not retain the previous blue. This is an important component test because it
is easy to get wrong if preset loading is implemented as independent active
path edits.

The UI does not need persistent "selected preset" state. After any manual edit,
such state would be stale. If a selected indication is desired, derive it by
comparing the current normalized complete value with each normalized preset;
otherwise render the presets as commands, not toggle buttons.

## Preset row design

Use semantic `<button type="button">` elements with a visible label and a
compact SVG thumbnail. The container can be a horizontally scrollable flex row
so all five hex examples remain one row below the relatively narrow editor
column. Fixed thumbnail dimensions prevent labels and path complexity from
resizing the layout. On small screens, horizontal scrolling also preserves
usable tap targets better than squeezing five buttons into the viewport.

Each button should have an accessible name such as `Load Beetles preset`.
Decorative thumbnail SVGs can be `aria-hidden="true"` because the visible label
identifies the command. Keyboard focus should use the Studio's existing gold
focus treatment, and the row should have a short visible heading such as
`Examples` if it is exposed as a labeled region.

There are two reasonable thumbnail representations:

* a normalized fundamental-edge preview, showing the exact red and optional
  blue curves that will be loaded; or
* a compact tile preview, showing how those edges compose into a tile.

The fundamental-edge preview is the smallest implementation and most directly
describes the command. A tile preview is more recognizable for labels such as
Beetles, Sheep, and Leaves, but requires choosing a tile type and may still not
show the larger repeated pattern implied by the name. The desired visual should
be confirmed before implementation.

When the current shape has no presets, prefer omitting the entire Examples
region rather than showing an empty row. This keeps the rhombus editor compact,
but the product decision is listed below because an explicit empty state could
also be useful.

## Package API

`draw/src/index.ts` currently exports only the component and its public types.
The task's sample uses `export const jigsawTessellationPresets`, but it is not
clear whether that means a module-local export or a package-level public API.

If consumers are expected to reuse or extend the built-in catalog, export the
constant and `JigsawTessellationPreset` type from `draw/src/index.ts` and
document them in `draw/Readme.md`. That makes their names and data shape part of
the package's compatibility contract. If the examples are only Studio UI
content, keep the catalog internal so labels, IDs, and paths can change without
a public API commitment.

## Testing and verification

Focused unit and component coverage should verify:

* every supplied preset parses and normalizes successfully;
* IDs are unique within each shape;
* hex renders Beetles, Sea Creatures, Sheep, Rags, and Leaves;
* square renders only Rags;
* rhombus follows the chosen no-presets behavior;
* clicking a red-only preset emits its normalized red path without `blue`;
* clicking Rags emits both normalized red and blue paths;
* loading a red-only preset after Rags removes the authored blue value;
* a preset load does not change active color, mode, shape, or rhombus angle;
* controlled shape changes update the preset row; and
* history behavior matches the decision below.

Run the Studio test, typecheck, build, and browser suite after implementation:

```sh
pnpm --filter tessellations-studio test
pnpm --filter tessellations-studio typecheck
pnpm --filter tessellations-studio build
pnpm --filter tessellations-studio test:e2e
```

Browser verification should cover desktop and mobile widths, keyboard focus,
horizontal overflow, long `Sea Creatures` text, and the absence of overlap with
the editor or tile grid. The implementation also requires an `Unreleased`
entry in `draw/CHANGELOG.md`.

## Open questions

1. **What should each preset thumbnail show?** A fundamental-edge curve is
   direct and compact; a composed tile or small repeated tessellation is more
   visually recognizable but needs a defined tile type/layout.
    - the first representative tile
2. **What should rhombus show?** The supplied catalog has no rhombus presets.
   The recommendation is to hide the Examples region until rhombus presets
   exist; the alternative is an explicit empty state.
    - hiding is good until I add presets for it
3. **Should loading a preset be undoable?** The recommendation is to treat it
   as a complete document replacement and reset all four existing histories.
   One-step undo would require a new whole-document history transaction rather
   than the current active-color/active-mode history.
    - not undoable
4. **Should the preset catalog be public package API?** Export it from
   `draw/src/index.ts` only if consumers need the data independently of the
   built-in UI.
    - sure that's nice
5. **Should clicking a preset change the editing mode?** The recommendation is
   to preserve Path or Draw mode while refreshing both internal
   representations. Automatically switching to Path mode may be clearer if
   presets are specifically intended as editable control-point examples.
    - switch to path mode
