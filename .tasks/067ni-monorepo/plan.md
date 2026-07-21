# Monorepo implementation plan

## Goal

Convert the repository into a two-package pnpm workspace without moving or
converting the existing source trees:

```text
./                    # private package: tesselations
  src/
  test/
  package.json
  tsconfig.json
  draw/               # private package: tesselations-studio
    package.json
    *.js
    *.test.js
    index.html
    styles.css
pnpm-workspace.yaml
pnpm-lock.yaml
```

The completed change must make the package boundary real: Studio depends on
`tesselations` through the workspace protocol and consumes its public export rather
than importing root source internals. The repository must use pnpm as its only
package manager, preserve the current behavior of root commands, and limit the
future Tesselations package contents with an npm publication allowlist.

## Settled decisions

The research and inline answers establish this contract:

* Keep the `tesselations` package at the repository root. `src/`, `test/`,
  `tsconfig.json`, and `README.md` do not move.
* Keep the Studio package in `draw/`; do not move it under `packages/`.
* Use pnpm as the authoritative package manager and remove `package-lock.json`.
* Keep both packages private for now. This task makes Tesselations structurally
  ready for publication but does not enable publishing.
* Keep the current root command behavior: `pnpm test` tests Tesselations only,
  `pnpm test:draw` tests Studio, `pnpm draw` starts Studio, and `pnpm tesselations`
  runs the CLI.
* Use a `files` allowlist to exclude compiled tests and repository-only files
  from the eventual Tesselations package.
* Do not choose or add a license in this task.
* Keep Studio's current Bun server, tests, JavaScript, HTML, and CSS unchanged
  except for imports and test assertions required by the package boundary.
* Do not introduce React, Vite, TypeScript conversion, a Studio `src/`
  directory, or a reusable Studio export. Those belong to the follow-up task.

## Package contracts

### `tesselations`

The root remains package `tesselations` at version `0.1.0` with `private: true` and
`type: module`.

Its package surface remains:

```text
package import: tesselations              -> dist/src/index.js
type declarations                    -> dist/src/index.d.ts
CLI bin: tesselations                     -> dist/src/cli/tesselations.js
published files                      -> dist/src/** plus standard npm metadata
```

Do not change the TypeScript output layout in this task. Add an explicit types
condition to the root export map so the runtime and declaration contracts are
both stated in the manifest. Keep the existing CLI bin path.

Dosido is development tooling and must live in root `devDependencies`, not
runtime `dependencies`.

### `tesselations-studio`

`draw/package.json` defines private package `tesselations-studio` at version `0.1.0`
with `type: module` and:

```text
dependency: tesselations -> workspace:*
dev script          -> bun --hot server.js
test script         -> bun test geometry.test.js path-data.test.js board-preview.test.js
```

Studio has no `exports`, `files`, or build script yet. Its current application
is an internal Bun-served workspace app; the React/Vite task will define its
later distribution contract.

## Script contract

Preserve the existing root commands while switching their package-manager
invocations from npm to pnpm:

* `build`: compile Tesselations with the root `tsconfig.json`.
* `test`: run the Tesselations build, then its compiled Node test suite only.
* `draw`: build Tesselations, then delegate to `tesselations-studio`'s `dev` script.
* `test:draw`: build Tesselations, then delegate to `tesselations-studio`'s `test` script.
* `tesselations`: build Tesselations silently, then execute the compiled CLI.
* `prepack`: build Tesselations so future pack operations cannot package stale or
  missing library output.

Building first in `draw` and `test:draw` is required once Studio imports the
bare `tesselations` package: the workspace link resolves the package export at
`dist/src/index.js`, not the TypeScript files under `src/`.

Do not make `build` or `test` recursively invoke every workspace package. The
root is itself a workspace package, so a recursive script with the same name
could re-enter itself, and changing `test` to include Studio would violate the
settled command behavior.

## Phase 1: Establish workspace ownership

### 1.1 Add the pnpm workspace

Create `pnpm-workspace.yaml` with `draw` as the package glob/member. The root
package participates automatically and remains the workspace root.

Add the exact selected pnpm version to the root `packageManager` field. Use the
installed/currently selected pnpm 11.1.3 unless Corepack or repository policy
resolves a different exact version during implementation; in that case use the
version that actually generates the committed lockfile.

Do not run Dosido `workspace init-package`: its dry run moves the root library
to `packages/tesselations` and does not produce the settled directory layout.

### 1.2 Create the Studio manifest

Add `draw/package.json` with the package contract above. The manifest should
own Studio's existing Bun commands and declare `tesselations: workspace:*` as a
runtime dependency because `board-preview.js` calls the library at runtime.

Do not add dependencies that belong to the future React conversion.

### 1.3 Update the root manifest

Update `package.json` in place:

* retain the existing name, version, private flag, module type, bin, engines,
  TypeScript, and Node type dependencies;
* add `packageManager`;
* replace the string root export with an export containing explicit `types`
  and runtime targets;
* add `files: ["dist/src"]` so `dist/test`, `.tasks`, `draw`, and raw sources
  are not published;
* add `prepack` and update the scripts according to the script contract;
* move `dosido` from `dependencies` to `devDependencies`; and
* leave license, repository, author, keywords, and publication access metadata
  unset for the later release-preparation decision.

Retain `private: true`; `files` and export metadata prepare the package shape
without making accidental publication possible.

### Phase 1 acceptance

* `pnpm list -r --depth -1` reports exactly the root `tesselations` package and the
  nested `tesselations-studio` package.
* Studio has one `workspace:*` edge to Tesselations.
* Both manifests remain private.
* No application, test, source, HTML, or CSS file has moved.

## Phase 2: Enforce the package boundary

### 2.1 Route Studio production imports through Tesselations

Change `draw/board-preview.js` from two relative imports into `../src/...` to
one public package import:

```js
import { generateBoard, renderBoardSvg } from "tesselations";
```

Both names are already exported from `src/index.ts`; do not add new Tesselations
exports or subpath exports for this change.

### 2.2 Remove the test-only private import

Update `draw/board-preview.test.js` so it no longer imports `colors` from
`../src/svg/colors.ts`.

Keep the integration test focused on public renderer behavior. Continue to
assert that there are exactly 100 emitted tile fills, that their color values
are valid six-digit hex strings, and that fixed inputs are deterministic. An
additional assertion that the board contains multiple fill values is
reasonable, but do not duplicate the private palette or export `colors` merely
for this test.

Do not otherwise rewrite the Bun tests or application.

### 2.3 Verify with Dosido

After the import changes, run Dosido's boundary analysis:

```sh
dosido incoming src --json
dosido workspace graph . --folders draw --dry-run --json
```

The first command must report no incoming edges from `draw/` into `src/`.
Review the graph result to confirm Studio's library dependency is represented
as the package edge `tesselations`, with none of the three original
source-package-remainder blockers.

Do not force `workspace extract`: it requires a TS entry and would move files,
neither of which matches the settled package.

### Phase 2 acceptance

* `rg` finds no `../src` import anywhere under `draw/`.
* Studio production code imports Tesselations only from `"tesselations"`.
* Tesselations imports nothing from Studio.
* Dosido reports no Draw-to-source remainder edges.
* The public exports of Tesselations have not been widened for Studio tests.

## Phase 3: Standardize pnpm and regenerate dependency state

### 3.1 Remove npm workspace state

Delete `package-lock.json`. Do not retain or regenerate an npm lockfile after
this point.

Update all root manifest scripts to use `pnpm` where one script invokes
another. Delegation to Studio must use `pnpm --filter tesselations-studio ...` so
commands execute with `draw/` as the package working directory.

### 3.2 Regenerate the pnpm lockfile

Run `pnpm install` from the repository root after both manifests and
`pnpm-workspace.yaml` are present. Commit the resulting single
`pnpm-lock.yaml`.

Inspect the lockfile rather than assuming the install did the right thing:

* importers must include both `.` and `draw`;
* the `draw` importer must contain `tesselations` with `workspace:*`/workspace link
  resolution;
* the root importer must classify Dosido under `devDependencies`; and
* there must be no unintended React or Vite dependencies.

If pnpm changes the lockfile format or selected package versions, ensure those
changes come only from the declared manifests and the selected pnpm version.

### 3.3 Audit manifests with Dosido

Run:

```sh
dosido workspace cleanup-manifest . --dry-run --json
dosido workspace cleanup-manifest draw --dry-run --json
dosido workspace audit . --json
dosido workspace audit draw --json
```

Use cleanup only as a dry-run review unless its suggested changes are clearly
correct and within scope. `@types/node`, TypeScript, and Dosido are tooling and
may not appear in production imports; preserve intentional development
dependencies. Treat the previously observed root CLI script warning as a
possible Dosido parser limitation and verify the actual `dist/src/cli` target
directly.

### Phase 3 acceptance

* `pnpm-lock.yaml` is the only lockfile.
* A frozen pnpm install succeeds from the committed manifests and lockfile.
* The lockfile contains root and Draw importers with the intended workspace
  dependency direction.
* Dosido audits reveal no unaddressed stale export, files, or package-script
  paths after false positives are checked against the filesystem.

## Phase 4: Update project documentation

### 4.1 Switch setup and CLI examples to pnpm

Update `README.md` so setup uses:

```sh
pnpm install
pnpm test
```

Convert all CLI examples from `npm run tesselations -- ...` to the equivalent pnpm
form. Confirm argument forwarding works with the chosen spelling rather than
performing a blind textual replacement.

### 4.2 Document the current Studio commands

Add a concise Studio development section that identifies `draw/` as the
private `tesselations-studio` workspace package and documents the root entry points:

```sh
pnpm draw
pnpm test:draw
```

State only current behavior. Do not document React, Vite, package publication,
or a reusable Studio import before those exist.

### 4.3 Keep publication claims accurate

Do not claim the packages are published or ready to publish immediately.
Tesselations remains private and has no settled license. Documentation may describe
the workspace layout, but release instructions and registry metadata remain
out of scope.

### Phase 4 acceptance

* README setup and command examples use pnpm consistently.
* The documented Tesselations and Studio commands match actual root scripts.
* No npm install/run instructions remain unless they specifically describe an
  npm registry inspection command.

## Phase 5: Verify clean builds, commands, and package contents

### 5.1 Verify from clean generated output

Remove or isolate the existing ignored `dist/` output before testing so stale
files cannot satisfy Studio's new package import. Then run, in order:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
pnpm test:draw
```

Also test `pnpm test:draw` starting with no `dist/`; its root wrapper must build
Tesselations before Bun resolves the workspace package.

Expected behavior:

* `pnpm test` runs the compiled Node tests and does not invoke Studio tests;
* `pnpm test:draw` builds Tesselations, then runs the three existing Bun test files;
* all existing test assertions remain green; and
* no Draw file requires direct TypeScript source resolution across the package
  boundary.

### 5.2 Verify the CLI

Run a small deterministic command through the preserved root wrapper, for
example:

```sh
pnpm tesselations generate --width 2 --height 2 --seed monorepo-smoke
```

Confirm it exits successfully, emits valid JSON, identifies the supplied seed,
and contains a four-cell board. Also verify the executable target named by
`bin.tesselations` exists after the build.

### 5.3 Smoke-test Studio development

Start `pnpm draw` on an available local port, request the root page, and verify:

* the existing HTML is served successfully;
* the browser loads `app.js`, `styles.css`, and the workspace-backed preview
  dependency without console or module-resolution errors; and
* the server process is stopped after verification.

No visual redesign or screenshot baseline is required because the task does
not alter Studio UI or styling. A browser smoke test remains useful because
the changed bare package import must bundle correctly in Bun's browser path.

### 5.4 Inspect the future Tesselations package

Run `npm pack --dry-run --json` or pnpm's equivalent from the root and inspect
the reported file list. The package should contain:

* `package.json` and automatically included README metadata;
* `dist/src/index.js` and `dist/src/index.d.ts`;
* the compiled CLI and all runtime/declaration files below `dist/src`; and
* no `.tasks`, `draw`, `src`, `test`, `dist/test`, lockfile, or workspace file.

Do not remove `private: true` and do not publish the tarball. If a real pack is
created for inspection, place it outside the repository or clean it up after
verification.

### 5.5 Final boundary and worktree check

Rerun:

```sh
rg -n "\.\./src" draw
dosido incoming src --json
dosido workspace graph . --folders draw --dry-run --json
git diff --check
```

Review the final diff carefully because the worktree already contains changes
from adjacent board tasks. Do not revert, reformat, or include unrelated
changes; ensure the monorepo edits compose with the current `package.json`,
public exports, and tests.

### Phase 5 acceptance

* A clean frozen install, Tesselations build/test, and Studio test all pass.
* Root command behavior matches the pre-migration contract.
* The CLI and Studio server both work through root pnpm commands.
* Pack inspection includes only the intended Tesselations runtime/declaration tree
  and standard metadata.
* Dosido and text searches show a one-way package dependency with no relative
  source-boundary imports.
* `git diff --check` reports no whitespace errors.

## Expected file changes

```text
pnpm-workspace.yaml           create workspace membership
draw/package.json             create tesselations-studio package contract
package.json                  pnpm, exports/types, files, scripts, dev tooling
pnpm-lock.yaml                regenerate for both workspace importers
package-lock.json             delete; pnpm is authoritative
draw/board-preview.js         import public tesselations package
draw/board-preview.test.js    remove private palette import/assertion
README.md                     pnpm and Studio workspace commands
```

No other Draw implementation files should need changes. Changes outside this
list require a concrete build, test, or package-boundary reason discovered
during implementation.

## Deferred work

The following are explicitly outside this task:

* moving either package under a `packages/` directory;
* converting Studio to React, Vite, or TypeScript;
* defining or publishing a reusable `tesselations-studio` package entry;
* removing either package's private guard;
* selecting a license or adding release metadata;
* changing Tesselations's `dist/src` output layout or splitting its test tsconfig;
* publishing either package; and
* unrelated source, solver, renderer, or UI changes.
