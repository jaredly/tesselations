# React Draw Studio implementation log

## Phase 1: Package and build foundation

Status: complete

* Started from the completed pnpm workspace: root package `tesselations`, nested
  package `draw/` named `tesselations-studio`.
* Confirmed the existing root `draw` and `test:draw` scripts already delegate
  into the workspace package, so their command names can remain stable.
* Replaced Bun scripts with Vite, TypeScript, Vitest, Playwright, build, and
  pack-check scripts.
* Added strict package/build TypeScript configs, Vite library mode, a minimal
  standalone React entry, and dist-based JavaScript/type/CSS exports.
* Installed dependencies and verified the initial package typecheck and library
  build.

Issues/workarounds:

* The first pnpm install refused to replace the existing modules layout without
  a TTY. Running pnpm with `CI=true` selected its supported non-interactive
  behavior.
* pnpm then blocked Vite's `esbuild` install script. Added the narrow
  workspace-level `allowBuilds.esbuild: true` policy, matching `../umkehr`.
* The sandbox could not resolve registry tarballs while pnpm rebuilt
  `node_modules`; installation was rerun with approved network access.

## Phase 2: TypeScript domain modules and Vitest

Status: complete

* Moved geometry, path parsing, and board-preview logic under `draw/src/` and
  converted each module to strict TypeScript with explicit domain types.
* Changed board preview generation to consume the public `tesselations` workspace
  export rather than root-package internals.
* Migrated all three pure suites to Vitest and replaced Bun-only matchers.
* Verified strict typechecking and 45 passing domain tests.

Issues/workarounds:

* Vitest initially discovered the legacy `draw/*.test.js` files as well as the
  migrated TypeScript tests, then failed on their `bun:test` imports. Restricted
  Vitest discovery to `src/**/*.test.{ts,tsx}` until the legacy files are
  deleted in Phase 7.

## Phase 3: Controlled Studio state

Status: complete

* Added typed Studio state, actions, selectors, snapshots, and independent
  color/mode histories.
* Implemented the controlled `{red, blue?}` path boundary, normalized
  emissions, optional-blue mirroring, invalid-input fallback, and external
  replacement behavior.
* Added six state-contract tests; strict typechecking and all 51 current tests
  pass.

Issues/workarounds: none.

## Phase 4: Declarative React UI and scoped CSS

Status: complete

* Replaced the static HTML/controller renderer with React controls, editor SVG,
  overlays, tile previews, dialogs, and generated-board preview markup.
* Preserved existing class names and responsive layout while moving global page
  rules to `standalone.css` and nesting reusable rules under
  `.tesselations-studio`.
* Added per-instance React IDs for dialogs, labels, and SVG definitions.
* Verified strict typechecking, the library build, and all 51 tests.

Issues/workarounds: none.

## Phase 5: Pointer and browser interactions

Status: complete

* Ported pointer capture, freehand sampling, anchor/handle movement, curve
  reshaping, insertion/deletion, touch controls, and animation-frame throttling.
* Ported undo/redo shortcuts, path import/copy behavior, native dialogs,
  generated board previews, regeneration, and SVG downloads.
* Kept browser-only handles and active gestures in refs with unmount cleanup.

Issues/workarounds:

* Review found click-only freehand gestures had no scheduled move frame and
  therefore would not commit. The pointer-up path now always materializes the
  final sampled path before committing history.

## Phase 6: Component and browser tests

Status: complete

* Added six JSDOM/Testing Library component tests for controlled values,
  controls, imports, invalid props, and multi-instance IDs.
* Added three Chromium Playwright scenarios covering responsive catalogs, real
  SVG anchor dragging and undo, freehand drawing, generated previews,
  regeneration, and downloads.
* Verified desktop (1440 x 1000) and mobile (390 x 844) screenshots manually;
  the layout is nonblank, framed correctly, and free of overlaps.
* Current result: 57 Vitest tests and 3 Playwright tests pass.

Issues/workarounds:

* The in-app browser connector failed during bootstrap with `Cannot redefine
  property: process`. Browser verification will use the repository's required
  Playwright harness instead of that connector.
* Vite ports 5173 through 5175 were already occupied during manual QA, so the
  verification server selected 5176. Playwright uses a fixed isolated port
  (15176) and was unaffected.

## Phase 7: Legacy removal and final integration

Status: complete

* Deleted the legacy imperative app, Bun server, JavaScript domain modules,
  Bun tests, and old root-level Studio stylesheet.
* Updated root commands, README development instructions, controlled-component
  usage, optional-blue behavior, and generated-artifact ignores.
* Verified the package dry run contains JavaScript, declarations, declaration
  maps, and the explicit stylesheet; verified both exports from an isolated
  packed-consumer fixture.
* Confirmed the built library imports React and Tesselations as externals and has no
  module-load document side effects.
* Confirmed no active source, scripts, or documentation outside the historical
  task notes still references Bun.

Final verification:

* `CI=true pnpm install --frozen-lockfile`: passed.
* Root `pnpm test`: 125 passed.
* Studio typecheck: passed.
* Studio `pnpm test:draw`: 57 passed across five files.
* Studio library build and package dry run: passed.
* Packed consumer JavaScript and stylesheet resolution: passed.
* Playwright Chromium: 3 passed.
* Desktop and mobile visual QA: passed.

Issues/workarounds:

* The first package dry run omitted all declarations because TypeScript emitted
  them before Vite, then Vite emptied `dist`. Set `emptyOutDir: false`; the
  build script already performs the one intentional clean before both steps.
* The isolated packed-consumer fixture initially tried to fetch the tarball's
  rewritten `tesselations@0.1.0` dependency from npm. Because Tesselations is not
  published yet, the fixture uses a temporary pnpm override to the local root
  package; no repository manifest workaround was added.
* pnpm's isolated offline fixture could not reuse the cached React tarball
  metadata, so that temporary consumer install required approved registry
  access. The repository's own final frozen install remained offline/clean.
