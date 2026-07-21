import assert from "node:assert/strict";
import test from "node:test";

import { solveBoard, type SolveBoardOptions } from "../src/solve-board.js";

test("solveBoard returns a discriminated complete result for every shape", () => {
  const cases: readonly SolveBoardOptions[] = [
    { shape: "hex", width: 2, height: 2, seed: "public-hex" },
    { shape: "square", width: 2, height: 2, seed: "public-square" },
    {
      shape: "rhombus",
      rhombusAngleDegrees: 72.5,
      width: 2,
      height: 2,
      seed: "public-rhombus",
    },
  ];

  for (const options of cases) {
    const first = solveBoard(options);
    const second = solveBoard(options);
    assert.equal(first.status, "solved");
    assert.equal(second.status, "solved");
    if (first.status !== "solved" || second.status !== "solved") {
      continue;
    }
    assert.deepEqual(second.board, first.board);
    assert.equal(first.board.shape, options.shape);
    assert.equal(first.board.cells.length, 4);
    assert.ok(first.board.cells.every((cell) => cell !== null));
    assert.equal(first.stats.solutions, 1);
    if (options.shape === "rhombus") {
      assert.equal(first.board.rhombusAngleDegrees, 72.5);
    } else {
      assert.equal(first.board.rhombusAngleDegrees, undefined);
    }
  }
});

test("solveBoard exposes constraints for fixed and partial solving", () => {
  const fixed = solveBoard({
    shape: "square",
    width: 2,
    height: 2,
    seed: "public-fixed",
    fixed: new Map([[0, { tileType: 2, rotation: 1 }]]),
    allowedTileTypes: [1, 2],
    allowedRotations: [0, 1, 2, 3],
    tileWeights: { 1: 1, 2: 4 },
    tileCountBounds: { 2: { min: 1, max: 4 } },
  });
  assert.equal(fixed.status, "solved");
  if (fixed.status === "solved") {
    assert.deepEqual(fixed.board.cells[0], { tileType: 2, rotation: 1 });
    assert.ok(fixed.board.cells.every((cell) => cell.tileType === 1 || cell.tileType === 2));
  }

  const partial = solveBoard({
    width: 2,
    height: 1,
    seed: "public-partial",
    partialBoard: {
      width: 2,
      height: 1,
      cells: [{ tileType: 0, rotation: 0 }, null],
    },
  });
  assert.equal(partial.status, "solved");
  if (partial.status === "solved") {
    assert.deepEqual(partial.board.cells[0], { tileType: 0, rotation: 0 });
  }
});

test("solveBoard failure results omit board and retain stats", () => {
  const timeout = solveBoard({ width: 2, height: 2, timeoutMs: 0, seed: "public-timeout" });
  assert.equal(timeout.status, "timeout");
  assert.equal("board" in timeout, false);
  assert.equal(typeof timeout.stats.elapsedMs, "number");
  assert.equal(typeof timeout.stats.decisions, "number");

  const controller = new AbortController();
  controller.abort();
  const cancelled = solveBoard({
    width: 2,
    height: 2,
    signal: controller.signal,
    seed: "public-cancelled",
  });
  assert.equal(cancelled.status, "cancelled");
  assert.equal("board" in cancelled, false);
  assert.equal(typeof cancelled.stats.attempts, "number");
});

test("solveBoard exposes a deterministic configurable cell budget", () => {
  const options = {
    shape: "rhombus",
    rhombusAngleDegrees: 60,
    width: 2_001,
    height: 1,
    maxCellCount: 2_001,
    seed: "public-custom-cell-budget",
  } as const;
  const first = solveBoard(options);
  const second = solveBoard(options);
  assert.equal(first.status, "solved");
  assert.equal(second.status, "solved");
  if (first.status === "solved" && second.status === "solved") {
    assert.deepEqual(second.board, first.board);
  }

  assert.throws(
    () => solveBoard({ ...options, maxCellCount: 2_000 }),
    /2,000-cell limit \(2001 x 1\)/,
  );
});
