export type Direction = 0 | 1 | 2 | 3 | 4 | 5;

export const DIRECTIONS = [0, 1, 2, 3, 4, 5] as const;
export const FORWARD_DIRECTIONS = [0, 1, 2] as const;

const DELTAS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
];

export function opposite(direction: Direction): Direction {
  return ((direction + 3) % 6) as Direction;
}

export function coordinates(width: number, index: number): readonly [number, number] {
  return [index % width, Math.floor(index / width)];
}

export function cellIndex(width: number, q: number, r: number): number {
  return r * width + q;
}

export function neighborIndex(
  width: number,
  height: number,
  index: number,
  direction: Direction,
): number | null {
  const [q, r] = coordinates(width, index);
  const delta = DELTAS[direction];
  if (delta === undefined) {
    return null;
  }
  const nextQ = q + delta[0];
  const nextR = r + delta[1];
  if (nextQ < 0 || nextQ >= width || nextR < 0 || nextR >= height) {
    return null;
  }
  return cellIndex(width, nextQ, nextR);
}
