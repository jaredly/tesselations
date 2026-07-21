# React Draw Studio implementation plan

## Goal

Convert `draw/` from a Bun-served imperative DOM application into a
TypeScript React package built with Vite. The package must provide:

* a standalone development app at the existing `pnpm draw` workflow;
* a publishable `TesselationsStudio` React component;
* a controlled path-data API;
* an explicit `tesselations-studio/styles.css` export;
* Vitest unit/component coverage and Playwright browser coverage; and
* behavior and visual parity with the current Studio.

The completed monorepo structure remains in place: the root is the `tesselations`
package and `draw/` is the `tesselations-studio` workspace package. Bun is removed
from the Studio runtime and test workflows, and `draw/server.js` is deleted.

## Target public contract

Define and export a small controlled API from `draw/src/index.ts`:

```ts
export interface TesselationsStudioPaths {
  readonly red: string;
  readonly blue?: string;
}

export interface TesselationsStudioProps {
  readonly value: TesselationsStudioPaths;
  readonly onChange: (value: TesselationsStudioPaths) => void;
  readonly className?: string;
}

export function TesselationsStudio(props: TesselationsStudioProps): React.ReactElement;
```

Contract details:

* `red` and explicit `blue` values are continuous SVG paths normalized to the
  Studio's `(0, 0)` to `(1, 0)` coordinate system.
* Omitted `blue` preserves current behavior: blue is derived by reflecting the
  red path. Clearing an authored blue path emits an object without `blue`.
* Every successful path edit, draw completion, clear, undo, redo, or import
  calls `onChange` with the complete next controlled value.
* Invalid external paths must not crash rendering. Validate at the component
  boundary and either fall back to the baseline/mirrored path with a visible
  status or define a clear thrown-error contract. Prefer a visible status so
  one malformed saved value does not take down a host application.
* When the host supplies a value different from the last emitted value, treat
  it as an external document replacement: rebuild editable state and clear
  undo/redo history. Echoes of the component's last emitted value must not
  reset interaction state or history.
* Shape, rhombus angle, edit mode, active color, dialogs, and history remain
  internal UI state in this version. Only path data is controlled.

Keep the component usable more than once on a page. Do not expose or depend on
the old mutable `state` singleton, fixed document-global IDs, or module-load DOM
queries.

## Target package layout

```text
draw/
  e2e/
    studio.spec.ts
  src/
    components/
      BoardPreviewDialog.tsx
      PathDataDialog.tsx
      PathEditor.tsx
      TilePreviews.tsx
    App.tsx
    TesselationsStudio.tsx
    board-preview.test.ts
    board-preview.ts
    geometry.test.ts
    geometry.ts
    index.ts
    main.tsx
    path-data.test.ts
    path-data.ts
    studio-state.test.ts
    studio-state.ts
    styles.css
    standalone.css
  index.html
  package.json
  playwright.config.ts
  tsconfig.json
  tsconfig.build.json
  vite.config.ts
  vitest.config.ts
```

This is a guide, not a requirement to create one file per small component.
Keep files together where the behavior is easier to understand that way.

## Phase 1: Package and build foundation

### Manifest and dependencies

Update `draw/package.json` for a Vite/React library plus standalone dev app:

* remove `private: true` so the package is technically publishable;
* retain `name`, `version`, and `type: module`;
* add `files: ["dist"]`, `main`, `types`, and conditional `exports` pointing
  at built JavaScript/declarations;
* export `./styles.css` from `dist/styles.css`;
* mark CSS in `sideEffects` so consumers do not tree-shake it accidentally;
* retain `tesselations: workspace:*` as a runtime dependency and externalize it
  from the Studio bundle;
* declare React as a peer dependency suitable for React 18 and newer;
* add React/React DOM locally for the standalone app and tests;
* add TypeScript, React types, Vite, Vitest, Testing Library, a DOM test
  environment, and Playwright as development dependencies; and
* do not add `@vitejs/plugin-react`.

Add scripts with distinct responsibilities:

* `dev`: run the standalone Vite app;
* `build`: clean output, emit declarations, build the library bundle, and
  ensure the stylesheet is present in `dist`;
* `typecheck`: check all package source and configuration without emitting;
* `test`: run Vitest;
* `test:e2e`: run Playwright; and
* `pack:check`: build and inspect a dry-run package tarball.

Use the workspace's resolved React 19, Vite 7, Vitest 4, and TypeScript 5.9
lines unless pnpm resolves a compatible newer patch. Update only
`pnpm-lock.yaml`; do not reintroduce npm or Bun lockfiles.

### TypeScript and Vite configuration

Add a strict package TS config following `../umkehr`:

* `target: ES2022`;
* `module: ESNext` and `moduleResolution: bundler`;
* `lib: ["ES2023", "DOM", "DOM.Iterable"]`;
* `jsx: react-jsx`;
* strict checking and the root repository's useful strictness flags;
* `types: ["vite/client"]`; and
* no normal JavaScript emit.

Add a build-specific config that emits declarations for the public library
entry and excludes tests, the standalone entry, and Playwright files.

Configure Vite library mode with `src/index.ts` as the entry, ES module output,
and `react`, `react/jsx-runtime`, `react-dom`, and `tesselations` externalized. Give
the emitted CSS the stable name `styles.css`. The same Vite config can serve
`index.html` during development because library settings only affect builds.
If Vite cannot cleanly support both in one config, use a small mode/command
branch rather than duplicating the source entry.

### Standalone shell

Reduce `draw/index.html` to document metadata, a `#root`, and
`/src/main.tsx`. Add:

* `src/main.tsx`, which calls `createRoot` and renders only the standalone app;
* `src/App.tsx`, which owns a controlled path value in local state and passes
  it to `TesselationsStudio`; and
* `src/standalone.css` for `body` and page-level defaults that should not leak
  into library consumers.

At the end of this phase, a minimal component should typecheck, the Vite dev
server should start, and a library build should produce importable JS, type
declarations, and CSS even before the complete UI is moved.

## Phase 2: Move and type the domain modules

Move the existing pure modules and tests under `draw/src/`, converting them to
TypeScript without changing behavior:

* `geometry.js` to `geometry.ts`;
* `path-data.js` to `path-data.ts`; and
* `board-preview.js` to `board-preview.ts`.

Introduce explicit types for points, path commands, nodes, handles, tile
preview systems, transforms, shapes, and board-preview results. Preserve
readonly constants and discriminated unions where they help TypeScript prove
the existing command-kind branches.

Change `board-preview.ts` to import `generateBoard` and `renderBoardSvg` from
the public `tesselations` package entry rather than `../src/...`. Remove the test's
private `colors.ts` import by asserting valid rendered output through the
public result, unless `colors` has intentionally become part of Tesselations's
public API.

Migrate tests from `bun:test` to Vitest. Replace Bun-only matchers such as
`toBeString()` and `toStartWith()` with standard assertions. Run these suites
before the UI conversion and require their results to remain unchanged; they
are the regression boundary for the math and path format.

## Phase 3: Extract typed Studio state

Create `studio-state.ts` before translating event handlers. Define:

* shape, mode, and color unions;
* editable path and freehand representations;
* per-color/per-mode histories;
* the persistent Studio state;
* actions for shape/mode/color changes, path updates, import, clear,
  undo/redo, delete mode, and rhombus angle; and
* selectors for the active path, reflected blue fallback, normalized paths,
  current history, editor guide, tile system, and preview data.

Port the current snapshot and history semantics exactly. In particular:

* red and blue histories remain independent;
* path and draw mode histories remain independent;
* switching mode, color, shape, or angle cancels an active gesture;
* the absent-blue state remains distinguishable from an explicitly authored
  blue path;
* clear restores red to baseline but restores blue to the red mirror; and
* undo/redo records one completed gesture, not every pointer move.

Add reducer/selector tests for these rules and for the controlled boundary:

* initialize from valid red and optional blue props;
* emit normalized values after every accepted edit;
* omit blue after clearing it;
* accept a parent echo without clearing history;
* reset editable state/history on a genuinely new external value; and
* handle invalid external values according to the selected visible-error
  fallback.

Keep transient pointer sessions, last-touch data, modifier-delete timing, and
scheduled animation-frame IDs outside the reducer in refs.

## Phase 4: Render the UI declaratively

Create `TesselationsStudio.tsx` and translate the existing HTML without redesigning
it. Preserve text, accessible labels, semantic groups, native controls,
dialogs, SVG view boxes, and existing CSS class names unless React requires a
targeted adjustment.

Build the main UI in behavior-sized sections:

1. Toolbar and segmented controls for shape and editing mode.
2. Active-side control and status output.
3. Path editor SVG, including guide, baseline, path, segment hit areas,
   handles, anchors, and endpoints.
4. Declarative tile previews generated by mapping over tile types and edges.
5. Path-data dialog.
6. Board-preview dialog and generated SVG display.

Use `useId` for dialog relationships and SVG definition IDs. Use component
refs rather than `querySelector`; no component should assume it is the only
Studio mounted in the document.

Compute normalized paths, view boxes, overlay geometry, tile edges, button
states, labels, and captions from React state/selectors. Remove the old
`render()`, `updateControls()`, `createPreviews()`, `previewSources`, and
`previewSvgs` mutation paths rather than invoking them from effects.

Move `styles.css` into `src/styles.css`, scope reusable component rules below a
stable `.tesselations-studio` root, and remove `body`/`:root` ownership from the
published stylesheet. Put standalone-only globals in `standalone.css`. Check
that existing desktop/mobile breakpoints still work after scoping.

At the end of this phase, all non-pointer controls, initial SVGs, dialogs, and
shape previews should render from React and component-level tests should be
able to query them by role/name.

## Phase 5: Port interactions and browser APIs

### Pointer editing

Move the current pointer logic into `PathEditor` and a focused hook if useful:

* convert client coordinates with the editor SVG's `getScreenCTM()`;
* preserve primary-button filtering, coarse-pointer detection, and pointer
  capture;
* preserve freehand sampling and coalesced pointer events;
* preserve anchor/handle dragging, curve reshaping, movement threshold, and
  range-error status;
* preserve double-click and touch-double-tap insertion;
* preserve modifier deletion and touch delete mode; and
* preserve pointer cancel/lost-capture rollback.

Store the active gesture and its starting snapshot in refs. Schedule
high-frequency visual updates at most once per animation frame, cancel the
frame on unmount, and commit exactly one history entry when a gesture
finishes. Release pointer capture during cancellation/unmount where the browser
allows it.

### Keyboard and dialogs

Add an effect for document-level undo/redo shortcuts and clean it up on
unmount. Preserve the rule that native text inputs and textareas own their own
undo stack.

Use dialog refs for `showModal()` and `close()` while keeping open/draft/status
data in React. Preserve:

* path text selection on open;
* dirty draft text while editing;
* exact path-mode parsing;
* draw-mode browser SVG sampling through a hidden path ref;
* error and success statuses;
* clipboard fallback selection; and
* reset behavior on close.

### Board preview and downloads

Generate the 10-by-10 preview from a snapshot of the current controlled paths,
shape, and rhombus angle. Keep regeneration deterministic for a retained seed
and create a new seed only when requested.

Render Tesselations's internally generated SVG in one isolated preview element. A
scoped `dangerouslySetInnerHTML` is acceptable because the input path is parsed
and normalized before generation; do not insert raw textarea content.

Preserve SVG download filename, MIME type, disabled/busy states, and object-URL
revocation. Clean up any outstanding URL on unmount.

## Phase 6: Component and browser tests

### Vitest coverage

Configure Vitest so pure suites run in Node and React suites use the selected
DOM environment. Add Testing Library coverage for:

* controlled initial red path and mirrored/explicit blue behavior;
* controlled callback values after imports, clear, undo, and redo;
* mode, side, and shape controls;
* independent history enablement;
* rhombus angle validation and preview count;
* path dialog success/error/close behavior;
* board preview seed/regeneration states; and
* mounting two Studio instances without ID or state collisions.

Stub only missing platform APIs at narrow boundaries. Do not make JSDOM mocks
the only evidence for SVG pointer behavior.

### Playwright coverage

Add `draw/playwright.config.ts` with a Vite web server on an explicit test port
and Chromium as the required baseline. Add browser tests that exercise:

* standalone app load with no console/page errors;
* path/draw, red/blue, hex/square/rhombus switching;
* anchor and handle dragging;
* curve insertion and deletion;
* freehand drawing;
* undo/redo keyboard and button paths;
* path import/export and clipboard success or fallback;
* board preview generation, regeneration, and SVG download; and
* responsive layout at representative desktop and mobile viewports.

Use stable accessibility queries and geometric assertions. Capture desktop and
mobile screenshots for manual layout inspection, but avoid committing brittle
full-page pixel snapshots unless the repository explicitly wants visual
regression baselines.

## Phase 7: Remove legacy paths and integrate the workspace

Once React behavior is covered:

* delete `draw/app.js`, `draw/server.js`, and the old root-level Draw JS/test
  files after their TypeScript replacements are active;
* update root `draw` and `test:draw` scripts to delegate to the new Vite/Vitest
  package scripts without a preliminary Bun step;
* add a root alias for Studio e2e tests if useful while preserving the existing
  meaning of root `pnpm test`;
* update README setup and Studio instructions from Bun to Vite/pnpm;
* document the controlled component import and required stylesheet import;
* document that `blue` omission means reflected red;
* ensure `.gitignore` covers Vite, Playwright, and package build artifacts; and
* verify no active code, scripts, docs, or lockfile entries refer to Bun.

The package should be structurally publishable, but actual registry publication
is out of scope. The repository still needs its separately deferred license and
release metadata decisions before a real release. `pack:check` must nevertheless
prove that the tarball contains only intended dist files and that its exports
resolve.

## Final verification

Run all of the following from a clean workspace dependency state:

1. `pnpm install --frozen-lockfile`
2. Root Tesselations build and Node tests.
3. Studio typecheck.
4. Studio Vitest suites.
5. Studio Vite library build.
6. Studio package dry-run/contents check.
7. Playwright Chromium suite.
8. Standalone Vite app smoke test at the documented `pnpm draw` URL.

Inspect the built package to confirm:

* its JavaScript does not bundle React, React DOM, or Tesselations;
* declarations expose only supported public types;
* `tesselations-studio` and `tesselations-studio/styles.css` resolve from a packed
  consumer fixture;
* importing the library has no document-level side effects; and
* two component instances can mount and unmount without leaked listeners,
  IDs, animation frames, object URLs, or shared state.

## Completion criteria

The task is complete when the Studio has no Bun runtime/test dependency, the
standalone Vite app preserves current behavior, the controlled component and
stylesheet work from the built package, all existing geometry/path/preview
tests pass under Vitest, high-risk interactions pass in Playwright, root
Tesselations tests remain green, and the README describes the new development and
consumer workflows.
