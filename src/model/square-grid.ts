export type SquareDirection = 0 | 1 | 2 | 3;

export const SQUARE_DIRECTIONS = [0, 1, 2, 3] as const;
export const SQUARE_FORWARD_DIRECTIONS = [1, 2] as const;

const SQUARE_DELTAS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

export function squareOpposite(direction: SquareDirection): SquareDirection {
  return ((direction + 2) % 4) as SquareDirection;
}

export function squareNeighborIndex(
  width: number,
  height: number,
  index: number,
  direction: SquareDirection,
): number | null {
  const q = index % width;
  const r = Math.floor(index / width);
  const delta = SQUARE_DELTAS[direction];
  if (delta === undefined) {
    return null;
  }
  const nextQ = q + delta[0];
  const nextR = r + delta[1];
  if (nextQ < 0 || nextQ >= width || nextR < 0 || nextR >= height) {
    return null;
  }
  return nextR * width + nextQ;
}
