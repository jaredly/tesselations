import { isRotation, isTileType } from "./tile.js";
import { resolveRhombusAngleDegrees, resolveShape, type TileShape } from "./shape.js";
import { tileSystem } from "./tile.js";

export interface Placement {
  readonly tileType: number;
  readonly rotation: number;
}

export interface Board {
  readonly shape?: TileShape;
  readonly rhombusAngleDegrees?: number;
  readonly width: number;
  readonly height: number;
  readonly cells: readonly (Placement | null)[];
}

export interface BoardDocument {
  readonly schemaVersion: 1;
  readonly shape: TileShape;
  readonly rhombusAngleDegrees?: number;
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

export function boardShape(board: Pick<Board, "shape">): TileShape {
  return resolveShape(board.shape);
}

export function boardRhombusAngleDegrees(
  board: Pick<Board, "shape" | "rhombusAngleDegrees">,
): number | undefined {
  const shape = boardShape(board);
  if (shape !== "rhombus") {
    if (board.rhombusAngleDegrees !== undefined) {
      throw new RangeError("rhombusAngleDegrees is only valid for rhombus boards");
    }
    return undefined;
  }
  return resolveRhombusAngleDegrees(board.rhombusAngleDegrees);
}

export function isPlacementForShape(value: unknown, shape?: TileShape): value is Placement {
  return tileSystem(shape).isPlacement(value);
}

export function boardDocument(board: Board): BoardDocument {
  const shape = boardShape(board);
  const rhombusAngleDegrees = boardRhombusAngleDegrees(board);
  return {
    schemaVersion: 1,
    shape,
    ...(rhombusAngleDegrees === undefined ? {} : { rhombusAngleDegrees }),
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
  const shape = resolveShape(candidate["shape"]);
  const rhombusAngleDegrees = boardRhombusAngleDegrees({
    shape,
    ...(candidate["rhombusAngleDegrees"] === undefined
      ? {}
      : { rhombusAngleDegrees: candidate["rhombusAngleDegrees"] as number }),
  });
  return {
    shape,
    ...(rhombusAngleDegrees === undefined ? {} : { rhombusAngleDegrees }),
    width: candidate["width"] as number,
    height: candidate["height"] as number,
    cells: candidate["cells"] as readonly (Placement | null)[],
  };
}
