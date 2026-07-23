# Implementation log

## Phase 1: Public preset catalog

- Added the supplied hex and square paths as readonly, typed public data in
  `draw/src/presets.ts`.
- Exported the catalog and item type from the package root and documented their
  shape and reflected-blue behavior.
- Added validation for catalog order, per-shape ID uniqueness, parser support,
  normalized endpoints, and the intentionally absent rhombus entry.
- Verification: the full Studio unit suite (68 tests) and TypeScript check
  passed.
- Issues encountered: none.

## Phase 2: Atomic preset loading

- Added a dedicated reducer action that replaces red/blue Path and Draw data
  together, resets all histories, exits delete mode, and switches to Path mode.
- Preserved shape, rhombus angle, and active color across preset loads.
- Added reducer coverage for authored blue, reflected-blue restoration,
  cross-mode consistency, history reset, and preserved editor context.
- Verification: the full Studio unit suite (70 tests) and TypeScript check
  passed.
- Issues encountered: none.

## Phase 3: Visual preset row

- Extracted the existing tile SVG into a reusable internal renderer so preset
  thumbnails and the main tile catalog share edge placement and styling.
- Added an Examples strip below the editor with fixed tile-type-0 thumbnails,
  shape-specific catalogs, accessible command names, and horizontal overflow.
- Preset thumbnails parse and normalize catalog paths, including the reflected
  red fallback when blue is omitted.
- Wired buttons to the atomic reducer action and added component coverage for
  shape changes, thumbnail tile type, single emission, blue removal, history
  reset, active color preservation, and switching back to Path mode.
- Issue: the first component-test run used `jest-dom`-style enabled/disabled
  matchers, but this suite does not install those extensions. Replaced them
  with the repository's existing `HTMLButtonElement.disabled` assertions; no
  application workaround was needed.
- Verification: all 73 unit/component tests and TypeScript checking passed.

## Phase 4: Browser coverage and release verification

- Added an end-to-end workflow for tile-type-0 thumbnails, complete Rags
  loading, reflected-blue restoration, Path-mode switching, history reset, and
  shape-specific visibility.
- Added the required Studio `Unreleased` changelog entry.
- Verified the package with 73 unit/component tests, TypeScript checking, the
  production library build, four Chromium end-to-end tests, declaration
  inspection, and `git diff --check`.
- Captured and inspected full-page desktop (`1440x1100`) and mobile
  (`390x844` viewport) screenshots. The row stays below the editor, contains
  horizontal overflow, fits `Sea Creatures`, and does not overlap surrounding
  controls. Representative thumbnail crops contained 469 and 522 colors,
  confirming nonblank SVG output.
- Issue: the first Playwright run could not bind its localhost server inside
  the filesystem sandbox (`listen EPERM`). Re-ran the same suite with the
  approved localhost permission; all four tests passed.
- Issue: the in-app browser runtime failed setup by attempting to redefine a
  protected `process` property, including after a clean retry. Used the
  repository's installed Playwright Chromium CLI for screenshots instead; this
  affected verification tooling only, not the application.
