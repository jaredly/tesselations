import type { Board } from "../model/board.js";
import { normalizeOptions, type GenerateOptions } from "./constraints.js";
import { search, type SolveStats } from "./csp-solver.js";

export interface EnumerateOptions extends GenerateOptions {
  readonly maxSolutions?: number;
  readonly uniqueBy?: "exact" | "board-symmetry";
}

export type EnumerationStatus = "complete" | "limit-reached" | "callback-stopped" | "timeout" | "cancelled" | "decision-limit";

export interface EnumerationSummary {
  readonly status: EnumerationStatus;
  readonly solutionCount: number;
  readonly seed: string;
  readonly searchStats: SolveStats;
}

export function enumerateBoards(
  options: EnumerateOptions,
  onSolution: (board: Board) => void | boolean,
): EnumerationSummary {
  if (options.maxSolutions !== undefined
    && (!Number.isInteger(options.maxSolutions) || options.maxSolutions <= 0)) {
    throw new RangeError("maxSolutions must be a positive integer");
  }
  if (options.uniqueBy === "board-symmetry") {
    throw new Error("board-symmetry deduplication is not implemented yet");
  }
  const normalized = normalizeOptions(options);
  const result = search(normalized, {
    ...(options.maxSolutions === undefined ? {} : { maxSolutions: options.maxSolutions }),
    onSolution(board) {
      return onSolution(board) !== false;
    },
  });
  return {
    status: result.completion,
    solutionCount: result.stats.solutions,
    seed: normalized.seed,
    searchStats: result.stats,
  };
}
