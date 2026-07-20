import { STATE_COUNT } from "../model/tile.js";

export const ALL_STATES_MASK = (1n << BigInt(STATE_COUNT)) - 1n;

export function stateMask(stateId: number): bigint {
  return 1n << BigInt(stateId);
}

export function popcount48(mask: bigint): number {
  let value = mask & ALL_STATES_MASK;
  let count = 0;
  while (value !== 0n) {
    value &= value - 1n;
    count += 1;
  }
  return count;
}

export function singletonState(mask: bigint): number | null {
  if (mask === 0n || (mask & (mask - 1n)) !== 0n) {
    return null;
  }
  let value = mask;
  let state = 0;
  while ((value & 1n) === 0n) {
    value >>= 1n;
    state += 1;
  }
  return state;
}

export function statesInMask(mask: bigint): number[] {
  const states: number[] = [];
  let value = mask & ALL_STATES_MASK;
  let state = 0;
  while (value !== 0n) {
    if ((value & 1n) !== 0n) {
      states.push(state);
    }
    value >>= 1n;
    state += 1;
  }
  return states;
}
