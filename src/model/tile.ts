import type { BoundarySign, EdgeLabel } from "./edge.js";
import type { Direction } from "./hex-grid.js";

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

export function stateId(tileType: TileType, rotation: Rotation): number {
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

export function orientedTile(tileType: TileType, rotation: Rotation): OrientedTile {
  const tile = ORIENTED_TILES[stateId(tileType, rotation)];
  if (tile === undefined) {
    throw new RangeError(`Invalid oriented tile: ${tileType}/${rotation}`);
  }
  return tile;
}

export function edgeAt(tile: OrientedTile, direction: Direction): EdgeLabel {
  return tile.edges[direction];
}
