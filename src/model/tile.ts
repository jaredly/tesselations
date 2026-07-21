import type { BoundarySign, EdgeLabel } from "./edge.js";
import { DIRECTIONS, FORWARD_DIRECTIONS, neighborIndex, opposite, type Direction } from "./hex-grid.js";
import { resolveShape, type TileShape } from "./shape.js";
import {
  SQUARE_DIRECTIONS,
  SQUARE_FORWARD_DIRECTIONS,
  squareNeighborIndex,
  squareOpposite,
} from "./square-grid.js";
import type { SystemOrientedTile, TileSystem } from "./tile-system.js";

export type TileType = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type Rotation = 0 | 1 | 2 | 3 | 4 | 5;

export interface OrientedTile {
  readonly stateId: number;
  readonly tileType: TileType;
  readonly rotation: Rotation;
  readonly edges: readonly [
    EdgeLabel,
    EdgeLabel,
    EdgeLabel,
    EdgeLabel,
    EdgeLabel,
    EdgeLabel,
  ];
}

export const TILE_TYPES = [0, 1, 2, 3, 4, 5, 6, 7] as const;
export const ROTATIONS = [0, 1, 2, 3, 4, 5] as const;
export const STATE_COUNT = 48;

function bitSign(tileType: TileType, bit: number): BoundarySign {
  return (tileType & (1 << bit)) === 0 ? -1 : 1;
}

function baseEdges(tileType: TileType): OrientedTile["edges"] {
  const s0 = bitSign(tileType, 0);
  const s1 = bitSign(tileType, 1);
  const s2 = bitSign(tileType, 2);
  return [
    { color: "red", sign: s0 },
    { color: "red", sign: s1 },
    { color: "red", sign: s2 },
    { color: "blue", sign: -s2 as BoundarySign },
    { color: "blue", sign: -s1 as BoundarySign },
    { color: "blue", sign: -s0 as BoundarySign },
  ];
}

function rotateEdges(edges: OrientedTile["edges"], rotation: Rotation): OrientedTile["edges"] {
  return [0, 1, 2, 3, 4, 5].map((worldEdge) => {
    const sourceEdge = (worldEdge - rotation + 6) % 6;
    return edges[sourceEdge] as EdgeLabel;
  }) as unknown as OrientedTile["edges"];
}

export function stateId(tileType: number, rotation: number): number {
  return tileType * 6 + rotation;
}

export function isTileType(value: unknown): value is TileType {
  return Number.isInteger(value) && typeof value === "number" && value >= 0 && value <= 7;
}

export function isRotation(value: unknown): value is Rotation {
  return Number.isInteger(value) && typeof value === "number" && value >= 0 && value <= 5;
}

export const ORIENTED_TILES: readonly OrientedTile[] = Object.freeze(
  TILE_TYPES.flatMap((tileType) => {
    const edges = baseEdges(tileType);
    return ROTATIONS.map((rotation) => Object.freeze({
      stateId: stateId(tileType, rotation),
      tileType,
      rotation,
      edges: Object.freeze(rotateEdges(edges, rotation)),
    }));
  }),
);

export function orientedTile(tileType: number, rotation: number): OrientedTile {
  if (!isTileType(tileType) || !isRotation(rotation)) {
    throw new RangeError(`Invalid oriented tile: ${tileType}/${rotation}`);
  }
  const tile = ORIENTED_TILES[stateId(tileType, rotation)];
  if (tile === undefined) {
    throw new RangeError(`Invalid oriented tile: ${tileType}/${rotation}`);
  }
  return tile;
}

export function edgeAt(tile: OrientedTile, direction: Direction): EdgeLabel {
  const edge = tile.edges[direction];
  if (edge === undefined) {
    throw new RangeError(`Invalid edge direction: ${direction}`);
  }
  return edge;
}

function systemPlacementGuard(
  value: unknown,
  isSystemTileType: (candidate: unknown) => boolean,
  isSystemRotation: (candidate: unknown) => boolean,
): value is { readonly tileType: number; readonly rotation: number } {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return isSystemTileType(candidate["tileType"]) && isSystemRotation(candidate["rotation"]);
}

function createTileSystem(
  shape: TileShape,
  directions: readonly number[],
  forwardDirections: readonly number[],
  tileTypes: readonly number[],
  rotations: readonly number[],
  baseEdgeFactory: (tileType: number) => readonly EdgeLabel[],
  oppositeDirection: (direction: number) => number,
  neighbor: (width: number, height: number, index: number, direction: number) => number | null,
  rotationEdgeOffset: (rotation: number) => number = (rotation) => rotation,
): TileSystem {
  const rotationCount = rotations.length;
  const isSystemTileType = (value: unknown): value is number => (
    Number.isInteger(value) && typeof value === "number" && tileTypes.includes(value)
  );
  const isSystemRotation = (value: unknown): value is number => (
    Number.isInteger(value) && typeof value === "number" && rotations.includes(value)
  );
  const calculateStateId = (tileType: number, rotation: number): number => (
    tileType * rotationCount + rotation
  );
  const orientedTiles = Object.freeze(tileTypes.flatMap((tileType) => {
    const edges = baseEdgeFactory(tileType);
    return rotations.map((rotation): SystemOrientedTile => Object.freeze({
      stateId: calculateStateId(tileType, rotation),
      tileType,
      rotation,
      edges: Object.freeze(directions.map((worldEdge) => {
        const edgeOffset = rotationEdgeOffset(rotation);
        const sourceEdge = (worldEdge - edgeOffset + directions.length) % directions.length;
        const edge = edges[sourceEdge];
        if (edge === undefined) {
          throw new RangeError(`Missing ${shape} edge ${sourceEdge}`);
        }
        return edge;
      })),
    }));
  }));

  const system: TileSystem = {
    shape,
    directions,
    forwardDirections,
    tileTypes,
    rotations,
    rotationCount,
    stateCount: orientedTiles.length,
    orientedTiles,
    rotationEdgeOffset(rotation) {
      if (!isSystemRotation(rotation)) {
        throw new RangeError(`Invalid ${shape} rotation: ${rotation}`);
      }
      return rotationEdgeOffset(rotation);
    },
    opposite(direction) {
      if (!directions.includes(direction)) {
        throw new RangeError(`Invalid ${shape} direction: ${direction}`);
      }
      return oppositeDirection(direction);
    },
    neighborIndex(width, height, index, direction) {
      if (!directions.includes(direction)) {
        return null;
      }
      return neighbor(width, height, index, direction);
    },
    stateId(tileType, rotation) {
      if (!isSystemTileType(tileType) || !isSystemRotation(rotation)) {
        throw new RangeError(`Invalid ${shape} oriented tile: ${tileType}/${rotation}`);
      }
      return calculateStateId(tileType, rotation);
    },
    isTileType: isSystemTileType,
    isRotation: isSystemRotation,
    isPlacement(value): value is { readonly tileType: number; readonly rotation: number } {
      return systemPlacementGuard(value, isSystemTileType, isSystemRotation);
    },
    orientedTile(tileType, rotation) {
      const tile = orientedTiles[system.stateId(tileType, rotation)];
      if (tile === undefined) {
        throw new RangeError(`Invalid ${shape} oriented tile: ${tileType}/${rotation}`);
      }
      return tile;
    },
  };
  return Object.freeze(system);
}

function hexBaseEdges(tileType: number): readonly EdgeLabel[] {
  return baseEdges(tileType as TileType);
}

function squareBaseEdges(tileType: number): readonly EdgeLabel[] {
  const s0 = bitSign(tileType as TileType, 0);
  const s1 = bitSign(tileType as TileType, 1);
  return [
    { color: "red", sign: s0 },
    { color: "red", sign: s1 },
    { color: "blue", sign: -s1 as BoundarySign },
    { color: "blue", sign: -s0 as BoundarySign },
  ];
}

function rhombusBaseEdges(tileType: number): readonly EdgeLabel[] {
  const sign = tileType === 0 ? 1 : -1;
  return [
    { color: "red", sign: sign as BoundarySign },
    { color: "red", sign: -sign as BoundarySign },
    { color: "blue", sign: sign as BoundarySign },
    { color: "blue", sign: -sign as BoundarySign },
  ];
}

export const HEX_SYSTEM = createTileSystem(
  "hex",
  DIRECTIONS,
  FORWARD_DIRECTIONS,
  TILE_TYPES,
  ROTATIONS,
  hexBaseEdges,
  (direction) => opposite(direction as Direction),
  (width, height, index, direction) => neighborIndex(width, height, index, direction as Direction),
);

export const SQUARE_TILE_TYPES = [0, 1, 2, 3] as const;
export const SQUARE_ROTATIONS = [0, 1, 2, 3] as const;

export const SQUARE_SYSTEM = createTileSystem(
  "square",
  SQUARE_DIRECTIONS,
  SQUARE_FORWARD_DIRECTIONS,
  SQUARE_TILE_TYPES,
  SQUARE_ROTATIONS,
  squareBaseEdges,
  (direction) => squareOpposite(direction as 0 | 1 | 2 | 3),
  (width, height, index, direction) => squareNeighborIndex(
    width,
    height,
    index,
    direction as 0 | 1 | 2 | 3,
  ),
);

export const RHOMBUS_TILE_TYPES = [0, 1] as const;
export const RHOMBUS_ROTATIONS = [0, 1] as const;

export const RHOMBUS_SYSTEM = createTileSystem(
  "rhombus",
  SQUARE_DIRECTIONS,
  SQUARE_FORWARD_DIRECTIONS,
  RHOMBUS_TILE_TYPES,
  RHOMBUS_ROTATIONS,
  rhombusBaseEdges,
  (direction) => squareOpposite(direction as 0 | 1 | 2 | 3),
  (width, height, index, direction) => squareNeighborIndex(
    width,
    height,
    index,
    direction as 0 | 1 | 2 | 3,
  ),
  (rotation) => rotation * 2,
);

export function tileSystem(shape?: TileShape): TileSystem {
  const resolved = resolveShape(shape);
  if (resolved === "square") {
    return SQUARE_SYSTEM;
  }
  return resolved === "rhombus" ? RHOMBUS_SYSTEM : HEX_SYSTEM;
}
