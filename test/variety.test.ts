import assert from "node:assert/strict";
import test from "node:test";

import type { Board } from "../src/model/board.js";
import { generateBoard } from "../src/solver/generate.js";
import { validateBoard } from "../src/validate/validate-board.js";
import { calculateVarietyMetrics } from "../src/variety/metrics.js";
import { generateVariedBoard, scoreVariety } from "../src/variety/scoring.js";

test("exact tile count bounds are enforced", () => {
  const result = generateBoard({
    width: 1,
    height: 1,
    seed: "count",
    tileCountBounds: { 3: { min: 1, max: 1 } },
  });
  assert.equal(result.status, "solved");
  assert.equal(result.board?.cells[0]?.tileType, 3);
});

test("impossible tile count bounds are unsatisfiable", () => {
  const result = generateBoard({
    width: 1,
    height: 1,
    seed: "impossible-count",
    tileCountBounds: {
      0: { min: 1 },
      1: { min: 1 },
    },
  });
  assert.equal(result.status, "unsatisfiable");
});

test("variety metrics are deterministic and count the board", () => {
  const board: Board = {
    width: 2,
    height: 2,
    cells: [
      { tileType: 0, rotation: 0 },
      { tileType: 0, rotation: 0 },
      { tileType: 1, rotation: 1 },
      { tileType: 1, rotation: 1 },
    ],
  };
  const first = calculateVarietyMetrics(board, [1, 1, 1, 1, 1, 1, 1, 1]);
  const second = calculateVarietyMetrics(board, [1, 1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(first, second);
  assert.deepEqual(first.tileTypeCounts, [2, 2, 0, 0, 0, 0, 0, 0]);
  assert.equal(first.tileTypeEntropy, 1);
  assert.equal(first.rotationCounts.reduce((sum, count) => sum + count, 0), 4);
});

test("candidate pool returns its highest-scoring valid board", () => {
  const baseline = generateBoard({ width: 8, height: 6, seed: "pool:0" });
  assert.ok(baseline.board);
  const baselineScore = scoreVariety(calculateVarietyMetrics(baseline.board as Board));
  const varied = generateVariedBoard({ width: 8, height: 6, seed: "pool", candidateCount: 6 });
  assert.equal(varied.status, "solved");
  assert.equal(varied.solvedCandidateCount, 6);
  assert.ok((varied.score ?? Number.NEGATIVE_INFINITY) >= baselineScore);
  assert.equal(validateBoard(varied.board as Board, { requireComplete: true }).valid, true);
  const selectedSeed = varied.selectedSeed;
  assert.ok(selectedSeed?.startsWith("pool:"));
  assert.deepEqual(generateBoard({ width: 8, height: 6, seed: selectedSeed as string }).board, varied.board);
});

test("preferred tile weights remain deterministic but do not become hard counts", () => {
  const options = { width: 5, height: 5, seed: "weighted", tileWeights: { 7: 20 } } as const;
  const first = generateBoard(options);
  const second = generateBoard(options);
  assert.deepEqual(first.board, second.board);
  assert.equal(first.status, "solved");
});

test("square variety metrics use four buckets and normalized components", () => {
  const board: Board = {
    shape: "square",
    width: 2,
    height: 2,
    cells: [
      { tileType: 0, rotation: 0 },
      { tileType: 1, rotation: 1 },
      { tileType: 2, rotation: 2 },
      { tileType: 3, rotation: 3 },
    ],
  };
  const metrics = calculateVarietyMetrics(board, [1, 1, 1, 1]);
  assert.deepEqual(metrics.tileTypeCounts, [1, 1, 1, 1]);
  assert.deepEqual(metrics.rotationCounts, [1, 1, 1, 1]);
  assert.equal(metrics.normalized.tileTypeEntropy, 1);
  assert.equal(metrics.normalized.rotationEntropy, 1);
  for (const value of Object.values(metrics.normalized)) {
    assert.ok(Number.isFinite(value));
    assert.ok(value >= 0 && value <= 1, String(value));
  }
  assert.throws(
    () => calculateVarietyMetrics(board, [1, 1, 1, 1, 1, 1, 1, 1]),
    /contain 4/,
  );
});

test("normalized metrics handle empty square boards without division by zero", () => {
  const metrics = calculateVarietyMetrics({
    shape: "square",
    width: 2,
    height: 2,
    cells: [null, null, null, null],
  });
  assert.deepEqual(Object.values(metrics.normalized), [0, 0, 0, 0, 0, 0]);
  assert.equal(scoreVariety(metrics), 0);
});

test("square candidate scoring is normalized and deterministic", () => {
  const options = {
    shape: "square",
    width: 6,
    height: 5,
    seed: "square-pool",
    candidateCount: 4,
  } as const;
  const first = generateVariedBoard(options);
  const second = generateVariedBoard(options);
  assert.deepEqual(first.board, second.board);
  assert.equal(first.score, second.score);
  assert.equal(first.metrics?.tileTypeCounts.length, 4);
  assert.equal(first.metrics?.rotationCounts.length, 4);
});

test("rhombus metrics and tied candidate scoring are finite and deterministic", () => {
  const generated = generateBoard({
    shape: "rhombus",
    rhombusAngleDegrees: 67.5,
    width: 3,
    height: 3,
    seed: "rhombus-metrics",
  });
  const metrics = calculateVarietyMetrics(generated.board as Board, [1, 1]);
  assert.deepEqual([...metrics.tileTypeCounts].sort((a, b) => a - b), [4, 5]);
  assert.deepEqual([...metrics.rotationCounts].sort((a, b) => a - b), [4, 5]);
  assert.equal(metrics.equalTileNeighborPairs, 0);
  assert.equal(metrics.maximumAxisRun, 1);
  assert.ok(Object.values(metrics.normalized).every(Number.isFinite));

  const options = {
    shape: "rhombus",
    rhombusAngleDegrees: 67.5,
    width: 3,
    height: 3,
    seed: "rhombus-pool",
    candidateCount: 4,
  } as const;
  const first = generateVariedBoard(options);
  const second = generateVariedBoard(options);
  assert.deepEqual(first.board, second.board);
  assert.equal(first.score, second.score);
  assert.equal(first.solvedCandidateCount, 4);
});

test("narrow staggered rhombus metrics remain finite across disconnected components", () => {
  const generated = generateBoard({
    shape: "rhombus",
    rhombusAngleDegrees: 60,
    width: 1,
    height: 5,
    seed: "rhombus-narrow-metrics",
  });
  assert.equal(generated.status, "solved");
  const first = calculateVarietyMetrics(generated.board as Board);
  const second = calculateVarietyMetrics(generated.board as Board);
  assert.deepEqual(first, second);
  assert.ok(Object.values(first.normalized).every(Number.isFinite));
});
