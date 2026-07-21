# Monorepo implementation log

## Phase 1: Workspace ownership

* Added `pnpm-workspace.yaml` with the existing `draw/` directory as the only
  nested workspace member; the root remains package `tesselations`.
* Added the private `tesselations-studio` manifest with the existing Bun dev/test
  commands and a `workspace:*` dependency on `tesselations`.
* Updated the root manifest for pnpm 11.1.3, explicit runtime/type exports, a
  `dist/src` publication allowlist, build-first Studio wrappers, and `prepack`.
* Moved Dosido from runtime dependencies to development tooling. Both packages
  remain private; no files were moved or converted.

Issues/workarounds: Dosido `workspace init-package` was intentionally not run
because its verified dry run moves `src/` to `packages/tesselations`, contrary to
the settled in-place layout. The existing Studio directory requires a small
manifest to be added directly because Dosido cannot packageize it in place.

## Phase 2: Package boundary

* Replaced Studio preview's direct solver/renderer imports with one public
  import from `tesselations`.
* Removed Studio test imports of private palette and path-geometry modules.
  Palette coverage now checks varied public fill output, while footprint tests
  derive their scale from emitted SVG coordinates.
* Verified with `rg`, `dosido incoming`, and `dosido workspace graph`: no
  `draw/` file reaches into `src/`; Dosido reports the `tesselations` edge as a
  workspace dependency and reports no extraction blockers.

Issue/workaround: adjacent board-topology work added a `nativePathLength`
private import after the research inventory. Rather than widening Tesselations's
public API, the test now compares offsets to row/side distances observable in
the public renderer output.

## Phase 3: pnpm dependency state

* Removed `package-lock.json` and regenerated `pnpm-lock.yaml` with pnpm
  11.1.3. The lock now has `.` and `draw` importers, `draw` links `tesselations` as
  `workspace:*`, and Dosido is a root dev dependency.
* Confirmed `CI=true pnpm install --frozen-lockfile` succeeds and no other
  lockfile remains.
* Ran Dosido cleanup dry runs and audits for both packages without applying
  unsafe suggestions.

Issues/workarounds:

* The initial install would not replace the npm-created `node_modules` without
  a TTY. `CI=true` allowed the migration; `--no-frozen-lockfile` was required
  once to intentionally regenerate the stale lock. Frozen mode then passed.
* Dosido cleanup treats script-only dev tools as unused and proposed removing
  TypeScript, Node types, and Dosido. They were retained.
* Dosido audit still misreads the built CLI path as `src/cli/tesselations.js` and
  reports Studio's intentionally absent pre-React build script. Both will be
  checked through real build/server verification instead.

## Phase 4: Documentation

* Switched README setup and every CLI example from npm to pnpm.
* Added a concise Studio section documenting `draw/` as the private
  `tesselations-studio` workspace and the existing `pnpm draw` / `pnpm test:draw`
  root commands.

Issues/workarounds: none. Publication, licensing, React, and Vite claims were
kept out of the documentation because those remain deferred.

## Phase 5: Verification

* A clean-output `pnpm test:draw` rebuilt Tesselations first and passed all 45 Bun
  tests through the workspace package export.
* `pnpm test` rebuilt Tesselations and passed all 125 Node tests.

Issue/workaround: the first CLI smoke test exposed a pnpm argument-forwarding
difference. `pnpm run build --silent` passed `--silent` into `tsc`, which
rejected it; both quiet wrappers were corrected to `pnpm --silent run build`.
The next check showed that pnpm shorthand also forwards a literal `--` to the
script, so README/plan examples now use `pnpm tesselations generate ...` without
the npm-style separator.

* The corrected CLI wrapper generated a solved four-cell board with seed
  `monorepo-smoke`; its compiled bin target exists at the manifest path.
* Started `pnpm draw` on port 31879, fetched the Bun-bundled HTML, JavaScript,
  and CSS successfully, then stopped the server.
* `npm pack --dry-run --json` reports 102 files (about 239 KB unpacked), all
  limited to `README.md`, `package.json`, or `dist/src/**`; compiled tests,
  sources, tasks, Studio, locks, and workspace metadata are excluded.
* Final frozen install, Dosido graph/incoming checks, lockfile check, boundary
  search, and `git diff --check` all pass.

Additional issues/workarounds:

* Port 3191 was already occupied. Bun also rejected `PORT=0`; the smoke test
  used a verified free fixed port instead.
* Sandbox networking surfaced as `EADDRINUSE` even on the free port. Running
  the server with approved localhost binding resolved it.
* The in-app browser connector failed to initialize with `Cannot redefine
  property: process`. Direct localhost requests still verified that Bun
  generated and served the page bundle and both asset types.
* npm's configured cache contained inaccessible files, so pack inspection used
  a temporary cache under `/tmp`; no package contents were changed.
* pnpm created an untracked 8 KB `.pnpm-store/` cache during migration. Nothing
  referenced it, so it was removed rather than committed.
