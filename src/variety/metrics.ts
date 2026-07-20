import type { Board } from "../model/board.js";
import { DIRECTIONS, neighborIndex, opposite, type Direction } from "../model/hex-grid.js";
import { stateId } from "../model/tile.js";

export interface VarietyMetrics {
  readonly tileTypeCounts: readonly number[];
  readonly rotationCounts: readonly number[];
  readonly tileTypeEntropy: number;
  readonly rotationEntropy: number;
  readonly equalTileNeighborPairs: number;
  readonly maximumAxisRun: number;
  readonly repeatedNeighborhoods: number;
  readonly targetFrequencyError: number;
}

function entropy(counts: readonly number[]): number {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total === 0) {
    return 0;
  }
  return counts.reduce((result, count) => {
    if (count === 0) {
      return result;
    }
    const probability = count / total;
    return result - probability * Math.log2(probability);
  }, 0);
}

function targetError(counts: readonly number[], target?: readonly number[]): number {
  if (target === undefined) {
    return 0;
  }
  if (target.length !== 8 || target.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new RangeError("Target tile frequencies must contain eight non-negative finite values");
  }
  const targetTotal = target.reduce((sum, value) => sum + value, 0);
  if (targetTotal <= 0) {
    throw new RangeError("Target tile frequencies must have a positive total");
  }
  const countTotal = counts.reduce((sum, value) => sum + value, 0);
  return counts.reduce((error, count, index) => {
    const observed = countTotal === 0 ? 0 : count / countTotal;
    const desired = (target[index] ?? 0) / targetTotal;
    return error + Math.abs(observed - desired);
  }, 0);
}

function maxAxisRun(board: Board): number {
  let maximum = 0;
  for (const direction of [0, 1, 2] as const) {
    for (let index = 0; index < board.cells.length; index += 1) {
      if (neighborIndex(board.width, board.height, index, opposite(direction)) !== null) {
        continue;
      }
      let cursor: number | null = index;
      let previousType: number | null = null;
      let run = 0;
      while (cursor !== null) {
        const placement = board.cells[cursor];
        if (placement === null || placement === undefined || placement.tileType !== previousType) {
          previousType = placement?.tileType ?? null;
          run = placement === null || placement === undefined ? 0 : 1;
        } else {
          run += 1;
        }
        maximum = Math.max(maximum, run);
        cursor = neighborIndex(board.width, board.height, cursor, direction);
      }
    }
  }
  return maximum;
}

function neighborhoodSignature(board: Board, index: number): string {
  const center = board.cells[index];
  const centerState = center === null || center === undefined ? "_" : stateId(center.tileType, center.rotation);
  const neighbors = DIRECTIONS.map((direction: Direction) => {
    const adjacentIndex = neighborIndex(board.width, board.height, index, direction);
    if (adjacentIndex === null) {
      return "#";
    }
    const placement = board.cells[adjacentIndex];
    return placement === null || placement === undefined ? "_" : stateId(placement.tileType, placement.rotation);
  });
  return `${centerState}:${neighbors.join(",")}`;
}

export function calculateVarietyMetrics(
  board: Board,
  targetTileFrequencies?: readonly number[],
): VarietyMetrics {
  const tileTypeCounts = new Array<number>(8).fill(0);
  const rotationCounts = new Array<number>(6).fill(0);
  let equalTileNeighborPairs = 0;
  for (let index = 0; index < board.cells.length; index += 1) {
    const placement = board.cells[index];
    if (placement === null || placement === undefined) {
      continue;
    }
    tileTypeCounts[placement.tileType] = (tileTypeCounts[placement.tileType] ?? 0) + 1;
    rotationCounts[placement.rotation] = (rotationCounts[placement.rotation] ?? 0) + 1;
    for (const direction of [0, 1, 2] as const) {
      const adjacentIndex = neighborIndex(board.width, board.height, index, direction);
      const adjacent = adjacentIndex === null ? null : board.cells[adjacentIndex];
      if (adjacent !== null && adjacent !== undefined && adjacent.tileType === placement.tileType) {
        equalTileNeighborPairs += 1;
      }
    }
  }

  const signatureCounts = new Map<string, number>();
  for (let index = 0; index < board.cells.length; index += 1) {
    const signature = neighborhoodSignature(board, index);
    signatureCounts.set(signature, (signatureCounts.get(signature) ?? 0) + 1);
  }
  const repeatedNeighborhoods = [...signatureCounts.values()]
    .reduce((repeats, count) => repeats + Math.max(0, count - 1), 0);

  return {
    tileTypeCounts,
    rotationCounts,
    tileTypeEntropy: entropy(tileTypeCounts),
    rotationEntropy: entropy(rotationCounts),
    equalTileNeighborPairs,
    maximumAxisRun: maxAxisRun(board),
    repeatedNeighborhoods,
    targetFrequencyError: targetError(tileTypeCounts, targetTileFrequencies),
  };
}
