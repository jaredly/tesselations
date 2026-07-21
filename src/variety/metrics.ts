import { boardRhombusAngleDegrees, boardShape, type Board } from "../model/board.js";
import { boardTopology, type BoardTopology } from "../model/board-topology.js";
import { tileSystem } from "../model/tile.js";
import type { TileSystem } from "../model/tile-system.js";

export interface NormalizedVarietyMetrics {
  readonly tileTypeEntropy: number;
  readonly rotationEntropy: number;
  readonly equalTileNeighborPairs: number;
  readonly maximumAxisRun: number;
  readonly repeatedNeighborhoods: number;
  readonly targetFrequencyError: number;
}

export interface VarietyMetrics {
  readonly tileTypeCounts: readonly number[];
  readonly rotationCounts: readonly number[];
  readonly tileTypeEntropy: number;
  readonly rotationEntropy: number;
  readonly equalTileNeighborPairs: number;
  readonly maximumAxisRun: number;
  readonly repeatedNeighborhoods: number;
  readonly targetFrequencyError: number;
  readonly normalized: NormalizedVarietyMetrics;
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
  if (target.length !== counts.length || target.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new RangeError(`Target tile frequencies must contain ${counts.length} non-negative finite values`);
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

function axisRunMetrics(board: Board, system: TileSystem, topology: BoardTopology): {
  readonly maximumRun: number;
  readonly maximumLength: number;
} {
  let maximum = 0;
  let maximumLength = 0;
  for (const direction of system.forwardDirections) {
    for (let index = 0; index < board.cells.length; index += 1) {
      if (topology.neighborIndex(
        board.width,
        board.height,
        index,
        system.opposite(direction),
      ) !== null) {
        continue;
      }
      let cursor: number | null = index;
      let previousType: number | null = null;
      let run = 0;
      let length = 0;
      while (cursor !== null) {
        const placement = board.cells[cursor];
        const validPlacement = system.isPlacement(placement) ? placement : null;
        if (validPlacement === null || validPlacement.tileType !== previousType) {
          previousType = validPlacement?.tileType ?? null;
          run = validPlacement === null ? 0 : 1;
        } else {
          run += 1;
        }
        length += 1;
        maximum = Math.max(maximum, run);
        cursor = topology.neighborIndex(board.width, board.height, cursor, direction);
      }
      maximumLength = Math.max(maximumLength, length);
    }
  }
  return { maximumRun: maximum, maximumLength };
}

function neighborhoodSignature(
  board: Board,
  index: number,
  system: TileSystem,
  topology: BoardTopology,
): string {
  const center = board.cells[index];
  const centerState = system.isPlacement(center)
    ? system.stateId(center.tileType, center.rotation)
    : "_";
  const neighbors = system.directions.map((direction) => {
    const adjacentIndex = topology.neighborIndex(board.width, board.height, index, direction);
    if (adjacentIndex === null) {
      return "#";
    }
    const placement = board.cells[adjacentIndex];
    return system.isPlacement(placement)
      ? system.stateId(placement.tileType, placement.rotation)
      : "_";
  });
  return `${centerState}:${neighbors.join(",")}`;
}

export function calculateVarietyMetrics(
  board: Board,
  targetTileFrequencies?: readonly number[],
): VarietyMetrics {
  const shape = boardShape(board);
  const topology = boardTopology(shape, boardRhombusAngleDegrees(board));
  const system = tileSystem(shape);
  const tileTypeCounts = new Array<number>(system.tileTypes.length).fill(0);
  const rotationCounts = new Array<number>(system.rotations.length).fill(0);
  let equalTileNeighborPairs = 0;
  let evaluatedNeighborPairs = 0;
  for (let index = 0; index < board.cells.length; index += 1) {
    const placement = board.cells[index];
    if (!system.isPlacement(placement)) {
      continue;
    }
    tileTypeCounts[placement.tileType] = (tileTypeCounts[placement.tileType] ?? 0) + 1;
    rotationCounts[placement.rotation] = (rotationCounts[placement.rotation] ?? 0) + 1;
    for (const direction of system.forwardDirections) {
      const adjacentIndex = topology.neighborIndex(board.width, board.height, index, direction);
      const adjacent = adjacentIndex === null ? null : board.cells[adjacentIndex];
      if (!system.isPlacement(adjacent)) {
        continue;
      }
      evaluatedNeighborPairs += 1;
      if (adjacent.tileType === placement.tileType) {
        equalTileNeighborPairs += 1;
      }
    }
  }

  const signatureCounts = new Map<string, number>();
  for (let index = 0; index < board.cells.length; index += 1) {
    const signature = neighborhoodSignature(board, index, system, topology);
    signatureCounts.set(signature, (signatureCounts.get(signature) ?? 0) + 1);
  }
  const repeatedNeighborhoods = [...signatureCounts.values()]
    .reduce((repeats, count) => repeats + Math.max(0, count - 1), 0);

  const tileTypeEntropy = entropy(tileTypeCounts);
  const rotationEntropy = entropy(rotationCounts);
  const axisRuns = axisRunMetrics(board, system, topology);
  const targetFrequencyError = targetError(tileTypeCounts, targetTileFrequencies);
  const ratio = (value: number, denominator: number): number => (
    denominator === 0 ? 0 : value / denominator
  );

  return {
    tileTypeCounts,
    rotationCounts,
    tileTypeEntropy,
    rotationEntropy,
    equalTileNeighborPairs,
    maximumAxisRun: axisRuns.maximumRun,
    repeatedNeighborhoods,
    targetFrequencyError,
    normalized: {
      tileTypeEntropy: ratio(tileTypeEntropy, Math.log2(system.tileTypes.length)),
      rotationEntropy: ratio(rotationEntropy, Math.log2(system.rotations.length)),
      equalTileNeighborPairs: ratio(equalTileNeighborPairs, evaluatedNeighborPairs),
      maximumAxisRun: ratio(axisRuns.maximumRun, axisRuns.maximumLength),
      repeatedNeighborhoods: ratio(repeatedNeighborhoods, board.cells.length),
      targetFrequencyError: targetFrequencyError / 2,
    },
  };
}
