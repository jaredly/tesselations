# Package README implementation log

## Phase 1: Visual examples

Started deterministic CLI-generated SVG examples for hex, square, and rhombus
boards. The repository globally ignores `*.svg`, so the curated documentation
directory needs a narrow ignore exception.

Issue: the initial `pnpm run build` aborted with
`ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`. The existing modules layout
required pnpm to recreate it, but the non-interactive shell could not answer the
confirmation prompt. Workaround: run pnpm with `CI=true` so dependency state can
be reconciled non-interactively.

Issue: dependency reconciliation then attempted registry access and received
`ENOTFOUND` in the restricted environment. Existing compiled output remains
available for asset generation; dependency installation and final verification
will be retried with approved network access.

Bug found: `package.json` points the `tesselations` bin and local wrapper script
at `dist/src/cli/tesselations.js`, but the source/build output is named
`tessera.ts`/`tessera.js`. The current installed CLI would be broken. This will
be corrected with the publication manifest work.

Generated and visually inspected three `5x4` examples. The SVGs use fixed seeds,
the built-in beetle-like path, colored borders, and total about 140 KB. A browser
plugin bootstrap failed with `Cannot redefine property: process`; workaround:
ImageMagick rendered a temporary montage for visual inspection. The SVGs
themselves remain direct CLI output.

## Phase 2: Root README

Rewrote the root README for consumers. It now keeps a short origin note, leads
with npm installation and the visual CLI workflow, uses installed-package
commands, and places the narrowed library API second. Removed repository setup,
the planned game narrative, the `@umkehr/jigsaw` adapter, solver internals,
unexported symmetry behavior, and obsolete migration detail. Preserved public
input/result, path, geometry, determinism, and cancellation contracts in shorter
sections near the APIs they qualify.

## Phase 3: Studio README

Added `draw/Readme.md` for the separately published React package. It includes
consumer installation, the required stylesheet import, a controlled component
example, the three public props/types, and red/blue reflection behavior. It
intentionally excludes the standalone Vite shell and repository scripts.

## Phase 4: Contributor documentation

Added `CONTRIBUTING.md` with Node/pnpm prerequisites, core and Studio workflows,
test commands, package dry runs, and exact commands for regenerating the three
curated README images. Repository setup no longer needs to live in either npm
package README.

## Phase 5: Publication manifests

Removed the root `private` flag and added descriptions, author identity,
keywords, and explicit public publish configuration to both manifests. Added
the README image directory to the root package files and a Studio `prepack`
build hook; simplified `pack:check` so that hook is the single build path.

Fixed the discovered CLI packaging bug by changing the bin and local wrapper
from nonexistent `dist/src/cli/tesselations.js` to the actual
`dist/src/cli/tessera.js` output.

Blocker: license and repository/homepage/bugs metadata remain unset. The
repository has neither a license file nor a configured Git remote, so adding
those values would require inventing legal/project metadata. Add them once the
license and canonical repository URL are supplied; publication can technically
proceed without them, but should not do so accidentally.

## Phase 6: Verification

Restored the workspace dependencies with approved registry access after pnpm
had removed the previous modules directory. The lockfile was unchanged and all
141 packages were reused from the local store.

The first root test run passed 114 of 137 tests and exposed two pre-existing
rename bugs:

* the CLI integration harness still targeted nonexistent
  `src/cli/tesselations.js`, causing all 22 CLI tests to fail; and
* the SVG renderer's canonical hash had not been updated when SVG definition
  IDs changed from `tessera-*` to `tesselations-*`.

Updated the harness path and canonical hash to match the current source and
deterministic renderer output. No runtime behavior was changed by these test
repairs.

The Studio typecheck then found a third incomplete rename: all public imports
and the component symbol use `TesselationsStudio`, while the source file was
still `TesseraStudio.tsx`. This prevented TypeScript, Vite, and package builds
from resolving the component. Renamed the source file to match its existing
imports and public API.

Package dry runs succeeded. The root tarball contains its README, all three SVG
assets, declarations, runtime files, and `dist/src/cli/tessera.js`. The Studio
tarball contains `Readme.md`, declarations, bundled JavaScript, and CSS. Its
packed manifest correctly rewrites `workspace:*` to `tesselations: 0.1.0`.

Issue: an offline isolated install tried to resolve that rewritten Studio
dependency from the registry even with the root tarball listed separately. This
is expected while version `0.1.0` is unpublished. Workaround for the prepublish
consumer check: add a temporary-project-only pnpm override mapping
`tesselations` to the local root tarball.

The first override attempt used the former `package.json#pnpm.overrides`
location, which pnpm 11 warns is no longer read. Moved the temporary override to
`pnpm-workspace.yaml`, the current configuration location.

Bug found: the installed CLI bin exited with status 0 but produced no output.
pnpm's shim invokes the JavaScript through a symlinked/noncanonical path, while
the CLI's main-module guard compared raw URL/path strings. Fixed detection by
comparing real paths and added an integration test that executes the CLI through
a temporary symlink.

Repacked and reinstalled both tarballs after the fix. The isolated consumer
successfully imported both runtime APIs, resolved the stylesheet export, ran
CLI help, and generated a square board through the installed bin.

Issue: the root README initially linked to `./draw/Readme.md`, but `draw/` is
correctly excluded from the root package tarball. Replaced it with the Studio's
npm package URL so the published root README does not contain a broken link.

Final verification results:

* root build and Node tests: 138 passed;
* Studio typecheck: passed;
* Studio unit tests: 58 passed;
* Studio Chromium end-to-end tests: 3 passed;
* root and Studio production/prepack builds: passed;
* both package dry runs and packed-manifest inspections: passed;
* isolated tarball runtime, stylesheet, CLI help, and CLI generation checks:
  passed;
* package JSON parsing, README exclusion/asset checks, and `git diff --check`:
  passed; and
* read-only npm registry checks returned 404 for both `tesselations` and
  `tesselations-studio`, so both unscoped names appear available as of
  2026-07-21. Availability can change before publication.

Removed the generated tarballs after verification. The temporary consumer
project remains outside the repository under `/tmp` and does not affect the
working tree.

Remaining blocker: choose a license and canonical repository URL, then add the
license files and matching manifest metadata before publishing. No license,
repository, homepage, or bug-tracker values were guessed.

## Publication metadata follow-up

The project owner selected MIT and provided
`https://github.com/jaredly/tesselations.git`. Added matching license files to
both package roots, MIT manifest declarations, root and package-directory
repository metadata, homepages, issue URLs, and README license links.

Issue: `npm whoami` returned `E401 Unauthorized`. The repository and tarballs
can be publication-ready, but the publishing shell still requires `npm login`
or a valid npm token before a real publish can succeed.

The branch advanced during the authentication check with intentional changes
to suppress JSON stdout for `generate --svg` and to revise renderer colors. The
root suite exposed five stale CLI assertions and one stale SVG snapshot. Updated
the tests and README to the committed behavior without changing runtime output.
