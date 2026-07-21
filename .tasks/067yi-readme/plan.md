# Package README implementation plan

## Goal

Give each publishable package a consumer-focused README, make the root README
CLI-first with generated SVG examples, move repository workflows into
`CONTRIBUTING.md`, and make both manifests ready for npm publication without
changing runtime behavior or the public API.

## Scope

Expected files:

```text
README.md
CONTRIBUTING.md
LICENSE
package.json
.gitignore
docs/images/tesselations-hex.svg
docs/images/tesselations-square.svg
docs/images/tesselations-rhombus.svg
draw/Readme.md
draw/LICENSE
draw/package.json
```

The exact image names may change, but the assets should live in one committed,
package-included documentation directory. Do not reuse `ok.svg`: it is ignored,
approximately 487 KB, and uses unusually complex custom edge paths that would
make the README examples and package unnecessarily large.

## Prerequisites

Two publication metadata values cannot be derived from the repository:

* choose the package license and add the corresponding root `LICENSE` file; and
* provide the canonical repository URL before adding `repository`, `homepage`,
  and `bugs` fields. There is currently no Git remote configured.

The documentation work can proceed without those values, but publication
metadata must not claim a license or repository that has not been selected.

## Phase 1: Create deterministic visual examples

1. Build the root CLI once.
2. Use the CLI itself to generate small, deterministic hex, square, and rhombus
   boards as SVG. Use fixed seeds and modest dimensions so each shape is clear
   at README width without producing large files. Give the rhombus example an
   explicit non-default angle so it visibly demonstrates that capability.
3. Prefer the built-in edge geometry and colored fills/borders over the large
   custom path currently in `ok.svg`. Check that all three images have tight,
   valid view boxes, legible pieces, and distinct silhouettes.
4. Store the results under `docs/images/`. Add a narrow `.gitignore` exception
   for that directory while continuing to ignore ad hoc generated `*.svg`
   files elsewhere.
5. Record the exact generation commands in `CONTRIBUTING.md` so the committed
   examples can be reproduced when rendering changes.

## Phase 2: Rewrite the root package README

1. Keep a shortened Tessera/Busy Beetles origin note at the top, as requested,
   but follow it immediately with a direct description of what `tesselations`
   provides: compatible hex, square, and rhombus tilings, JSON board data,
   piece geometry, and SVG output.
2. Add consumer installation instructions using `npm install tesselations` and
   state the Node 22+ requirement from the manifest.
3. Put `## CLI` before the library section. Use `npx tesselations` or the bare
   installed binary instead of the repository-only `pnpm tesselations` script.
4. Place the generated SVG examples near the CLI introduction, with concise
   labels and useful alt text. Show the matching deterministic generation
   commands so the images demonstrate real package output.
5. Consolidate CLI documentation:
   * keep one primary generation example and compact square/rhombus variants;
   * cover partial-board completion and candidate selection without giving
     each a large standalone subsection;
   * retain validation, enumeration, config precedence, and SVG output;
   * state that enumeration emits NDJSON solutions followed by a summary; and
   * retain observable defaults and validation rules for shapes and rhombus
     angles.
6. Add `## Library` after the CLI. Retain the existing
   `solveBoard`/`piecesFromSolvedBoard` example and tighten the surrounding
   contract documentation:
   * discriminated solve results and deterministic seeded behavior;
   * `partialBoard`, `fixed`, weights, and hard count bounds;
   * supported tile/rotation ranges by shape;
   * accepted path commands, endpoint normalization, and reflected-blue
     fallback;
   * piece-local geometry, aggregate bounds, neighbors, and result-local edge
     IDs; and
   * the synchronous `AbortSignal` limitation and worker recommendation.
7. Keep at most one optional link from the path documentation to
   `tesselations-studio` as an editor for compatible paths. Do not include the
   Studio component example or its repository commands in the root README.
8. Remove the unreleased jigsaw-game narrative, the entire `@umkehr/jigsaw`
   adapter, CSP algorithm/state-count details, unexported symmetry-enumeration
   behavior, and the obsolete parallelogram migration note.
9. Remove contributor setup commands from the root README; Phase 4 gives them a
   dedicated home.

## Phase 3: Add the Studio package README

1. Create `draw/Readme.md` for the `tesselations-studio` npm package.
2. Describe it as a controlled React component for authoring red and optional
   blue edge paths and previewing hex, square, and rhombus tilings.
3. Add consumer installation instructions for `tesselations-studio` and its
   React 18+ peer. Do not instruct consumers to install workspace dependencies
   or use root scripts.
4. Move and polish the current controlled component example, retaining both:

   ```ts
   import { TesselationsStudio } from "tesselations-studio";
   import "tesselations-studio/styles.css";
   ```

5. Add a compact props section for `value`, `onChange`, and `className`, matching
   the types exported by `draw/src/index.ts`.
6. Explain the `{ red, blue? }` value format, normalized `(0,0)` to `(1,0)` path
   convention, and the reflected-red fallback when `blue` is omitted or
   cleared.
7. Exclude Vite shell details, editor implementation, internal state/history,
   and development/test commands from this package README.

## Phase 4: Add contributor documentation

1. Create a root `CONTRIBUTING.md` containing prerequisites and repository
   setup with pnpm 11 and Node 22+.
2. Document the existing root workflows:
   * install dependencies;
   * build and run root tests;
   * start the Studio;
   * run Studio unit and end-to-end tests; and
   * build/check each package before publication.
3. Include the reproducible SVG-generation commands from Phase 1 and explain
   that only the curated `docs/images/` outputs are committed.
4. Keep contribution text operational and repository-specific; do not duplicate
   the consumer API reference from either package README.

## Phase 5: Make the manifests publication-ready

1. Update the root `package.json`:
   * remove `private: true`;
   * add a concise consumer-facing `description`;
   * add `author` using the repository's established author identity;
   * add relevant `keywords`;
   * add the chosen `license` value once confirmed;
   * add `repository`, `homepage`, and `bugs` once the canonical URL is known;
   * add `publishConfig.access: "public"` for explicit publication intent; and
   * include `docs/images` in `files` so relative README images render from the
     installed/npm-hosted package.
2. Update `draw/package.json` with its own accurate description, author,
   keywords, confirmed license/repository fields, and explicit public publish
   config.
3. Copy the chosen license text to `draw/LICENSE` so the separately packed
   Studio package contains it; keep that copy identical to the root license.
4. Add a Studio `prepack` script that runs its production build. The current
   `pack:check` script is useful manually but is not the npm publication hook.
5. Preserve `react >=18` as a peer dependency, `tesselations` as the Studio's
   runtime dependency, the CSS side-effect declaration, and the existing
   dist-based exports.
6. Confirm that pnpm publication rewrites `workspace:*` in the packed Studio
   manifest to a publishable dependency range. Do not hand-edit the workspace
   relationship merely to make a dry run pass.
7. Check package-name availability immediately before first publication; this
   is external registry state, not a repository property.

## Phase 6: Verify documentation and packages

1. Run Markdown whitespace/link checks and visually inspect both READMEs for
   heading flow, code wrapping, image sizing, and useful alt text.
2. Search the root README to confirm it contains no Studio component example,
   `pnpm draw`, `pnpm test:draw`, `@umkehr/jigsaw`, CSP internals, or obsolete
   layout migration text.
3. Cross-check every documented import, prop, command, option, default, and Node
   version against `src/index.ts`, `draw/src/index.ts`, the CLI source, and both
   manifests.
4. Run the root build/tests and Studio typecheck/unit tests because the
   publication hooks and manifests changed, even though runtime code did not.
5. Run package dry runs from the workspace root for both packages. Use pnpm's
   workspace-aware command so `workspace:*` is resolved correctly. If npm is
   also used, point it at a temporary writable cache rather than changing the
   existing user cache ownership.
6. Inspect both tarball manifests and file lists:
   * root contains its README, license, generated SVGs, executable, declarations,
     and runtime files, but no Studio README/source or contributor/task files;
   * Studio contains `draw/Readme.md` as its package README, license, declarations,
     JavaScript, and stylesheet, but no standalone/test source; and
   * packed dependency ranges and export targets resolve to files present in
     each tarball.
7. Install each produced tarball into a temporary consumer project. Verify the
   root ESM import and CLI help/generation, then verify the Studio component,
   type declarations, React peer resolution, and stylesheet subpath import.
8. Finish with `git diff --check` and review the final diff to ensure generated
   build output and ad hoc SVGs were not added.

## Completion criteria

The work is complete when the root npm documentation is CLI-first and specific
to `tesselations`, the Studio package has its own consumer README, contributor
commands live in `CONTRIBUTING.md`, all three generated examples render from the
packed root README, both manifests contain truthful publication metadata, and
both tarballs pass isolated consumer checks.
