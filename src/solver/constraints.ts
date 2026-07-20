import { isPlacement, type Board, type Placement } from "../model/board.js";
import { isRotation, isTileType, ORIENTED_TILES, type Rotation, type TileType } from "../model/tile.js";
import { ALL_STATES_MASK, stateMask } from "./bitset.js";

export interface GenerateOptions {
  readonly width: number;
  readonly height: number;
  readonly seed?: string | number;
  readonly fixed?: ReadonlyMap<number, Placement>;
  readonly partialBoard?: Board;
  readonly allowedTileTypes?: readonly TileType[];
  readonly allowedRotations?: readonly Rotation[];
  readonly tileWeights?: Partial<Record<TileType, number>>;
  readonly tileCountBounds?: Partial<Record<TileType, TileCountBound>>;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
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
  readonly width: number;
  readonly height: number;
  readonly cellCount: number;
  readonly seed: string;
  readonly initialDomains: readonly bigint[];
  readonly tileWeights: readonly number[];
  readonly tileCountBounds: readonly NormalizedTileCountBound[];
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
  readonly maxRestarts: number;
  readonly decisionLimitPerRestart: number;
}

function validateDimensions(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new RangeError("Width and height must be positive integers");
  }
  if (width > 20 || height > 20) {
    throw new RangeError("Width and height are currently capped at 20");
  }
}

function filteredMask(options: GenerateOptions): bigint {
  const allowedTypes = options.allowedTileTypes === undefined
    ? null
    : new Set(options.allowedTileTypes);
  const allowedRotations = options.allowedRotations === undefined
    ? null
    : new Set(options.allowedRotations);

  if (allowedTypes !== null && [...allowedTypes].some((value) => !isTileType(value))) {
    throw new RangeError("allowedTileTypes contains an invalid tile type");
  }
  if (allowedRotations !== null && [...allowedRotations].some((value) => !isRotation(value))) {
    throw new RangeError("allowedRotations contains an invalid rotation");
  }

  let mask = 0n;
  for (const state of ORIENTED_TILES) {
    const typeAllowed = allowedTypes === null || allowedTypes.has(state.tileType);
    const rotationAllowed = allowedRotations === null || allowedRotations.has(state.rotation);
    const weight = options.tileWeights?.[state.tileType] ?? 1;
    if (typeAllowed && rotationAllowed && weight > 0) {
      mask |= stateMask(state.stateId);
    }
  }
  return mask;
}

function applyPlacement(domains: bigint[], index: number, placement: Placement): void {
  if (!Number.isInteger(index) || index < 0 || index >= domains.length) {
    throw new RangeError(`Fixed cell index ${index} is outside the board`);
  }
  if (!isPlacement(placement)) {
    throw new RangeError(`Fixed cell ${index} has an invalid placement`);
  }
  const mask = stateMask(placement.tileType * 6 + placement.rotation);
  domains[index] = (domains[index] ?? 0n) & mask;
}

export function normalizeOptions(options: GenerateOptions): NormalizedOptions {
  validateDimensions(options.width, options.height);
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
  const weights = Array.from({ length: 8 }, (_, tileType) => options.tileWeights?.[tileType as TileType] ?? 1);
  if (weights.some((weight) => !Number.isFinite(weight) || weight < 0)) {
    throw new RangeError("Tile weights must be finite and non-negative");
  }

  const cellCount = options.width * options.height;
  const countBounds = Array.from({ length: 8 }, (_, tileType): NormalizedTileCountBound => {
    const bound = options.tileCountBounds?.[tileType as TileType];
    const min = bound?.min ?? 0;
    const max = bound?.max ?? cellCount;
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max < min || max > cellCount) {
      throw new RangeError(`Invalid tile count bound for type ${tileType}`);
    }
    return { min, max };
  });
  const allowed = filteredMask(options) & ALL_STATES_MASK;
  const domains = new Array<bigint>(cellCount).fill(allowed);

  if (options.partialBoard !== undefined) {
    if (options.partialBoard.width !== options.width || options.partialBoard.height !== options.height) {
      throw new RangeError("Partial board dimensions must match generation dimensions");
    }
    if (options.partialBoard.cells.length !== cellCount) {
      throw new RangeError("Partial board cell count does not match its dimensions");
    }
    options.partialBoard.cells.forEach((placement, index) => {
      if (placement !== null) {
        applyPlacement(domains, index, placement);
      }
    });
  }
  options.fixed?.forEach((placement, index) => applyPlacement(domains, index, placement));

  const generatedSeed = options.seed ?? `${Date.now()}-${Math.random()}`;
  return {
    width: options.width,
    height: options.height,
    cellCount,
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
