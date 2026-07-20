import { edgesMatch } from "../model/edge.js";
import type { Direction } from "../model/hex-grid.js";
import { HEX_SYSTEM } from "../model/tile.js";
import type { TileSystem } from "../model/tile-system.js";
import { stateMask } from "./bitset.js";

const compatibilityCache = new Map<TileSystem, readonly (readonly bigint[])[]>();
const typeMaskCache = new Map<TileSystem, readonly bigint[]>();

export function compatibilityForSystem(system: TileSystem): readonly (readonly bigint[])[] {
  const cached = compatibilityCache.get(system);
  if (cached !== undefined) {
    return cached;
  }
  const compatible = Object.freeze(system.directions.map((direction) => Object.freeze(
    Array.from({ length: system.stateCount }, (_, state) => {
      const source = system.orientedTiles[state];
      if (source === undefined) {
        return 0n;
      }
      const sourceEdge = source.edges[direction];
      if (sourceEdge === undefined) {
        return 0n;
      }
      let mask = 0n;
      const reverse = system.opposite(direction);
      for (const neighbor of system.orientedTiles) {
        const neighborEdge = neighbor.edges[reverse];
        if (neighborEdge !== undefined && edgesMatch(sourceEdge, neighborEdge)) {
          mask |= stateMask(neighbor.stateId);
        }
      }
      return mask;
    }),
  )));
  compatibilityCache.set(system, compatible);
  return compatible;
}

export function typeMasksForSystem(system: TileSystem): readonly bigint[] {
  const cached = typeMaskCache.get(system);
  if (cached !== undefined) {
    return cached;
  }
  const masks = Object.freeze(system.tileTypes.map((tileType) => system.orientedTiles
    .filter((state) => state.tileType === tileType)
    .reduce((mask, state) => mask | stateMask(state.stateId), 0n)));
  typeMaskCache.set(system, masks);
  return masks;
}

export const COMPATIBLE = compatibilityForSystem(HEX_SYSTEM);

export function compatibilityMask(direction: Direction, state: number): bigint {
  return COMPATIBLE[direction]?.[state] ?? 0n;
}
