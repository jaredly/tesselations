import { resolveRhombusAngleDegrees } from "./shape.js";
import type { SquareDirection } from "./square-grid.js";

const DELTAS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

export function rhombusRowCorrection(row: number, angleDegrees?: number): number {
  const angle = resolveRhombusAngleDegrees(angleDegrees) * Math.PI / 180;
  const correction = Math.round(row * Math.cos(angle));
  return Object.is(correction, -0) ? 0 : correction;
}

export function rhombusCoordinates(
  width: number,
  index: number,
  angleDegrees?: number,
): readonly [number, number] {
  const column = index % width;
  const row = Math.floor(index / width);
  return [column - rhombusRowCorrection(row, angleDegrees), row];
}

export function rhombusCellIndex(
  width: number,
  height: number,
  q: number,
  r: number,
  angleDegrees?: number,
): number | null {
  const column = q + rhombusRowCorrection(r, angleDegrees);
  if (column < 0 || column >= width || r < 0 || r >= height) {
    return null;
  }
  return r * width + column;
}

export function rhombusNeighborIndex(
  width: number,
  height: number,
  index: number,
  direction: SquareDirection,
  angleDegrees?: number,
): number | null {
  const [q, r] = rhombusCoordinates(width, index, angleDegrees);
  const delta = DELTAS[direction];
  if (delta === undefined) {
    return null;
  }
  return rhombusCellIndex(
    width,
    height,
    q + delta[0],
    r + delta[1],
    angleDegrees,
  );
}
