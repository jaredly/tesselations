# Repository guidance

## Changelogs

Every completed task that involves code changes must add a concise bullet to the `Unreleased` section of
each affected publishable package's changelog:

- Update `CHANGELOG.md` for changes to the root library, CLI, root package
  metadata, or repository-wide behavior.
- Update `draw/CHANGELOG.md` for changes to the React Studio or its package
  metadata.
- Update both changelogs when a task affects both packages.

Record the outcome of every task, including maintenance and documentation work
without a consumer-facing feature. Describe the result rather than
implementation steps, tests, commit messages, or task bookkeeping.

Add entries only to `Unreleased`. Do not rewrite a released version section
unless the task explicitly prepares or corrects a release.
