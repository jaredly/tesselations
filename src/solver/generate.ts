import type { Board } from "../model/board.js";
import { normalizeOptions, type GenerateOptions } from "./constraints.js";
import { search, type SolveStats, type SolveStatus } from "./csp-solver.js";

export interface GenerateResult {
  readonly status: SolveStatus;
  readonly board?: Board;
  readonly seed: string;
  readonly stats: SolveStats;
}

export function generateBoard(options: GenerateOptions): GenerateResult {
  const normalized = normalizeOptions(options);
  const startedAt = performance.now();
  let board: Board | undefined;
  let completion: ReturnType<typeof search>["completion"] = "decision-limit";
  let attempts = 0;
  const totals = {
    decisions: 0,
    propagations: 0,
    backtracks: 0,
    solutions: 0,
    maxDepth: 0,
    elapsedMs: 0,
    attempts: 0,
  };
  for (let attempt = 0; attempt <= normalized.maxRestarts; attempt += 1) {
    const elapsed = performance.now() - startedAt;
    const remainingTimeout = normalized.timeoutMs === undefined
      ? undefined
      : Math.max(0, normalized.timeoutMs - elapsed);
    const attemptOptions = {
      ...normalized,
      seed: attempt === 0 ? normalized.seed : `${normalized.seed}:restart:${attempt}`,
      ...(remainingTimeout === undefined ? {} : { timeoutMs: remainingTimeout }),
    };
    const result = search(attemptOptions, {
      maxSolutions: 1,
      decisionLimit: normalized.decisionLimitPerRestart,
      onSolution(solution) {
        board = solution;
        return false;
      },
    });
    attempts += 1;
    completion = result.completion;
    totals.decisions += result.stats.decisions;
    totals.propagations += result.stats.propagations;
    totals.backtracks += result.stats.backtracks;
    totals.solutions += result.stats.solutions;
    totals.maxDepth = Math.max(totals.maxDepth, result.stats.maxDepth);
    if (board !== undefined || completion !== "decision-limit") {
      break;
    }
  }

  let status: SolveStatus;
  if (board !== undefined) {
    status = "solved";
  } else if (completion === "timeout") {
    status = "timeout";
  } else if (completion === "cancelled") {
    status = "cancelled";
  } else if (completion === "decision-limit") {
    status = "search-limit";
  } else {
    status = "unsatisfiable";
  }

  return {
    status,
    ...(board === undefined ? {} : { board }),
    seed: normalized.seed,
    stats: {
      ...totals,
      elapsedMs: performance.now() - startedAt,
      attempts,
    },
  };
}
