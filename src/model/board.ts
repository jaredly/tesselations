import { isRotation, isTileType, type Rotation, type TileType } from "./tile.js";

export interface Placement {
  readonly tileType: TileType;
  readonly rotation: Rotation;
}

export interface Board {
  readonly width: number;
  readonly height: number;
  readonly cells: readonly (Placement | null)[];
}

export interface BoardDocument {
  readonly schemaVersion: 1;
  readonly width: number;
  readonly height: number;
  readonly cells: readonly (Placement | null)[];
}

export function isPlacement(value: unknown): value is Placement {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return isTileType(candidate["tileType"]) && isRotation(candidate["rotation"]);
}

export function boardDocument(board: Board): BoardDocument {
  return {
    schemaVersion: 1,
    width: board.width,
    height: board.height,
    cells: board.cells,
  };
}

export function parseBoard(value: unknown): Board {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("Board JSON must be an object");
  }
  const candidate = value as Record<string, unknown>;
  if (candidate["schemaVersion"] !== undefined && candidate["schemaVersion"] !== 1) {
    throw new TypeError("Unsupported board schema version");
  }
  if (!Number.isInteger(candidate["width"]) || !Number.isInteger(candidate["height"])) {
    throw new TypeError("Board width and height must be integers");
  }
  if (!Array.isArray(candidate["cells"])) {
    throw new TypeError("Board cells must be an array");
  }
  return {
    width: candidate["width"] as number,
    height: candidate["height"] as number,
    cells: candidate["cells"] as readonly (Placement | null)[],
  };
}
