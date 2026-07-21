# Changelog setup implementation log

## Phase 1: Package changelogs

Added package-local changelogs at `CHANGELOG.md` and `draw/CHANGELOG.md`.
Both have an active `Unreleased` section, an entry for this setup task, and a
backfilled `0.1.0` section describing only the corresponding package's shipped
features.

No issues or workarounds were required.

## Phase 2: Package allowlists

Added each package-local `CHANGELOG.md` to the corresponding manifest's
`files` array. Package versions, exports, scripts, dependencies, and the
workspace lockfile were left unchanged.

No issues or workarounds were required.

## Phase 3: Agent guidance

Added a root `AGENTS.md` requiring a concise `Unreleased` changelog entry for
every completed task. The guidance routes root, Studio, and cross-package work
to the correct files, includes maintenance and documentation tasks, and keeps
released sections immutable outside explicit release work.

Issue: the first log patch inserted this phase before Phase 2 because it
matched a repeated status sentence. Reordered the Markdown sections so the log
follows the actual implementation sequence; no product file was affected.

## Phase 4: Verification

Verified that both manifests parse, remain at version `0.1.0`, and explicitly
include `CHANGELOG.md`. Verified that both changelogs contain exactly one
`Unreleased` section followed by `0.1.0`, the lockfile is unchanged, and
`git diff --check` passes.

Both package dry runs succeeded. The root tarball file list contains the root
changelog, and the Studio list contains its package-local changelog. Neither
list contains the other package's changelog or the repository-only
`AGENTS.md`. The prepack hooks rebuilt ignored `dist/` output as expected.

Issue: the Studio dry run printed a target `.tgz` path, which could imply an
artifact was written. Checked the workspace after both commands and confirmed
that `--dry-run` created no tarball files, so no cleanup workaround was needed.

Source tests were not run because the implementation changes only Markdown and
package file allowlists. The successful prepack builds and inspected dry-run
contents exercise the behavior changed by this task.
