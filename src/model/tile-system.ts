import type { EdgeLabel } from "./edge.js";
import type { TileShape } from "./shape.js";

export interface SystemPlacement {
  readonly tileType: number;
  readonly rotation: number;
}

export interface SystemOrientedTile extends SystemPlacement {
  readonly stateId: number;
  readonly edges: readonly EdgeLabel[];
}

export interface TileSystem {
  readonly shape: TileShape;
  readonly directions: readonly number[];
  readonly forwardDirections: readonly number[];
  readonly tileTypes: readonly number[];
  readonly rotations: readonly number[];
  readonly rotationCount: number;
  readonly stateCount: number;
  readonly orientedTiles: readonly SystemOrientedTile[];
  rotationEdgeOffset(rotation: number): number;
  opposite(direction: number): number;
  neighborIndex(width: number, height: number, index: number, direction: number): number | null;
  stateId(tileType: number, rotation: number): number;
  isTileType(value: unknown): value is number;
  isRotation(value: unknown): value is number;
  isPlacement(value: unknown): value is SystemPlacement;
  orientedTile(tileType: number, rotation: number): SystemOrientedTile;
}
