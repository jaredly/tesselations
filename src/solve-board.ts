import {
  boardRhombusAngleDegrees,
  boardShape,
  isPlacementForShape,
  type Placement,
} from "./model/board.js";
import type { TileShape } from "./model/shape.js";
import { generateBoard } from "./solver/generate.js";
import { validateBoard } from "./validate/validate-board.js";

export type { Placement } from "./model/board.js";
export type { TileShape } from "./model/shape.js";

export interface TileCountBound {
  readonly min?: number;
  readonly max?: number;
}

export interface SolveStats {
  readonly decisions: number;
  readonly propagations: number;
  readonly backtracks: number;
  readonly solutions: number;
  readonly maxDepth: number;
  readonly elapsedMs: number;
  readonly attempts: number;
}

export interface PartialBoard {
  readonly shape?: TileShape;
  readonly rhombusAngleDegrees?: number;
  readonly width: number;
  readonly height: number;
  readonly cells: readonly (Placement | null)[];
}

export interface SolvedBoard {
  readonly shape: TileShape;
  readonly rhombusAngleDegrees?: number;
  readonly width: number;
  readonly height: number;
  readonly cells: readonly Placement[];
}

export interface SolveBoardOptions {
  readonly shape?: TileShape;
  readonly rhombusAngleDegrees?: number;
  readonly width: number;
  readonly height: number;
  readonly seed?: string | number;
  readonly fixed?: ReadonlyMap<number, Placement>;
  readonly partialBoard?: PartialBoard;
  readonly allowedTileTypes?: readonly number[];
  readonly allowedRotations?: readonly number[];
  readonly tileWeights?: Partial<Record<number, number>>;
  readonly tileCountBounds?: Partial<Record<number, TileCountBound>>;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
  readonly maxCellCount?: number;
}

export type SolveFailureStatus = "unsatisfiable" | "timeout" | "cancelled" | "search-limit";

export type SolveBoardResult =
  | {
    readonly status: "solved";
    readonly board: SolvedBoard;
    readonly seed: string;
    readonly stats: SolveStats;
  }
  | {
    readonly status: SolveFailureStatus;
    readonly seed: string;
    readonly stats: SolveStats;
  };

export function solveBoard(options: SolveBoardOptions): SolveBoardResult {
  const result = generateBoard(options);
  if (result.status !== "solved") {
    return {
      status: result.status,
      seed: result.seed,
      stats: result.stats,
    };
  }
  if (result.board === undefined) {
    throw new Error("Solver returned a solved status without a board");
  }

  const shape = boardShape(result.board);
  const validation = validateBoard(result.board, { requireComplete: true });
  if (!validation.valid || !validation.complete) {
    throw new Error("Solver returned an invalid or incomplete board");
  }
  const cells = result.board.cells.map((placement) => {
    if (!isPlacementForShape(placement, shape)) {
      throw new Error("Solver returned an invalid or incomplete placement");
    }
    return placement;
  });
  const rhombusAngleDegrees = boardRhombusAngleDegrees(result.board);
  return {
    status: "solved",
    board: {
      shape,
      ...(rhombusAngleDegrees === undefined ? {} : { rhombusAngleDegrees }),
      width: result.board.width,
      height: result.board.height,
      cells,
    },
    seed: result.seed,
    stats: result.stats,
  };
}
