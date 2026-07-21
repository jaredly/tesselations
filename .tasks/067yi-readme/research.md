# Package README research

## Summary

The root README currently documents two independently publishable packages and
mixes consumer usage with repository workflows, project history, a planned game
integration, migration notes, and solver implementation details. The clearest
result is two package-owned READMEs:

* `README.md` should describe the `tesselations` library and CLI; and
* `draw/Readme.md` should describe the `tesselations-studio` React component.

The Studio section at root lines 25-56 can move almost verbatim, but the new
Studio README should add an installation command, the React peer requirement,
the required stylesheet import, and a concise controlled-value contract. The
root README should replace workspace-only `pnpm` examples with commands that
work for package consumers, lead with installation and one useful example, and
remove details that explain the implementation rather than the public contract.

This is primarily an editorial change. No source or export changes are needed.
There is, however, a separate publication blocker: the root package is still
marked `"private": true`. Both manifests also lack common npm metadata such as
description, license, repository, and keywords. Those manifest changes are not
required to split the documentation, but actual publication should account for
them.

## Current package boundaries

### `tesselations`

The root manifest owns the package named `tesselations`. It exposes:

* a `tesselations` executable at `dist/src/cli/tesselations.js`; and
* two runtime library exports, `solveBoard` and `piecesFromSolvedBoard`, plus
  their supporting TypeScript types from `src/index.ts`.

The package supports hex, square, and rhombus boards. The CLI additionally
supports generation, validation, exact enumeration, JSON output, and optional
SVG output. These are all appropriate root README topics.

The root `files` allowlist only names `dist/src`, but npm automatically includes
package metadata and a package README. Keeping the root README specific to the
root package prevents Studio documentation from appearing on the
`tesselations` npm page.

### `tesselations-studio`

`draw/package.json` owns `tesselations-studio`. It publishes its built `dist/`,
exports `TesselationsStudio` and its props/path types, and exposes the stylesheet
as `tesselations-studio/styles.css`. It has `react >=18` as a peer and
`tesselations` as a runtime dependency.

The component's intentionally small public contract is:

```ts
interface TesselationsStudioProps {
  readonly value: { readonly red: string; readonly blue?: string };
  readonly onChange: (value: TesselationsStudioPaths) => void;
  readonly className?: string;
}
```

The existing root Studio example accurately demonstrates that contract. The
text about omitted `blue` reflecting the red path is also consumer-facing and
belongs with it. Internal modes, state/history handling, geometry helpers,
preview generation, Vite configuration, and test commands do not belong in the
published package README.

## Root README findings

### Content to move to `draw/Readme.md`

Move the current `## Studio` section (lines 25-56), with these edits:

* remove the repository path and root development/test commands;
* introduce the package as a reusable controlled React component;
* add an npm installation example and note the React 18+ peer requirement;
* retain both the component and stylesheet imports;
* retain the controlled `value`/`onChange` example;
* retain the omitted-blue reflection behavior; and
* mention `className` only in a compact props list if the README includes one.

Root lines 97-110 and 181-188 mention paths exported by the Studio, but the
underlying path format is also accepted directly by the core CLI/library.
Those paragraphs should stay with the core package and be rewritten without
requiring readers to know about the Studio. A single optional sentence can link
to `tesselations-studio` as one way to author compatible path data.

### Content to cut or relocate

The following material makes the root README harder to scan without helping
most package consumers:

* **Repository setup (lines 18-23).** `pnpm install` and `pnpm test` are
  contributor workflows, not package setup. Remove them from the npm README or
  move them to `CONTRIBUTING.md` if contributor documentation is desired.
* **Autobiographical introduction (lines 5-16).** The long origin story and
  unreleased jigsaw-game reference delay the product description. Reduce this
  to a direct statement of what the package generates. A short attribution or
  background note can remain at the end if it matters to the project identity.
* **Repeated CLI examples (lines 60-95).** Separate examples for default hex,
  square, rhombus, candidate selection, partial completion, and validation make
  the CLI section longer than necessary. Keep one generation example, one
  non-default-shape example, and compact examples for validate/enumerate/SVG.
  Summarize the remaining options in prose or a small table.
* **Old layout migration note (lines 124-129).** Defaulting a missing `shape`
  to hex is a useful input contract. The statement about the former
  parallelogram interpretation is historical release-note material and can be
  removed unless already-persisted prerelease boards must be supported.
* **`@umkehr/jigsaw` adapter (lines 201-224).** This is a detailed recipe for a
  package that is neither a dependency nor part of the public API. Remove it
  from the primary README or move it to a separate integration example. Keep a
  short description of `PieceSet` fields so consumers can understand the
  geometry result.
* **CSP internals (lines 232-237).** Bigint domains, state counts, arc
  consistency, minimum-remaining-values search, and restart strategy are
  implementation details and should be cut.
* **Unimplemented symmetry behavior (lines 244-246).** `enumerateBoards` is not
  exported from the root library entry point, and the CLI does not accept
  `uniqueBy`. This statement currently documents an internal API and should be
  removed.

### Content to preserve, but tighten

Some detailed passages describe observable contracts and should not be lost:

* `solveBoard` has a discriminated result and only a solved result owns a
  complete `board`.
* A fixed seed is deterministic for the same options and package topology.
* `partialBoard` and `fixed` allow completion of an existing layout.
* `shape` defaults to hex; valid tile and rotation ranges vary by shape.
* Weights are preferences, while `tileCountBounds` are hard constraints.
* Rhombus angle validation and defaulting affect accepted inputs.
* Custom edge paths have a constrained SVG path grammar and normalized
  endpoints; omitted blue geometry reflects red geometry.
* Piece coordinates, local bounds, aggregate bounds, neighbor data, and
  result-local `edgeId` behavior matter to geometry consumers.
* The synchronous abort caveat is important: a newly fired abort cannot be
  delivered while the same JavaScript thread is blocked in the solver.
* CLI enumeration streams NDJSON and ends with a summary record.

These details should be placed beside the API or command they qualify instead
of under a catch-all `Solver behavior` section.

## Recommended root README structure

1. `# Tesselations`: one paragraph stating that the package generates
   edge-compatible hex, square, and rhombus tilings and can return board data,
   piece geometry, or SVG from the CLI.
2. `## Install`: `npm install tesselations`, with the Node 22+ requirement from
   the manifest.
3. `## Library`: lead with the existing `solveBoard` to
   `piecesFromSolvedBoard` example, then document result status, major options,
   path behavior, and coordinate/bounds behavior concisely.
4. `## CLI`: use installed-package commands such as `npx tesselations ...` (or
   bare `tesselations ...` after global installation), then cover generate,
   validate, enumerate, config precedence, and SVG path-file behavior.
5. Optional `## Background`: at most a brief attribution to Tessera/Busy
   Beetles, without the planned-game implementation narrative.

Library-first ordering is recommended because the manifest exposes a normal
ES module entry point and the recently narrowed public API is the clearest
stable contract. If the CLI is the primary product, the `Library` and `CLI`
sections can simply be reversed without changing their content.

The README should not use `pnpm tesselations` for consumer examples. That only
works because the repository defines a root script named `tesselations`; it is
not the command an npm consumer receives. Repository-specific development
commands can remain in a contributor document.

## Recommended Studio README structure

1. `# Tesselations Studio`: identify it as a controlled React editor for
   authoring red/blue edge paths and previewing supported tilings.
2. `## Install`: install `tesselations-studio` and React, noting React 18+.
3. `## Usage`: retain the current controlled component example and mandatory
   stylesheet import.
4. `## Props`: briefly describe `value`, `onChange`, and `className`.
5. `## Path behavior`: explain the `{ red, blue? }` format, normalization from
   `(0,0)` to `(1,0)`, and reflected-blue fallback.

Avoid documenting the standalone Vite shell as part of the published component
unless running the Studio as a standalone app is itself a supported consumer
workflow. The `dev`, `build`, `typecheck`, and test scripts are repository
maintenance details.

## Verification

This task only changes Markdown, so source tests are not necessary. Verify the
result with:

* a search confirming the root README no longer contains the Studio component
  example or workspace-only Studio commands;
* a search confirming every documented import and export matches
  `src/index.ts`, `draw/src/index.ts`, and both package manifests;
* Markdown rendering or visual inspection for heading hierarchy and code-block
  wrapping; and
* package dry runs for both package directories, confirming each tarball is
  associated with the correct README.

An attempted local `npm pack --dry-run --ignore-scripts` during research was
blocked by an existing npm cache ownership error outside this repository. This
does not affect the documentation analysis; the implementation can use pnpm's
pack command or repair/use a temporary npm cache when performing final package
verification.

## Open questions

1. Is the root package primarily intended as a library or a CLI? Library-first
   is recommended from the current public export surface, but this determines
   section order and how much command reference belongs in the README.
    - list the cli first, along with some nice SVG images demonstrating what it can do. then list the library API
2. Should the short Tessera/Busy Beetles origin note remain as project
   background, or should the README be entirely product-focused?
    - yes, leave that at the top
3. Does the `@umkehr/jigsaw` adapter need a permanent home in a separate example
   or integration document, or can it be removed outright?
    - yeah don't mention that at all
4. Should contributor setup move to a new `CONTRIBUTING.md`, or is deleting the
   two-command setup section sufficient for this repository?
    - sure we can have a CONTRIBUTING.md
5. Is publication configuration part of this task? The root package cannot be
   published while `private: true`; both packages would also benefit from npm
   description/license/repository metadata, but changing manifests is outside
   the stated README split.
    - sure let's do that now too
