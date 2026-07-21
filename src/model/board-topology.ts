import { cellIndex, coordinates, neighborIndex, type Direction } from "./hex-grid.js";
import { resolveRhombusAngleDegrees, type TileShape } from "./shape.js";
import {
  SQUARE_DIRECTIONS,
  squareNeighborIndex,
  type SquareDirection,
} from "./square-grid.js";

export interface BoardTopology {
  readonly shape: TileShape;
  coordinates(width: number, index: number): readonly [number, number];
  cellIndex(width: number, height: number, q: number, r: number): number | null;
  neighborIndex(width: number, height: number, index: number, direction: number): number | null;
}

function storedCoordinates(width: number, index: number): readonly [number, number] {
  return [index % width, Math.floor(index / width)];
}

function storedCellIndex(
  width: number,
  height: number,
  column: number,
  row: number,
): number | null {
  if (column < 0 || column >= width || row < 0 || row >= height) {
    return null;
  }
  return row * width + column;
}

const HEX_TOPOLOGY = Object.freeze<BoardTopology>({
  shape: "hex",
  coordinates,
  cellIndex(width, height, q, r) {
    const column = q;
    const row = r + Math.floor(q / 2);
    return storedCellIndex(width, height, column, row) === null ? null : cellIndex(width, q, r);
  },
  neighborIndex(width, height, index, direction) {
    return neighborIndex(width, height, index, direction as Direction);
  },
});

const SQUARE_TOPOLOGY = Object.freeze<BoardTopology>({
  shape: "square",
  coordinates: storedCoordinates,
  cellIndex: storedCellIndex,
  neighborIndex(width, height, index, direction) {
    return squareNeighborIndex(width, height, index, direction as SquareDirection);
  },
});

export function boardTopology(shape: TileShape, rhombusAngleDegrees?: number): BoardTopology {
  if (shape === "hex") {
    return HEX_TOPOLOGY;
  }
  if (shape === "square") {
    return SQUARE_TOPOLOGY;
  }
  const angle = resolveRhombusAngleDegrees(rhombusAngleDegrees);
  const cosine = Math.cos(angle * Math.PI / 180);
  const correction = (row: number): number => {
    const value = Math.round(row * cosine);
    return Object.is(value, -0) ? 0 : value;
  };
  const rhombusIndex = (
    width: number,
    height: number,
    q: number,
    r: number,
  ): number | null => storedCellIndex(width, height, q + correction(r), r);
  return Object.freeze<BoardTopology>({
    shape: "rhombus",
    coordinates(width, index) {
      const [column, row] = storedCoordinates(width, index);
      return [column - correction(row), row];
    },
    cellIndex(width, height, q, r) {
      return rhombusIndex(width, height, q, r);
    },
    neighborIndex(width, height, index, direction) {
      if (!SQUARE_DIRECTIONS.includes(direction as SquareDirection)) {
        return null;
      }
      const [q, r] = this.coordinates(width, index);
      if (direction === 0) {
        return rhombusIndex(width, height, q, r - 1);
      }
      if (direction === 1) {
        return rhombusIndex(width, height, q + 1, r);
      }
      if (direction === 2) {
        return rhombusIndex(width, height, q, r + 1);
      }
      return rhombusIndex(width, height, q - 1, r);
    },
  });
}
