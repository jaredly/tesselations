# Implementation log

## Phase 1: Configurable solver resource budget

Status: complete.

Initial findings:

* `normalizeOptions` is the shared validation boundary for solve, generate,
  enumerate, varied generation, and Studio board previews.
* The CLI already forwards JSON generation config structurally, but needs an
  explicit `--max-cells` override and documented output.
* The repository's normal `pnpm run build` invoked a dependency-state check in
  the non-TTY research environment. Direct local binaries remain available as a
  verification fallback; full CI-mode pnpm verification is reserved for Phase 5.

Implemented:

* Replaced the 20-per-axis cap with a 2,000-cell default budget checked before
  topology and per-cell allocations.
* Added public/internal `maxCellCount` opt-in support and a clear limit error.
* Added `--max-cells`, JSON-config precedence, help text, and generated settings
  output to the CLI.
* Added above-old-limit coverage for all shapes, a long narrow case, default and
  overridden boundaries, invalid budgets, public determinism, and CLI behavior.

Verification:

* Root TypeScript compilation passed.
* 41 focused solver, public API, and CLI tests passed.

Issue encountered:

* An initial determinism assertion compared complete solve results, but
  `elapsedMs` is intentionally nondeterministic. The assertion was corrected to
  compare solved board data while retaining status checks.

## Phase 2: Controlled Studio geometry

Status: complete.

Implemented:

* Added independently controlled/uncontrolled `shape` and
  `rhombusAngleDegrees` props plus matching callbacks.
* Kept reducer state as the uncontrolled fallback and derived controlled values
  directly, preserving paths and all undo histories on prop changes.
* Added shared Studio angle normalization to `1..179`, including `NaN` and
  infinity handling, and aligned both controls.
* Re-exported the core `TileShape` type from the Studio package root.
* Added controlled, uncontrolled, read-only, clamping, post-mount prop, and
  history-preservation component coverage.

Verification:

* Studio typechecking passed.
* The full 65-test Studio unit/component suite passed after Phases 2 and 3.

Issues and workarounds:

* The corrected imports referenced `TessellationsStudio.js`, but the source file
  still had the legacy `TesselationsStudio.tsx` spelling. The file was renamed
  through an intermediate filename so the case-insensitive filesystem recorded
  the correction.
* Refreshing workspace links first failed after pnpm's supply-chain check needed
  registry access and DNS was blocked. An approved network-enabled frozen install
  restored `node_modules` without lockfile changes.

## Phase 3: Live generated preview

Status: complete.

Implemented:

* Added a latest-input preview snapshot covering resolved shape, angle, and
  normalized red/blue paths.
* Automatically refreshes only an open preview and preserves its seed.
* Explicit Regenerate omits the prior seed, while closing marks the preview
  inactive so hidden edits do not solve boards.
* Added tests for controlled geometry refresh, external path refresh,
  Studio-emitted edits, seed reuse, explicit regeneration, and closed dialogs.

Issue encountered:

* The first dialog cleanup patch temporarily introduced two `onClose` JSX
  attributes. TypeScript caught it; cleanup was merged into one handler.

## Phase 4: Documentation and release metadata

Status: complete.

Implemented:

* Updated root and Studio READMEs for the configurable cell budget, controlled
  geometry, normalized angles, and live previews.
* Bumped both corrected package manifests to `0.2.0`.
* Consolidated task notes into `0.2.0` release sections and left fresh
  `Unreleased` sections.
* Built both packages and inspected emitted declarations for `maxCellCount`,
  `TileShape`, and all new Studio props.

Issues and workarounds:

* Running a root pnpm script without CI mode again triggered the managed
  wrapper's non-TTY modules-purge abort. CI mode is required in this environment.
* Changing workspace package versions invalidated pnpm's install metadata; the
  managed wrapper recreated `node_modules` and then hit restricted DNS. A second
  approved frozen install refreshed metadata. No lockfile content changed.

## Phase 5: Verification and handoff

Status: complete.

Issue encountered:

* The full core suite found a stale canonical SVG hash from the earlier package
  spelling correction. The renderer and explicit assertions had changed IDs
  from `tesselations-*` to `tessellations-*`, but the hash had not been updated.
  The generated SVG was confirmed to differ only by those corrected IDs, and the
  canonical hash was refreshed.
* Package inspection found the README and example generator referenced corrected
  `docs/images/tessellations-*` paths while the tracked SVG filenames retained
  the old spelling. The three assets were renamed so published README images
  resolve.

Verification completed:

* 143 core tests passed.
* 65 Studio unit/component tests passed.
* 3 Chromium Studio end-to-end tests passed.
* Core and Studio production builds passed.
* Both `0.2.0` package dry runs and final tarball builds contained the expected
  README, license, changelog, declarations, JavaScript, and package-local assets.
* A clean temporary consumer installed both tarballs, typechecked controlled
  Studio usage, and resolved `TileShape` through the published declaration graph.
* The packaged core solved a 2,001-cell rhombus board with
  `maxCellCount: 2_001` at runtime.
* `git diff --check`, manifest-version checks, and a legacy-spelling scan passed.

Additional issues and workarounds:

* Playwright's first run could not bind its localhost Vite server inside the
  sandbox (`EPERM`). Rerunning with approved local-server permissions passed all
  browser tests.
* The first clean-consumer install used the legacy package-level
  `pnpm.overrides` location. pnpm 11 ignored it and attempted to fetch the not-yet
  published corrected core package. Moving the temporary override to
  `pnpm-workspace.yaml` allowed both local tarballs to install together. This
  workaround is needed only before the user publishes core `0.2.0`.

Prepared release identifiers:

* `tessellations@0.2.0`
* `tessellations-studio@0.2.0`

Publication and the Umkehr dependency update were intentionally left to the
user, as requested.
