import type { GenerateOptions } from "../solver/constraints.js";
import { generateBoard, type GenerateResult } from "../solver/generate.js";
import { calculateVarietyMetrics, type VarietyMetrics } from "./metrics.js";

export interface VarietyWeights {
  readonly tileTypeEntropy?: number;
  readonly rotationEntropy?: number;
  readonly equalTileNeighborPairs?: number;
  readonly maximumAxisRun?: number;
  readonly repeatedNeighborhoods?: number;
  readonly targetFrequencyError?: number;
}

export interface GenerateVariedOptions extends GenerateOptions {
  readonly candidateCount: number;
  readonly varietyWeights?: VarietyWeights;
  readonly targetTileFrequencies?: readonly number[];
}

export interface VariedGenerateResult extends GenerateResult {
  readonly candidateBaseSeed: string;
  readonly selectedSeed?: string;
  readonly candidateCount: number;
  readonly solvedCandidateCount: number;
  readonly score?: number;
  readonly metrics?: VarietyMetrics;
}

const DEFAULT_WEIGHTS: Required<VarietyWeights> = {
  tileTypeEntropy: 10,
  rotationEntropy: 3,
  equalTileNeighborPairs: -1,
  maximumAxisRun: -2,
  repeatedNeighborhoods: -1,
  targetFrequencyError: -10,
};

export function scoreVariety(metrics: VarietyMetrics, weights: VarietyWeights = {}): number {
  const resolved = { ...DEFAULT_WEIGHTS, ...weights };
  return metrics.normalized.tileTypeEntropy * resolved.tileTypeEntropy
    + metrics.normalized.rotationEntropy * resolved.rotationEntropy
    + metrics.normalized.equalTileNeighborPairs * resolved.equalTileNeighborPairs
    + metrics.normalized.maximumAxisRun * resolved.maximumAxisRun
    + metrics.normalized.repeatedNeighborhoods * resolved.repeatedNeighborhoods
    + metrics.normalized.targetFrequencyError * resolved.targetFrequencyError;
}

export function generateVariedBoard(options: GenerateVariedOptions): VariedGenerateResult {
  if (!Number.isInteger(options.candidateCount) || options.candidateCount <= 0) {
    throw new RangeError("candidateCount must be a positive integer");
  }
  const baseSeed = String(options.seed ?? `${Date.now()}-${Math.random()}`);
  let best: GenerateResult | undefined;
  let bestMetrics: VarietyMetrics | undefined;
  let bestScore = Number.NEGATIVE_INFINITY;
  let solvedCandidateCount = 0;
  let lastResult: GenerateResult | undefined;

  for (let index = 0; index < options.candidateCount; index += 1) {
    const result = generateBoard({ ...options, seed: `${baseSeed}:${index}` });
    lastResult = result;
    if (result.board === undefined) {
      if (result.status === "timeout" || result.status === "cancelled") {
        break;
      }
      continue;
    }
    solvedCandidateCount += 1;
    const metrics = calculateVarietyMetrics(result.board, options.targetTileFrequencies);
    const score = scoreVariety(metrics, options.varietyWeights);
    if (best === undefined || score > bestScore) {
      best = result;
      bestMetrics = metrics;
      bestScore = score;
    }
  }

  const selected = best ?? lastResult ?? generateBoard({ ...options, seed: `${baseSeed}:0` });
  return {
    ...selected,
    candidateBaseSeed: baseSeed,
    ...(best === undefined ? {} : { selectedSeed: best.seed }),
    candidateCount: options.candidateCount,
    solvedCandidateCount,
    ...(best === undefined ? {} : { score: bestScore }),
    ...(bestMetrics === undefined ? {} : { metrics: bestMetrics }),
  };
}
