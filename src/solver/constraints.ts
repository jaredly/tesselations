import {
  boardRhombusAngleDegrees,
  boardShape,
  type Board,
  type Placement,
} from "../model/board.js";
import { boardTopology, type BoardTopology } from "../model/board-topology.js";
import type { TileShape } from "../model/shape.js";
import { tileSystem } from "../model/tile.js";
import type { TileSystem } from "../model/tile-system.js";
import { allStatesMask, stateMask } from "./bitset.js";

export interface GenerateOptions {
  readonly shape?: TileShape;
  readonly rhombusAngleDegrees?: number;
  readonly width: number;
  readonly height: number;
  readonly seed?: string | number;
  readonly fixed?: ReadonlyMap<number, Placement>;
  readonly partialBoard?: Board;
  readonly allowedTileTypes?: readonly number[];
  readonly allowedRotations?: readonly number[];
  readonly tileWeights?: Partial<Record<number, number>>;
  readonly tileCountBounds?: Partial<Record<number, TileCountBound>>;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
  readonly maxCellCount?: number;
  readonly maxRestarts?: number;
  readonly decisionLimitPerRestart?: number;
}

export interface TileCountBound {
  readonly min?: number;
  readonly max?: number;
}

export interface NormalizedTileCountBound {
  readonly min: number;
  readonly max: number;
}

export interface NormalizedOptions {
  readonly shape: TileShape;
  readonly rhombusAngleDegrees?: number;
  readonly system: TileSystem;
  readonly topology: BoardTopology;
  readonly allStatesMask: bigint;
  readonly width: number;
  readonly height: number;
  readonly cellCount: number;
  readonly maxCellCount: number;
  readonly seed: string;
  readonly initialDomains: readonly bigint[];
  readonly tileWeights: readonly number[];
  readonly tileCountBounds: readonly NormalizedTileCountBound[];
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
  readonly maxRestarts: number;
  readonly decisionLimitPerRestart: number;
}

export const DEFAULT_MAX_CELL_COUNT = 2_000;

function validateDimensions(width: number, height: number, maxCellCount: number): number {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new RangeError("Width and height must be positive integers");
  }
  if (!Number.isInteger(maxCellCount) || maxCellCount <= 0) {
    throw new RangeError("maxCellCount must be a positive integer");
  }
  if (width > Math.floor(maxCellCount / height)) {
    throw new RangeError(
      `Board dimensions exceed the ${maxCellCount.toLocaleString("en-US")}-cell limit (${width} x ${height})`,
    );
  }
  return width * height;
}

function filteredMask(options: GenerateOptions, system: TileSystem): bigint {
  const allowedTypes = options.allowedTileTypes === undefined
    ? null
    : new Set(options.allowedTileTypes);
  const allowedRotations = options.allowedRotations === undefined
    ? null
    : new Set(options.allowedRotations);

  if (allowedTypes !== null && [...allowedTypes].some((value) => !system.isTileType(value))) {
    throw new RangeError("allowedTileTypes contains an invalid tile type");
  }
  if (allowedRotations !== null && [...allowedRotations].some((value) => !system.isRotation(value))) {
    throw new RangeError("allowedRotations contains an invalid rotation");
  }

  let mask = 0n;
  for (const state of system.orientedTiles) {
    const typeAllowed = allowedTypes === null || allowedTypes.has(state.tileType);
    const rotationAllowed = allowedRotations === null || allowedRotations.has(state.rotation);
    const weight = options.tileWeights?.[state.tileType] ?? 1;
    if (typeAllowed && rotationAllowed && weight > 0) {
      mask |= stateMask(state.stateId);
    }
  }
  return mask;
}

function applyPlacement(
  domains: bigint[],
  index: number,
  placement: Placement,
  system: TileSystem,
): void {
  if (!Number.isInteger(index) || index < 0 || index >= domains.length) {
    throw new RangeError(`Fixed cell index ${index} is outside the board`);
  }
  if (!system.isPlacement(placement)) {
    throw new RangeError(`Fixed cell ${index} has an invalid placement`);
  }
  const mask = stateMask(system.stateId(placement.tileType, placement.rotation));
  domains[index] = (domains[index] ?? 0n) & mask;
}

export function normalizeOptions(options: GenerateOptions): NormalizedOptions {
  const maxCellCount = options.maxCellCount ?? DEFAULT_MAX_CELL_COUNT;
  const cellCount = validateDimensions(options.width, options.height, maxCellCount);
  const system = tileSystem(options.shape);
  const rhombusAngleDegrees = boardRhombusAngleDegrees({
    shape: system.shape,
    ...(options.rhombusAngleDegrees === undefined
      ? {}
      : { rhombusAngleDegrees: options.rhombusAngleDegrees }),
  });
  const topology = boardTopology(system.shape, rhombusAngleDegrees);
  if (options.timeoutMs !== undefined && (!Number.isFinite(options.timeoutMs) || options.timeoutMs < 0)) {
    throw new RangeError("timeoutMs must be a non-negative finite number");
  }
  const maxRestarts = options.maxRestarts ?? 8;
  const decisionLimitPerRestart = options.decisionLimitPerRestart ?? 2_000;
  if (!Number.isInteger(maxRestarts) || maxRestarts < 0) {
    throw new RangeError("maxRestarts must be a non-negative integer");
  }
  if (!Number.isInteger(decisionLimitPerRestart) || decisionLimitPerRestart <= 0) {
    throw new RangeError("decisionLimitPerRestart must be a positive integer");
  }
  const weights = Array.from(
    { length: system.tileTypes.length },
    (_, tileType) => options.tileWeights?.[tileType] ?? 1,
  );
  if (weights.some((weight) => !Number.isFinite(weight) || weight < 0)) {
    throw new RangeError("Tile weights must be finite and non-negative");
  }

  const countBounds = Array.from(
    { length: system.tileTypes.length },
    (_, tileType): NormalizedTileCountBound => {
      const bound = options.tileCountBounds?.[tileType];
      const min = bound?.min ?? 0;
      const max = bound?.max ?? cellCount;
      if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max < min || max > cellCount) {
        throw new RangeError(`Invalid tile count bound for type ${tileType}`);
      }
      return { min, max };
    },
  );
  const systemMask = allStatesMask(system.stateCount);
  const allowed = filteredMask(options, system) & systemMask;
  const domains = new Array<bigint>(cellCount).fill(allowed);

  if (options.partialBoard !== undefined) {
    if (boardShape(options.partialBoard) !== system.shape) {
      throw new RangeError("Partial board shape must match generation shape");
    }
    if (boardRhombusAngleDegrees(options.partialBoard) !== rhombusAngleDegrees) {
      throw new RangeError("Partial board rhombus angle must match generation angle");
    }
    if (options.partialBoard.width !== options.width || options.partialBoard.height !== options.height) {
      throw new RangeError("Partial board dimensions must match generation dimensions");
    }
    if (options.partialBoard.cells.length !== cellCount) {
      throw new RangeError("Partial board cell count does not match its dimensions");
    }
    options.partialBoard.cells.forEach((placement, index) => {
      if (placement !== null) {
        applyPlacement(domains, index, placement, system);
      }
    });
  }
  options.fixed?.forEach((placement, index) => applyPlacement(domains, index, placement, system));

  const generatedSeed = options.seed ?? `${Date.now()}-${Math.random()}`;
  return {
    shape: system.shape,
    ...(rhombusAngleDegrees === undefined ? {} : { rhombusAngleDegrees }),
    system,
    topology,
    allStatesMask: systemMask,
    width: options.width,
    height: options.height,
    cellCount,
    maxCellCount,
    seed: String(generatedSeed),
    initialDomains: domains,
    tileWeights: weights,
    tileCountBounds: countBounds,
    maxRestarts,
    decisionLimitPerRestart,
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    ...(options.signal === undefined ? {} : { signal: options.signal }),
  };
}
