import type { Board } from "../model/board.js";
import { validateBoard } from "../validate/validate-board.js";
import { popcount, singletonState, stateMask, statesInMask } from "./bitset.js";
import { compatibilityForSystem, typeMasksForSystem } from "./compatibility.js";
import type { NormalizedOptions } from "./constraints.js";
import { SeededRandom } from "./random.js";

export type SolveStatus = "solved" | "unsatisfiable" | "timeout" | "cancelled" | "search-limit";
export type SearchCompletion = "complete" | "limit-reached" | "callback-stopped" | "timeout" | "cancelled" | "decision-limit";

export interface SolveStats {
  readonly decisions: number;
  readonly propagations: number;
  readonly backtracks: number;
  readonly solutions: number;
  readonly maxDepth: number;
  readonly elapsedMs: number;
  readonly attempts: number;
}

export interface SearchResult {
  readonly completion: SearchCompletion;
  readonly stats: SolveStats;
}

interface MutableStats {
  decisions: number;
  propagations: number;
  backtracks: number;
  solutions: number;
  maxDepth: number;
}

interface TrailEntry {
  readonly index: number;
  readonly previous: bigint;
}

export interface SearchOptions {
  readonly maxSolutions?: number;
  readonly decisionLimit?: number;
  readonly onSolution: (board: Board) => boolean;
}

function supportedNeighborStates(
  direction: number,
  sourceDomain: bigint,
  compatible: readonly (readonly bigint[])[],
  allStatesMask: bigint,
): bigint {
  let support = 0n;
  for (const state of statesInMask(sourceDomain, allStatesMask)) {
    support |= compatible[direction]?.[state] ?? 0n;
  }
  return support;
}

function boardFromDomains(options: NormalizedOptions, domains: readonly bigint[]): Board {
  const cells = domains.map((domain) => {
    const state = singletonState(domain);
    if (state === null) {
      return null;
    }
    const tile = options.system.orientedTiles[state];
    return tile === undefined ? null : { tileType: tile.tileType, rotation: tile.rotation };
  });
  return {
    shape: options.shape,
    ...(options.rhombusAngleDegrees === undefined
      ? {}
      : { rhombusAngleDegrees: options.rhombusAngleDegrees }),
    width: options.width,
    height: options.height,
    cells,
  };
}

export function search(options: NormalizedOptions, searchOptions: SearchOptions): SearchResult {
  const startedAt = performance.now();
  const deadline = options.timeoutMs === undefined ? Number.POSITIVE_INFINITY : startedAt + options.timeoutMs;
  const maxSolutions = searchOptions.maxSolutions ?? Number.POSITIVE_INFINITY;
  const random = new SeededRandom(options.seed);
  const compatible = compatibilityForSystem(options.system);
  const typeMasks = typeMasksForSystem(options.system);
  const domains = [...options.initialDomains];
  const trail: TrailEntry[] = [];
  const stats: MutableStats = {
    decisions: 0,
    propagations: 0,
    backtracks: 0,
    solutions: 0,
    maxDepth: 0,
  };
  let completion: SearchCompletion | null = null;

  function checkStop(): boolean {
    if (options.signal?.aborted === true) {
      completion = "cancelled";
      return true;
    }
    if (performance.now() >= deadline) {
      completion = "timeout";
      return true;
    }
    if (stats.solutions >= maxSolutions) {
      completion = "limit-reached";
      return true;
    }
    return false;
  }

  function setDomain(index: number, domain: bigint): void {
    const previous = domains[index];
    if (previous !== undefined && previous !== domain) {
      trail.push({ index, previous });
      domains[index] = domain;
    }
  }

  function restore(mark: number): void {
    while (trail.length > mark) {
      const entry = trail.pop();
      if (entry !== undefined) {
        domains[entry.index] = entry.previous;
      }
    }
  }

  function propagate(seedCells: readonly number[]): boolean {
    const queue = [...seedCells];
    const queued = new Uint8Array(options.cellCount);
    for (const index of seedCells) {
      queued[index] = 1;
    }
    let cursor = 0;
    while (cursor < queue.length) {
      if (checkStop()) {
        return false;
      }
      const sourceIndex = queue[cursor];
      cursor += 1;
      if (sourceIndex === undefined) {
        continue;
      }
      queued[sourceIndex] = 0;
      const sourceDomain = domains[sourceIndex] ?? 0n;
      if (sourceDomain === 0n) {
        return false;
      }
      for (const direction of options.system.directions) {
        const adjacentIndex = options.topology.neighborIndex(
          options.width,
          options.height,
          sourceIndex,
          direction,
        );
        if (adjacentIndex === null) {
          continue;
        }
        stats.propagations += 1;
        const adjacentDomain = domains[adjacentIndex] ?? 0n;
        const revised = adjacentDomain & supportedNeighborStates(
          direction,
          sourceDomain,
          compatible,
          options.allStatesMask,
        );
        if (revised === 0n) {
          return false;
        }
        if (revised !== adjacentDomain) {
          setDomain(adjacentIndex, revised);
          if (queued[adjacentIndex] === 0) {
            queued[adjacentIndex] = 1;
            queue.push(adjacentIndex);
          }
        }
      }
    }
    return true;
  }

  function enforceCountBounds(): readonly number[] | null {
    const assigned = new Array<number>(options.system.tileTypes.length).fill(0);
    const possible: number[][] = Array.from({ length: options.system.tileTypes.length }, () => []);
    for (let index = 0; index < domains.length; index += 1) {
      const domain = domains[index] ?? 0n;
      const singleton = singletonState(domain);
      if (singleton !== null) {
        const tileType = options.system.orientedTiles[singleton]?.tileType;
        if (tileType !== undefined) {
          assigned[tileType] = (assigned[tileType] ?? 0) + 1;
        }
        continue;
      }
      for (const tileType of options.system.tileTypes) {
        if ((domain & (typeMasks[tileType] ?? 0n)) !== 0n) {
          possible[tileType]?.push(index);
        }
      }
    }

    const changed = new Set<number>();
    for (const tileType of options.system.tileTypes) {
      const bound = options.tileCountBounds[tileType];
      const assignedCount = assigned[tileType] ?? 0;
      const possibleCells = possible[tileType] ?? [];
      if (bound === undefined || assignedCount > bound.max || assignedCount + possibleCells.length < bound.min) {
        return null;
      }
      if (assignedCount === bound.max) {
        for (const index of possibleCells) {
          const previous = domains[index] ?? 0n;
          const revised = previous & ~(typeMasks[tileType] ?? 0n);
          if (revised === 0n) {
            return null;
          }
          if (revised !== previous) {
            setDomain(index, revised);
            changed.add(index);
          }
        }
      } else if (assignedCount + possibleCells.length === bound.min) {
        for (const index of possibleCells) {
          const previous = domains[index] ?? 0n;
          const revised = previous & (typeMasks[tileType] ?? 0n);
          if (revised === 0n) {
            return null;
          }
          if (revised !== previous) {
            setDomain(index, revised);
            changed.add(index);
          }
        }
      }
    }
    return [...changed];
  }

  function propagateWithCounts(seedCells: readonly number[]): boolean {
    let seeds = seedCells;
    while (true) {
      if (!propagate(seeds)) {
        return false;
      }
      const countChanges = enforceCountBounds();
      if (countChanges === null) {
        return false;
      }
      if (countChanges.length === 0) {
        return true;
      }
      seeds = countChanges;
    }
  }

  function selectCell(): number | null {
    let bestSize = Number.POSITIVE_INFINITY;
    const ties: number[] = [];
    for (let index = 0; index < domains.length; index += 1) {
      const size = popcount(domains[index] ?? 0n, options.allStatesMask);
      if (size <= 1) {
        continue;
      }
      if (size < bestSize) {
        bestSize = size;
        ties.length = 0;
        ties.push(index);
      } else if (size === bestSize) {
        ties.push(index);
      }
    }
    return ties.length === 0 ? null : (ties[random.integer(ties.length)] ?? null);
  }

  function orderedStates(domain: bigint): number[] {
    return statesInMask(domain, options.allStatesMask)
      .map((state) => {
        const tileType = options.system.orientedTiles[state]?.tileType ?? 0;
        const weight = options.tileWeights[tileType] ?? 1;
        const draw = Math.max(random.next(), Number.EPSILON);
        return { state, key: -Math.log(draw) / weight };
      })
      .sort((a, b) => a.key - b.key || a.state - b.state)
      .map(({ state }) => state);
  }

  function visit(depth: number): void {
    if (completion !== null || checkStop()) {
      return;
    }
    stats.maxDepth = Math.max(stats.maxDepth, depth);
    const index = selectCell();
    if (index === null) {
      const board = boardFromDomains(options, domains);
      const validation = validateBoard(board, { requireComplete: true });
      if (!validation.valid) {
        throw new Error(`Internal solver error: emitted invalid board: ${JSON.stringify(validation.issues)}`);
      }
      stats.solutions += 1;
      if (!searchOptions.onSolution(board)) {
        completion = "callback-stopped";
      } else {
        checkStop();
      }
      return;
    }

    if (searchOptions.decisionLimit !== undefined && stats.decisions >= searchOptions.decisionLimit) {
      completion = "decision-limit";
      return;
    }

    const candidates = orderedStates(domains[index] ?? 0n);
    for (const state of candidates) {
      if (completion !== null || checkStop()) {
        return;
      }
      const mark = trail.length;
      stats.decisions += 1;
      setDomain(index, stateMask(state));
      if (propagateWithCounts([index])) {
        visit(depth + 1);
      }
      restore(mark);
      if (completion === null) {
        stats.backtracks += 1;
      }
    }
  }

  if (!checkStop()) {
    const initialMark = trail.length;
    const allCells = Array.from({ length: options.cellCount }, (_, index) => index);
    if (propagateWithCounts(allCells)) {
      trail.length = 0;
      visit(0);
    } else {
      restore(initialMark);
    }
  }

  return {
    completion: completion ?? "complete",
    stats: {
      ...stats,
      elapsedMs: performance.now() - startedAt,
      attempts: 1,
    },
  };
}
