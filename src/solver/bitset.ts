import { STATE_COUNT } from "../model/tile.js";

export function allStatesMask(stateCount: number): bigint {
  if (!Number.isInteger(stateCount) || stateCount < 0) {
    throw new RangeError("State count must be a non-negative integer");
  }
  return (1n << BigInt(stateCount)) - 1n;
}

export const ALL_STATES_MASK = allStatesMask(STATE_COUNT);

export function stateMask(stateId: number): bigint {
  return 1n << BigInt(stateId);
}

export function popcount(mask: bigint, allowedMask: bigint = ALL_STATES_MASK): number {
  let value = mask & allowedMask;
  let count = 0;
  while (value !== 0n) {
    value &= value - 1n;
    count += 1;
  }
  return count;
}

export function popcount48(mask: bigint): number {
  return popcount(mask);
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

export function statesInMask(mask: bigint, allowedMask: bigint = ALL_STATES_MASK): number[] {
  const states: number[] = [];
  let value = mask & allowedMask;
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
