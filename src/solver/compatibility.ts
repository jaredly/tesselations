import { edgesMatch } from "../model/edge.js";
import { DIRECTIONS, opposite, type Direction } from "../model/hex-grid.js";
import { ORIENTED_TILES, STATE_COUNT } from "../model/tile.js";
import { stateMask } from "./bitset.js";

export const COMPATIBLE: readonly (readonly bigint[])[] = Object.freeze(
  DIRECTIONS.map((direction) => Object.freeze(
    Array.from({ length: STATE_COUNT }, (_, state) => {
      const source = ORIENTED_TILES[state];
      if (source === undefined) {
        return 0n;
      }
      let mask = 0n;
      for (const neighbor of ORIENTED_TILES) {
        if (edgesMatch(source.edges[direction], neighbor.edges[opposite(direction)])) {
          mask |= stateMask(neighbor.stateId);
        }
      }
      return mask;
    }),
  )),
);

export function compatibilityMask(direction: Direction, state: number): bigint {
  return COMPATIBLE[direction]?.[state] ?? 0n;
}
