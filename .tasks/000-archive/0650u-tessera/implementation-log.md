# Tesselations implementation log

## 2026-07-18

### Scaffold

* Started a strict ESM TypeScript package targeting Node 22 or newer.
* Selected Node's built-in test runner to avoid a test-framework runtime
  dependency.
* Kept TypeScript and Node typings as development-only dependencies.

Issues/workarounds: no TypeScript compiler was installed in the repository, so
the project declares it locally and requires dependency installation before the
first build.

The initial sandboxed dependency install stalled because network access was
blocked. It was cancelled and rerun with approved network access; installation
then completed with no audit findings.

### Model and validator

* Added the generated eight-tile catalog, all 48 rotations, axial-grid neighbor
  math, board JSON helpers, and structured validation diagnostics.
* Added exhaustive direction/matching tests and regression fixtures for the
  periodic motif, partial boards, bad placements, and invalid dimensions.

Issue: strict indexed-access checking correctly flagged that array reads can be
`undefined` at the type level. The validator now guards those reads explicitly;
compiler strictness was retained.

Verification: 6 model and validator tests pass.

### CSP generation

* Added 48-bit `bigint` domains, precomputed directional compatibility masks,
  arc-consistency propagation, MRV search, seeded weighted candidate ordering,
  and mutation-trail backtracking.
* Added fixed maps and partial-board inputs, board-size validation capped at
  `20 x 20`, timeouts, cancellation checks, solver statistics, and mandatory
  output validation.

Limitation: the synchronous solver checks an `AbortSignal`, but JavaScript on
the same thread cannot deliver a new abort event during a blocking search. True
mid-search cancellation will require running the solver in a worker; an already
aborted signal works now.

Verification: 13 cumulative tests pass, including deterministic generation,
different-seed variation, partial-board preservation, contradictions, timeout,
and cancellation.

### Enumeration and CLI

* Reused the CSP traversal for callback-streamed enumeration with limits,
  callback stop, timeout, cancellation, and bounded solution memory.
* Added Node CLI commands for validation, generation, and NDJSON enumeration.
* Added versioned board JSON parsing and output.

Bug: the first CLI implementation attempted to call `shift` on a readonly
positional argument array. It was changed to indexing and slicing so the public
readonly contract remains intact.

Deferred: `board-symmetry` deduplication fails explicitly rather than silently
returning exact-only results.

Verification: 18 cumulative tests pass; generation and enumeration CLI smoke
runs both emitted valid versioned output.

### Variety and count controls

* Added preferred tile weights, hard per-type minimum/maximum counts, frequency
  and repetition metrics, weighted scoring, and caller-sized candidate pools.
* Candidate results retain the pool seed and exact selected seed so the chosen
  board is reproducible.
* Added CLI candidate selection and metric output.

Bug: CLI candidate metadata initially relied on an insufficient runtime type
check, then a follow-up edit omitted a closing parenthesis. The final code uses
an explicitly typed optional candidate result and passes strict compilation.

Verification: 23 cumulative tests passed before performance work, including
hard-count enforcement, impossible bounds, deterministic metrics, preferred
weights, and best-of-pool selection.

### Performance and SAT decision

The first benchmark exposed a bad search tail: `10 x 10` boards completed in a
few milliseconds, but a `20 x 20` seed remained in backtracking for over a
minute. The run was stopped rather than allowed to continue.

Workaround/fix: generation now uses deterministic random restarts with a default
2,000-decision budget per attempt and up to eight restarts. Enumeration remains
an uninterrupted exhaustive traversal. Exhausting the generation search budget
returns `search-limit`, not a false `unsatisfiable` result.

Post-fix benchmark on 50 seeds per size:

* `10 x 10`: 2.35 ms median, 3.70 ms p95, 28.08 ms maximum.
* `20 x 20`: 12.09 ms median, 85.11 ms p95, 97.08 ms maximum; at most two
  attempts.
* Ten-candidate `20 x 20` variety selection: 121.51 ms total.

All benchmark outputs were independently validated. The custom CSP comfortably
meets the initial `20 x 20` target, so the optional SAT backend is deferred. It
would add dependency and cross-runtime complexity without addressing a current
performance need; it remains useful later for cross-checking hard global
constraints.

Verification: 24 cumulative tests pass after the restart regression test was
added.

### Remaining limitations

* Mid-search cancellation needs a worker wrapper because the current public
  solve is synchronous.
* Board-symmetry deduplication is intentionally not implemented.
* Randomized backtracking is biased; variety controls do not provide uniform
  sampling.

### Final verification

* Strict TypeScript build and all 24 tests pass.
* A five-candidate `20 x 20` CLI smoke run completed, emitted variety metrics,
  and returned a valid 400-cell board.

Environment issue: `npm pack --dry-run` could not use npm's configured Zed cache
because it contains root-owned files outside this repository. Packaging was
rechecked with a temporary writable npm cache; no project permissions were
changed.
