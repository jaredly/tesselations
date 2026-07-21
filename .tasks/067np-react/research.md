# React Draw Studio research

## Summary

`draw/` can become a conventional React/Vite package without changing the
Studio's geometry, path format, generated boards, or visual design. The current
application has useful module boundaries around geometry, SVG path parsing, and
board-preview generation, but `draw/app.js` is a 1,217-line imperative
controller that queries the whole document, mutates one exported singleton, and
manually reconciles DOM state. A React entry point wrapped around that file
would technically render inside a React app, but it would not produce a
reusable React screen and would retain two competing render models.

The recommended implementation is a real conversion:

* make `draw/` a private `tesselations-studio` package with package-local Vite,
  TypeScript, and Vitest scripts;
* reduce `index.html` to metadata, a `#root`, and `/src/main.tsx`;
* export a `TesselationsStudio` component independently of the standalone entry
  point;
* move render-driving application state into React while keeping pointer
  interaction bookkeeping and browser DOM handles in refs;
* render the editor, tile previews, controls, and dialogs declaratively;
* preserve the existing pure geometry/path/preview logic, migrating it to
  TypeScript as it is moved under `draw/src/`; and
* replace the Bun server and Bun test runner with Vite and Vitest.

This follows the conventions in `../umkehr`: app packages use a minimal
`index.html`, `src/main.tsx` with `createRoot`, strict TSX, package-local
`dev`/`build`/`typecheck`/`test` scripts, and Vitest. Umkehr also separates a
reusable React component from its thin standalone app shell when a screen is
intended for embedding.

## Current implementation

### Serving and package ownership

There is currently no `draw/package.json`. Root scripts start
`bun --hot draw/server.js` and run the three Draw suites through `bun test`.
`draw/server.js` only imports `index.html`, reads `Bun.env.PORT`, and serves `/`
through `Bun.serve`; it contains no application API or other server behavior.
Vite's development server and preview server cover that responsibility.

The repository is in the middle of a separate monorepo/package-manager change:

* `.tasks/067ni-monorepo/task.md` says `draw/` will become `tesselations-studio` and
  its UI must be exportable for use as a sub-screen;
* `package.json` and the untracked `pnpm-lock.yaml` already contain the newly
  added `dosido` dependency;
* `pnpm-workspace.yaml` does not exist yet; and
* the tracked lockfile is still `package-lock.json`.

The React work should be implemented after, or explicitly together with, that
task. Otherwise this task would need to guess the final workspace package name,
workspace globs, root delegation scripts, and how `tesselations-studio` depends on
`tesselations`.

### UI and state

`draw/index.html` contains all application markup. `draw/app.js` then:

* looks up more than 40 elements by global ID at module evaluation time;
* owns shape, mode, active color, paths, per-color/per-mode histories, dialog
  state, preview state, and pointer interaction in one mutable object;
* creates SVG preview nodes and edit overlays manually;
* synchronizes attributes, text, disabled states, and dialog fields through
  `render()` and `updateControls()`;
* attaches event listeners directly to those globally queried elements; and
* exports the mutable singleton `state` after booting the app.

This assumes exactly one Studio per document and makes unmount cleanup
impossible. It conflicts with the upcoming requirement to export the Studio as
an embeddable screen.

The main state domains are already identifiable:

* persistent editor state: shape, rhombus angle, mode, active color, red/blue
  path data, and undo/redo histories;
* render-derived data: current paths, normalized red/blue SVG path strings,
  tile systems, preview view boxes, editor guide, and enabled controls;
* transient interaction state: active pointer, starting nodes/snapshot,
  double-tap bookkeeping, delete modifier timing, and animation-frame status;
* dialog/UI state: statuses, dirty import text, open dialog, preview seed, and
  generated preview SVG.

React should own the first and fourth groups. The second group should be
computed from state with ordinary functions or `useMemo`. Pointer sessions and
DOM handles should remain in `useRef`, because they are mutable browser
interaction details rather than independent UI state.

### Reusable logic

The conversion does not require rewriting the mathematical core:

* `geometry.js` is dependency-free and already has 518 lines of focused unit
  tests;
* `path-data.js` is a pure parser with its own tests;
* `board-preview.js` is a small adapter over `generateBoard` and
  `renderBoardSvg`; and
* `styles.css` already defines the complete responsive layout and component
  states.

`generateBoard` and `renderBoardSvg` are public exports from `src/index.ts`, so
the preview adapter should import them from the `tesselations` workspace package
instead of reaching into `../src/solver` and `../src/svg`. This is important
once the Studio is an actual package and avoids binding it to another package's
private directory structure. The `colors` assertion in
`board-preview.test.js` currently reaches into a non-public module and should
either test public output without that import or use a supported public export.

## Conventions from `../umkehr`

The closest app examples are `examples/react`,
`examples/app-jigsaw-creator`, and `examples/app-whiteboard`:

* `package.json` is private, uses `type: module`, and provides `dev: vite`,
  `build: tsc --noEmit && vite build`, `typecheck`, and `test: vitest run`;
* React and React DOM are application dependencies; Vite, Vitest, TypeScript,
  and React type packages are development dependencies;
* `tsconfig.json` uses `moduleResolution: bundler`, `jsx: react-jsx`, DOM libs,
  strict checking, `noEmit`, and `vite/client` types;
* `index.html` contains only the document shell, `<div id="root">`, and a
  module script for `/src/main.tsx`;
* `main.tsx` does only standalone composition and `createRoot(...).render(...)`;
* reusable screens are exported from a separate `src/index.ts`; and
* component tests use Vitest and Testing Library while pure domain tests stay
  close to their source.

Umkehr does not install `@vitejs/plugin-react` in these packages. JSX is
handled by Vite/TypeScript without it. Following that repository literally
means not adding the plugin unless React Fast Refresh is an explicit
requirement. Typia and its Vite plugin are Umkehr-domain dependencies and are
not relevant here.

Umkehr currently resolves React 19, Vite 7, Vitest 4, and TypeScript 5.9. The
implementation should use versions resolved by the final Tesselations workspace
rather than blindly copying patch versions from a sibling repository.

## Recommended package shape

Assuming the monorepo task keeps the package at `draw/`, the intended layout is:

```text
draw/
  package.json
  tsconfig.json
  vite.config.ts          # only if configuration is actually needed
  index.html
  src/
    main.tsx              # standalone createRoot entry
    index.ts              # reusable package exports
    TesselationsStudio.tsx
    PathEditor.tsx
    TilePreviews.tsx
    PathDataDialog.tsx
    BoardPreviewDialog.tsx
    studio-state.ts
    geometry.ts
    geometry.test.ts
    path-data.ts
    path-data.test.ts
    board-preview.ts
    board-preview.test.ts
    styles.css
```

The exact component split should follow behavior ownership rather than the
outline mechanically. `TesselationsStudio` should own editor state and commands;
the path editor should own SVG/pointer event translation; and the two dialogs
should own their draft/open behavior. Small toolbar controls do not need their
own abstractions unless they remove real repetition.

A package manifest following Umkehr would contain, conceptually:

```json
{
  "name": "tesselations-studio",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts", "./styles.css": "./src/styles.css" },
  "sideEffects": ["**/*.css"],
  "scripts": {
    "dev": "vite",
    "build": "tsc -p tsconfig.json --noEmit && vite build",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "test": "vitest run src"
  }
}
```

Dependencies would include `react`, `react-dom`, and the final workspace form
of `tesselations`; development dependencies would include React types, TypeScript,
Vite, Vitest, and Testing Library plus a DOM test environment if component
tests are added. If this package remains non-published, source exports match
Umkehr's app packages. If it will be published later, it needs a separate
library-mode Vite build, declaration output, peer dependencies for React, and
dist-based exports; that is a different package contract.

No custom `vite.config.ts` is required for the standalone app alone. Add one
only for an intentional concern such as library output, React deduplication in
the workspace, test configuration, or a non-default base path. Avoid a config
whose only content is `defineConfig({})`.

## React conversion approach

### State and commands

Use a reducer or a small set of cohesive hooks for editor state. The existing
snapshot/history functions are a natural reducer boundary: actions can cover
mode/color/shape changes, path replacement, drag updates, clear, import,
undo, and redo. History must remain isolated by active color and editing mode,
matching current behavior.

Do not put the entire current singleton into one `useRef` followed by a forced
render counter. That would preserve the imperative architecture and make
component behavior difficult to test. Conversely, do not force high-frequency
pointer bookkeeping into React state. Keep the active gesture and scheduled
animation frame in refs, dispatch path changes at the existing frame cadence,
and cancel/release capture during component unmount.

Normalized paths, reflected default-blue paths, editor overlays, tile edges,
and preview view boxes are deterministic derived values. React should render
these values directly instead of maintaining `previewSources`, `previewSvgs`,
and DOM mutation loops.

### Browser APIs

Some imperative browser APIs remain appropriate behind component refs:

* `SVGSVGElement.getScreenCTM()` and `DOMPoint` for pointer coordinates;
* pointer capture on the editor SVG;
* `HTMLDialogElement.showModal()`/`close()` if native dialog remains;
* a hidden SVG path ref for draw-mode import sampling;
* clipboard access; and
* Blob/object-URL creation for SVG download.

Effects must clean up document-level keyboard listeners, outstanding animation
frames, pointer capture where possible, and object URLs. The current native
dialog and SVG behavior can remain; React does not require replacing those
platform APIs.

The generated board SVG is trusted output from Tesselations. It can be rendered in
the preview with a narrowly scoped `dangerouslySetInnerHTML`, or the renderer
can gain a structured React-friendly representation. The former is the
pragmatic migration choice and should be isolated to the preview component;
user-supplied path text is parsed and reserialized before it reaches generated
SVG, rather than inserted directly.

### Styling and embedding

Keep the existing class names and CSS initially so the renderer change does not
become a visual redesign. Move the stylesheet under `src/` and import it from
the standalone entry or expose it as `tesselations-studio/styles.css`, following
Umkehr's exported-screen packages.

The stylesheet currently owns global `:root`, `*`, and `body` rules. Those are
fine for the standalone page but leak when the Studio is embedded. Split page
shell rules from component rules, scope component styles below a stable Studio
root class, and decide whether the reusable export imports its own CSS or asks
hosts to import the documented stylesheet. An explicit stylesheet export is
the least surprising convention for a reusable package.

The exported component should avoid fixed document IDs. React refs and locally
generated IDs (`useId`) allow multiple Studio instances and prevent dialog,
SVG definition, and `aria-controls` collisions.

## Vite and test migration

Delete the Bun-only server once root and package scripts invoke Vite. The root
`draw` script can delegate to the package (for example through the chosen pnpm
workspace command), while `draw/package.json` owns `dev`. Vite reads `PORT`
differently from the current server; if existing automation relies on `PORT=...`
then either pass `--port` in that automation or add a small Vite config that
normalizes it. This repository's historical `npm run draw` command should
continue to offer an equally simple launch path unless the monorepo task has
already standardized root commands.

The existing pure suites should move from `bun:test` imports to `vitest`.
Most matchers are compatible, but Bun-specific `toBeString()` and
`toStartWith()` assertions in `board-preview.test.js` need standard Vitest
equivalents. Keeping these tests as pure Node tests avoids unnecessary DOM
setup.

Add focused React tests for externally visible behavior: initial controls and
tile count, mode/color/shape changes, undo/redo isolation, clear behavior,
path import errors and success, reflected versus authored blue state, rhombus
angle validation, dialog lifecycle, and preview regeneration. Testing Library
matches Umkehr's component-test convention.

JSDOM does not faithfully implement SVG geometry, pointer capture, native
dialogs, or downloads. Reducer/domain tests should cover decisions around
those APIs; component tests can stub narrow platform boundaries. A real browser
smoke test is still required for drawing, dragging anchors and handles,
double-click insertion, touch/delete behavior, dialogs, clipboard fallback,
board preview, and SVG download. Final verification should include desktop and
mobile screenshots because the task changes every element's renderer even if
the CSS remains unchanged.

## Suggested implementation order

1. Finish or reconcile `.tasks/067ni-monorepo`, settling workspace ownership,
   package names, root scripts, and the `tesselations` dependency.
2. Add the private `draw/package.json`, TS config, minimal Vite HTML/entry, and
   a package-exported `TesselationsStudio` shell while preserving current styling.
3. Move and type the pure geometry, path parsing, and preview adapter; switch
   their tests from Bun to Vitest and import Tesselations through its public API.
4. Extract the current state transitions and histories into typed state/actions
   with parity tests before replacing DOM rendering.
5. Convert controls, tile previews, editor SVG/gestures, path dialog, and board
   dialog into React components in behavior-sized increments.
6. Remove `app.js` and `server.js`, update root/package scripts and README setup,
   and remove Bun-specific test/runtime references.
7. Run workspace build, typecheck, all Node and Studio tests, a production Vite
   build, and browser interaction/screenshot verification at desktop and mobile
   sizes.

## Open questions

1. Must `.tasks/067ni-monorepo` land first, or should this task complete the
   workspace setup too? Landing it first is recommended because its package
   contract directly affects every manifest and import in this task.
    - yes, I've completed the monorepo work
2. Should this migration adopt Umkehr's TypeScript/TSX layout for all Draw
   modules, or keep the pure modules in JavaScript and convert only UI files?
   Full TypeScript is recommended given both repositories' conventions, but it
   materially increases this task's diff because `geometry.js` is large.
    - typescript/tsx yes please
3. Is `tesselations-studio` only a private workspace/source package for now, or must
   it produce a publishable library artifact? The current monorepo task says
   the server is non-published and the UI is exportable, but does not say the UI
   package itself is publishable.
    - we want it to be publishable as a component that can be used in larger projects
4. What should the reusable component API expose? At minimum, should hosts be
   able to supply initial red/blue paths and receive path changes, or is an
   uncontrolled self-contained `<TesselationsStudio />` sufficient for the first
   version?
    - supply initial paths & receive path changes, it should be a controlled component
5. Should component CSS be imported automatically by the component, or exposed
   as a separate `tesselations-studio/styles.css` import? A separate explicit export
   is recommended for embeddability and matches Umkehr library packages.
    - styles.css sounds good
6. Should the package add `@vitejs/plugin-react` for Fast Refresh, or follow
   Umkehr literally and rely on Vite's built-in JSX transform? The latter is
   the closest stated convention, but gives up the plugin's React-specific HMR
   behavior.
    - we dont need fast refresh right now
7. Does any development or CI automation depend on `PORT=... npm run draw`?
   Vite normally takes `--port`; preserving `PORT` requires a small config or
   adjusted scripts.
    - no
8. Should this task add a browser test runner such as Playwright, or perform
   browser verification without committing a new e2e harness? There is no
   current browser-test setup in Tesselations, but SVG pointer behavior cannot be
   adequately covered by JSDOM alone.
    - sure let's use playwright
9. Can `draw/server.js` be removed now? It has no behavior beyond static Bun
   serving, but the monorepo task explicitly says the Studio will continue to
   have a `server.js`; that requirement conflicts with replacing Bun by Vite
   unless `server.js` is intended for a future non-Bun production server.
    - yes
10. Is removal of the tracked `package-lock.json` part of the monorepo task,
    and is pnpm the authoritative package manager going forward? The current
    worktree signals that direction, but it is not committed or configured yet.
    - the monorepo work already switched us to pnpm
