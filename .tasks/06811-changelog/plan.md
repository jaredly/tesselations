# Changelog setup implementation plan

## Goal

Add package-local changelogs for both published npm packages, include them in
their package tarballs, and add repository guidance requiring agents to update
the relevant changelog whenever they complete a task.

The implementation should remain deliberately lightweight like Umkehr: plain
Markdown maintained by contributors and agents, with no changelog dependency,
generator, release script, or CI workflow.

## Settled decisions

The research and inline answers establish the following requirements:

* Both public packages get their own changelog.
* Both changelogs backfill the already-published `0.1.0` release.
* Future task entries are collected under `Unreleased`; the user had no date or
  heading preference, and this gives agents a stable section to update before
  the next version is known.
* A root `AGENTS.md` instructs agents to update changelogs as part of completing
  every task.
* Changelogs remain manual. Do not add Changesets, conventional-changelog,
  release-it, semantic-release, or GitHub release automation.
* Do not link changelogs from the package READMEs in this task; Umkehr does not
  require that, and npm tarball inclusion is the relevant package contract.

## Expected files

```text
AGENTS.md
CHANGELOG.md
package.json
draw/CHANGELOG.md
draw/package.json
.tasks/06811-changelog/plan.md
```

`research.md` and `task.md` remain unchanged except for the user's existing
inline answers. No source, test, lockfile, README, license, or generated `dist/`
change should be necessary.

## Changelog convention

Use the same simple heading and flat-bullet style as Umkehr, extended with an
`Unreleased` section for ongoing task work:

```md
# Changelog

## Unreleased

- Description of a completed task's package-visible result.

## 0.1.0

- Initial release description.
```

Do not add dates, Keep a Changelog category headings, comparison links, commit
hashes, task IDs, or implementation logs. Released sections are historical and
must not be edited for later task work. At release time, the accumulated
`Unreleased` bullets can be moved under the new manifest version and an empty
`Unreleased` section restored.

## Phase 1: Add the package changelogs

### 1.1 Root `tesselations` changelog

Create `CHANGELOG.md` with:

* `# Changelog` as the document title;
* `## Unreleased` at the top;
* one maintenance bullet recording that this task adds packaged release notes
  and repository changelog guidance; and
* a `## 0.1.0` baseline describing the consumer-facing features already
  published on 2026-07-21.

The `0.1.0` bullets should cover:

* the initial TypeScript library and command-line tool;
* generation, validation, and enumeration for hexagon, square, and rhombus
  boards;
* the public solving and piece-geometry API; and
* SVG rendering with built-in or custom red and blue edge paths.

Keep wording concise and oriented around shipped behavior. Do not document the
internal CSP, test counts, repository migrations, or planned integrations.

### 1.2 Studio changelog

Create `draw/CHANGELOG.md` with the same heading structure. Its `Unreleased`
section should record the addition of packaged release notes and the shared
maintenance convention for Studio.

Its `0.1.0` baseline should cover:

* the initial controlled React path editor;
* independent red and blue path authoring with reflected-red fallback for an
  omitted blue path; and
* previews across hexagon, square, and rhombus tesselations.

Keep Studio-specific behavior out of the root changelog and core-library/CLI
behavior out of the Studio changelog.

### Phase 1 acceptance

* Both package roots contain a `CHANGELOG.md`.
* Both files put `Unreleased` before `0.1.0`.
* Both backfilled entries describe only their respective published package.
* This task has an `Unreleased` entry in both files because it affects both
  packages.

## Phase 2: Include changelogs in package tarballs

### 2.1 Root manifest

Add `"CHANGELOG.md"` to the root `package.json#files` array alongside
`"dist/src"` and `"docs/images"`.

Preserve the manifest's existing order and formatting. Do not change package
version `0.1.0`; the changelog is documenting the existing publication, not
creating a new release.

### 2.2 Studio manifest

Add `"CHANGELOG.md"` to `draw/package.json#files` alongside `"dist"`.

Again, retain version `0.1.0` and leave exports, scripts, dependencies, peer
dependencies, and publication metadata untouched.

No lockfile update should result because only package file allowlists change.

### Phase 2 acceptance

* Both manifests parse as JSON.
* Each `files` array explicitly includes its package-local `CHANGELOG.md`.
* Neither package version or dependency graph changes.
* `pnpm-lock.yaml` is unchanged.

## Phase 3: Add agent maintenance guidance

Create a root `AGENTS.md` so its instructions apply to the entire repository.
Keep it narrowly focused on the requested changelog policy rather than adding
unrelated engineering conventions.

The guidance must state:

1. Every completed task adds a concise bullet to the `Unreleased` section of
   every affected publishable package.
2. Changes to the root library, CLI, root package metadata, or repository-wide
   behavior update `CHANGELOG.md`.
3. Changes to the React Studio or its package metadata update
   `draw/CHANGELOG.md`.
4. Cross-package tasks update both changelogs.
5. Even tasks without a consumer-facing feature should receive a short
   maintenance/documentation note in the affected changelog, because the user
   explicitly requested an entry for every completed task.
6. Entries describe outcomes, not implementation steps, test commands, commit
   messages, or task bookkeeping.
7. Agents append to `Unreleased` and do not rewrite released version sections
   unless the task is explicitly preparing/correcting a release.

Use `AGENTS.md` only for the ongoing rule. Do not duplicate the full historical
`0.1.0` feature lists there.

### Phase 3 acceptance

* `AGENTS.md` exists at the repository root and applies to both package trees.
* An agent can determine unambiguously which changelog(s) a task must update.
* The instructions cover maintenance-only tasks as well as user-visible
  features.
* The guidance does not introduce new release tooling or require per-commit
  entries.

## Phase 4: Verify the packaged result

### 4.1 Static checks

1. Parse both manifests, for example with Node, and assert their `files` arrays
   contain `CHANGELOG.md`.
2. Check both changelogs for one `Unreleased` heading followed by the historical
   `0.1.0` heading.
3. Review `AGENTS.md` against the routing rules above.
4. Run `git diff --check`.
5. Inspect the diff and confirm no lockfile, source, compiled output, README, or
   unrelated metadata changed.

### 4.2 Package dry runs

Run the existing package checks:

```sh
pnpm pack --dry-run
pnpm --filter tesselations-studio pack --dry-run
```

Inspect the reported file lists and confirm:

* the root tarball contains the root `CHANGELOG.md` and not
  `draw/CHANGELOG.md` or `AGENTS.md`; and
* the Studio tarball contains `draw/CHANGELOG.md` as package-local
  `CHANGELOG.md` and not the root changelog or `AGENTS.md`.

The pack hooks will build packages as part of the dry run. Generated `dist/`
output is ignored and should not be added to the change. Source test suites are
not required because this task changes only Markdown and package allowlists; a
pack failure must still be investigated because tarball inclusion is the core
behavior being changed.

### Phase 4 acceptance

* Both package dry runs succeed.
* Each tarball contains exactly its own changelog.
* Repository-only agent guidance is excluded from both tarballs.
* Static checks pass and the final diff remains scoped to the expected files.

## Completion criteria

The task is complete when both npm packages have accurate `Unreleased` and
`0.1.0` changelog sections, each manifest packages the corresponding changelog,
root agent instructions require a relevant changelog entry for every completed
task, and both package dry runs prove the files land in the correct tarballs
without unrelated repository changes.
