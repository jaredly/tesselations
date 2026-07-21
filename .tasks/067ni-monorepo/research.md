# Monorepo research

## Summary

The least disruptive interpretation of this task is a pnpm workspace with two
packages while preserving the current directories:

```text
./                    # package: tesselations
  src/
  test/
  package.json
  tsconfig.json
  draw/               # package: tesselations-studio
    package.json
    app.js
    board-preview.js
    ...
pnpm-workspace.yaml
pnpm-lock.yaml
```

The workspace root can also be the publishable `tesselations` package; pnpm does not
require every package to live below `packages/`. This keeps `src/` as the
library source and makes the existing `draw/` directory the `tesselations-studio`
package without converting, renaming, or reorganizing its application files.
It also agrees with the follow-up React research, which assumes the Studio
package remains at `draw/`.

`tesselations-studio` should depend on `tesselations` through `workspace:*`, and its two
production imports should go through the public `tesselations` entry point rather
than reaching into `../src`. The remaining private import is test-only and
should be removed from the assertion rather than expanding Tesselations's public API
solely for a Studio test.

Dosido should be used to analyze and verify the package boundary. Its current
workspace commands do not directly create a package manifest inside an
existing non-TypeScript application directory. In particular,
`workspace init-package` implements a different layout by moving the current
library to `packages/tesselations`, while `workspace extract` requires the source
folder to have an `index.ts` or `index.tsx`. The implementation should not add a
fake TypeScript entry or move `draw/` merely to make it fit that command.

## Current repository state

The root `package.json` currently describes one private package named
`tesselations`:

* `src/index.ts` is the single library export.
* `src/cli/tesselations.ts` is emitted as `dist/src/cli/tesselations.js` and exposed by
  the `tesselations` bin.
* `test/**/*.ts` is compiled into `dist/test` by the same TypeScript project.
* root scripts build and test the library and directly run the Draw app/tests.
* the Draw app uses Bun for its development server and tests.
* the repository now has both `package-lock.json` and `pnpm-lock.yaml`.
* `dosido` 1.1.1 is currently in the root runtime `dependencies`, even though
  it is a repository refactoring tool rather than a Tesselations runtime dependency.

There is no `pnpm-workspace.yaml`, package-manager declaration, npm `files`
allowlist, license file, or package-specific manifest under `draw/`.

The current package is not publish-ready as-is. `npm pack --dry-run` includes
242 entries and about 1.3 MB unpacked, including `.tasks/`, Draw sources,
TypeScript sources, compiled tests, and source maps. A monorepo boundary alone
does not prevent these files from being published because the root is also the
`tesselations` package. The Tesselations manifest needs an explicit publication allowlist
or an equivalent npm ignore policy.

## Existing cross-package dependencies

Production Studio code has two imports into the library:

```text
draw/board-preview.js -> src/solver/generate.ts
draw/board-preview.js -> src/svg/render-board.ts
```

Both `generateBoard` and `renderBoardSvg` are already exported from
`src/index.ts`, so `draw/board-preview.js` can import them from `tesselations` without
changing its behavior.

One Studio test imports an internal constant:

```text
draw/board-preview.test.js -> src/svg/colors.ts
```

The test only uses `colors` to verify that emitted fill values belong to the
renderer palette. Exporting that implementation detail from `tesselations` would
widen the package API for a test. Prefer asserting the public renderer output
or duplicating the expected palette in the test. The former is less coupled;
for example, the test can verify that all 100 fills are six-digit colors and
that repeated generation is deterministic without asserting the private
palette source.

There are no imports from the library into `draw/`, so the desired dependency
graph is one-way:

```text
tesselations-studio -> tesselations
```

## Dosido findings

The prescribed Dosido workflow was run in dry-run/read-only modes.

### Dependency graph

`dosido workspace graph . --folders draw --dry-run --json` identifies `draw/`
as non-extractable today. It reports the two production imports and the one
test import above as source-package-remainder blockers. Rewriting the two
production imports through `tesselations` and removing the private test import will
make the logical package boundary clean even though an in-place package does
not need `workspace extract`.

`dosido incoming src --json` confirms those are the only three edges from
`draw/` into `src/`. The remaining incoming edges are the library's own tests,
which correctly remain with `tesselations`.

### `init-package` behavior

The dry run

```sh
dosido workspace init-package . packages/tesselations \
  --name tesselations --dry-run --json
```

would:

* replace the root manifest with a private workspace-only manifest;
* create `pnpm-workspace.yaml` containing `packages/*`;
* move `src/`, `test/`, `tsconfig.json`, and `README.md` into
  `packages/tesselations/`; and
* leave `draw/` outside that workspace glob.

It also copies the existing package scripts unchanged, leaving paths such as
`draw/server.js` invalid inside `packages/tesselations`. It therefore is not a
complete operation for this repository and does not implement the
path-preserving interpretation of the task.

This conventional `packages/tesselations` layout is viable if moving the library is
desired, but it has a larger diff, requires repairing scripts/documentation,
and conflicts with the phrase "src/ will remain" unless that phrase means only
that the internal source folder should keep its name. It would also require a
separate decision about whether Studio stays at `draw/` or moves to
`packages/tesselations-studio`.

### `extract` and `audit` behavior

The dry run

```sh
dosido workspace extract draw packages/tesselations-studio \
  --from-package . --name tesselations-studio --dry-run --json
```

stops because `draw/` has no
`index.ts`/`index.tsx` entry. This is expected: the command targets TS package
extraction, while the current Studio is a Bun-served plain JavaScript app.
Adding an artificial entry point is unnecessary and would overlap the future
React conversion.

`dosido workspace audit . --json` reports the `tesselations` script as referencing
a missing `src/cli/tesselations.js`, even though the actual script runs
`dist/src/cli/tesselations.js` after a build. This appears to be a path-detection
limitation for commands embedded in npm scripts. The audit is still worth
rerunning after the manifests settle, but that result should be verified
against actual build output rather than accepted mechanically.

## Recommended manifests

### Workspace declaration

Use pnpm as the single workspace manager, matching Dosido's workspace support:

```yaml
packages:
  - draw
```

The root package participates in the workspace automatically. Add a pinned
`packageManager` field to the root manifest using the pnpm major selected for
the project. The currently installed tool is pnpm 11.1.3, while the current
lockfile format is version 9 and can be consumed by recent pnpm versions.

Once pnpm is selected, remove `package-lock.json` and use pnpm syntax inside
scripts. Keeping two lockfiles makes dependency updates non-deterministic
across contributors and CI. This should be done only after confirming pnpm is
the intended package manager.

### `tesselations`

The existing root manifest can remain the `tesselations` package. Its package-owned
scripts should cover only the library and CLI; workspace orchestration can use
separate root script names such as `build:all` and `test:all`, or the existing
`build`/`test` names can become recursive commands with library-specific
scripts added underneath. Avoid a recursive root `build` script that invokes
itself because the root is also a workspace package.

Before actual publication, the manifest should also include:

* `private: false`, or removal of `private`, only when publication is intended;
* `types` or conditional export metadata pointing to
  `dist/src/index.d.ts`;
* a `files` allowlist, at minimum for the runtime/declaration output and
  README/license material;
* a `prepack` script that starts from a clean build and validates the package;
* repository, license, keywords, and author/maintainer metadata as appropriate;
  and
* Dosido moved from runtime `dependencies` to `devDependencies`, unless it is
  intentionally part of the installed library's runtime contract.

The existing string export target will normally find the adjacent declaration,
but an explicit `types` condition makes the package contract clear. The CLI
bin target and library export currently agree with the compiler's `dist/src`
layout. Changing to a cleaner `dist/index.js` layout is possible but is not
required for the monorepo task and would broaden it into build reconfiguration.

The `files` policy needs care because tests are emitted below `dist/test`.
Allowing all of `dist/` will still publish compiled tests. Options are:

* allow only `dist/src`, which is the narrowest change;
* split production and test TypeScript configs so the package build never
  emits tests into the publish tree; or
* change `rootDir`/output layout in a later publication-hardening task.

For this task, `files: ["dist/src", "README.md"]` is the pragmatic boundary,
with a license added once its terms are decided.

### `tesselations-studio`

Add `draw/package.json` without changing the Draw implementation. A minimal
current contract is conceptually:

```json
{
  "name": "tesselations-studio",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "bun --hot server.js",
    "test": "bun test geometry.test.js path-data.test.js board-preview.test.js"
  },
  "dependencies": {
    "tesselations": "workspace:*"
  }
}
```

Keeping Studio private is recommended for this intermediate task. Its current
HTML imports `app.js` directly, it has no distributable package entry/export,
and the next task will replace its bundling and component contract with React
and Vite. Publishing a placeholder package now would prematurely commit to a
package surface that is about to change. If both packages must be publishable
immediately, the Studio needs a separate definition of what consumers install
and import; that is not merely a monorepo conversion.

The root's existing `draw` and `test:draw` scripts can remain compatibility
aliases that delegate with `pnpm --filter tesselations-studio ...`. This keeps common
commands stable while package ownership moves into the Studio manifest.

## Dependency resolution and build order

Once `board-preview.js` imports from `tesselations`, the Studio will resolve the
library through its package export, currently `dist/src/index.js`. Therefore
the library must be built before Studio preview tests or the Bun server start
in a fresh checkout.

Workspace scripts should make that ordering explicit. pnpm's dependency-aware
recursive execution can build package dependencies first, but the Studio has
no build script until the React task. Useful commands include filtered runs
that include dependencies (`--filter tesselations-studio...`) or a root sequence
that builds `tesselations` before testing/serving Studio. The implementation should
verify this from a clean `dist/`, not only in the current checkout where stale
compiled files can hide an ordering error.

Using `workspace:*` is important: it guarantees local development resolves the
workspace package and prevents an accidental registry copy of `tesselations` from
satisfying Studio. pnpm rewrites workspace protocol ranges appropriately when
packing/publishing a dependent package later.

## Scope boundaries for this task

The monorepo task should change package boundaries and imports, but preserve the
Draw application's implementation:

* keep all existing `.js`, `.html`, and `.css` files in their current form;
* keep Bun as the Studio server and test runner for now;
* do not introduce React, Vite, TypeScript conversion, component exports, or a
  new source directory;
* do not reorganize Studio tests; and
* avoid changing runtime behavior or visual output.

The subsequent React task can then own Vite, React dependencies, file
conversion, component exports, CSS scoping, and the final Studio distribution
contract.

## Suggested implementation sequence

1. Resolve the directory-layout, package-manager, and Studio-publication
   questions below.
2. Add the pnpm workspace declaration and `draw/package.json` for the existing
   Bun app.
3. Change the Studio preview's production imports to the public `tesselations`
   package and remove the test-only private colors import.
4. Move Dosido to root development tooling and give `tesselations-studio` a
   `workspace:*` dependency on `tesselations`.
5. Split package-owned scripts from workspace orchestration while preserving
   convenient root aliases.
6. Add Tesselations's publication allowlist/type metadata, without changing its
   compiled output layout unless separately requested.
7. Regenerate only the pnpm lockfile and remove the npm lockfile if pnpm is
   confirmed as authoritative.
8. Rerun Dosido `incoming`, `workspace graph`, and `workspace audit` to verify
   the boundary and manifests.
9. Verify from a clean build: library build/tests, Studio tests, Studio server,
   CLI execution, workspace-wide commands, and `npm pack --dry-run` from the
   Tesselations package.

## Verification criteria

The task is complete when:

* pnpm recognizes both `tesselations` and `tesselations-studio` as workspace packages;
* no production or test file in Studio reaches into Tesselations with `../src/...`;
* Studio resolves `generateBoard` and `renderBoardSvg` through `tesselations`;
* a clean checkout/install can build Tesselations before exercising Studio;
* all existing Node and Bun tests pass without converting Draw files;
* the `tesselations` CLI still runs from its package script and packed bin target;
* the Studio development server still serves the existing app;
* `npm pack --dry-run` for Tesselations contains only intended publish artifacts;
  and
* the repository has one authoritative dependency lockfile.

## Open questions

1. **Must the current paths remain literal?** The recommended layout keeps the
   publishable `tesselations` package at the repository root and makes `draw/` a
   nested workspace package. Dosido's `init-package` instead moves the library
   to `packages/tesselations`. Does "src/ will remain" mean `src/` must remain at the
   repository root, or only that it remains the library's source folder?

    - sure

2. **Should Studio remain at `draw/`?** The React research already assumes it
   does. A conventional alternative is `packages/tesselations-studio`, but that adds
   file movement now and makes the next task's assumptions stale without a
   functional benefit.

    - sure

3. **Is pnpm authoritative?** Dosido's workspace tooling is pnpm-specific and a
   pnpm lockfile already exists, but the repository also has npm scripts and a
   committed `package-lock.json`. The recommendation is pnpm-only, with npm
   still usable for registry packing where needed.

    - yes, switch us to pnpm please

4. **Is `tesselations-studio` intended to be published now?** The recommendation is
   `private: true` until the React/Vite conversion defines a reusable entry and
   build. If the immediate goal is to reserve or publish both names, the Studio
   needs an explicit package contract in this task.

    - yeah private for now sounds good

5. **Should `tesselations` become publishable in this task or only structurally
   ready?** Removing `private` permits publication, but there is no license or
   repository/author metadata yet. It may be safer to keep the guard until
   those decisions and a pack-content check are complete.

    - only structurally ready

6. **What license should the packages declare and ship?** No license file is
   currently present. This is a release blocker for normal open-source
   publication even though npm technically permits publishing without one.

    - wait on that

7. **Should root command names retain their current behavior?** Today `npm
   test` tests only Tesselations and `npm run test:draw` tests Studio. A workspace
   convention could make `pnpm test` run both, but that is a behavior change.
   Compatibility aliases can preserve both granular commands.

    - let's keep current behavior

8. **Should publication exclude compiled test output through an allowlist or a
   build split?** The allowlist is smaller and adequate now; a separate build
   config gives a cleaner long-term `dist/` and may belong in a dedicated
   publication task.

    - allowlist is fine for now
