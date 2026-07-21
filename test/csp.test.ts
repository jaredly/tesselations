import assert from "node:assert/strict";
import test from "node:test";

import type { Board } from "../src/model/board.js";
import { edgesMatch } from "../src/model/edge.js";
import { DIRECTIONS, opposite } from "../src/model/hex-grid.js";
import { ORIENTED_TILES } from "../src/model/tile.js";
import { stateMask } from "../src/solver/bitset.js";
import { COMPATIBLE } from "../src/solver/compatibility.js";
import { generateBoard } from "../src/solver/generate.js";
import { validateBoard } from "../src/validate/validate-board.js";

test("compatibility masks agree with direct edge matching", () => {
  for (const direction of DIRECTIONS) {
    for (const source of ORIENTED_TILES) {
      for (const neighbor of ORIENTED_TILES) {
        const inMask = ((COMPATIBLE[direction]?.[source.stateId] ?? 0n) & stateMask(neighbor.stateId)) !== 0n;
        const direct = edgesMatch(source.edges[direction], neighbor.edges[opposite(direction)]);
        assert.equal(inMask, direct);
      }
    }
  }
});

test("generator emits complete valid boards reproducibly", () => {
  const first = generateBoard({ width: 12, height: 8, seed: "repeatable" });
  const second = generateBoard({ width: 12, height: 8, seed: "repeatable" });
  assert.equal(first.status, "solved");
  assert.deepEqual(first.board, second.board);
  assert.equal(validateBoard(first.board as Board, { requireComplete: true }).valid, true);
});

test("different seeds explore different solutions", () => {
  const first = generateBoard({ width: 5, height: 4, seed: "alpha" });
  const second = generateBoard({ width: 5, height: 4, seed: "beta" });
  assert.equal(first.status, "solved");
  assert.equal(second.status, "solved");
  assert.notDeepEqual(first.board, second.board);
});

test("partial board placements are preserved", () => {
  const partialBoard: Board = {
    width: 4,
    height: 3,
    cells: Array.from({ length: 12 }, () => null),
  };
  const cells = [...partialBoard.cells];
  cells[0] = { tileType: 0, rotation: 0 };
  cells[5] = { tileType: 5, rotation: 5 };
  const result = generateBoard({
    width: 4,
    height: 3,
    seed: "partial",
    partialBoard: { ...partialBoard, cells },
  });
  assert.equal(result.status, "solved");
  assert.deepEqual(result.board?.cells[0], cells[0]);
  assert.deepEqual(result.board?.cells[5], cells[5]);
});

test("contradictory fixed placements are unsatisfiable", () => {
  const result = generateBoard({
    width: 2,
    height: 1,
    seed: 1,
    fixed: new Map([
      [0, { tileType: 0, rotation: 0 }],
      [1, { tileType: 0, rotation: 0 }],
    ]),
  });
  assert.equal(result.status, "unsatisfiable");
  assert.equal(result.board, undefined);
});

test("timeout and pre-aborted cancellation report without a board", () => {
  const timeout = generateBoard({ width: 20, height: 20, seed: 1, timeoutMs: 0 });
  assert.equal(timeout.status, "timeout");
  assert.equal(timeout.board, undefined);

  const controller = new AbortController();
  controller.abort();
  const cancelled = generateBoard({ width: 20, height: 20, seed: 1, signal: controller.signal });
  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.board, undefined);
});

test("generation supports every shape immediately above the old axis limit", () => {
  const cases = [
    { shape: "hex", seed: "wide-hex" },
    { shape: "square", seed: "wide-square" },
    { shape: "rhombus", rhombusAngleDegrees: 60, seed: "wide-rhombus" },
  ] as const;
  for (const options of cases) {
    const result = generateBoard({ ...options, width: 21, height: 1 });
    assert.equal(result.status, "solved");
    assert.equal(result.board?.cells.length, 21);
    assert.equal(validateBoard(result.board as Board, { requireComplete: true }).valid, true);
  }
});

test("generation supports long narrow boards", () => {
  const result = generateBoard({ width: 100, height: 1, seed: "long-narrow" });
  assert.equal(result.status, "solved");
  assert.equal(result.board?.cells.length, 100);
});

test("total cell budget is configurable and checked before allocation", () => {
  const boundary = generateBoard({
    shape: "rhombus",
    width: 2_000,
    height: 1,
    seed: "default-cell-boundary",
  });
  assert.equal(boundary.status, "solved");
  assert.equal(boundary.board?.cells.length, 2_000);

  assert.throws(
    () => generateBoard({ shape: "rhombus", width: 2_001, height: 1 }),
    /2,000-cell limit \(2001 x 1\)/,
  );

  const optedIn = generateBoard({
    shape: "rhombus",
    width: 2_001,
    height: 1,
    maxCellCount: 2_001,
    seed: "custom-cell-boundary",
  });
  assert.equal(optedIn.status, "solved");
  assert.equal(optedIn.board?.cells.length, 2_001);

  assert.throws(
    () => generateBoard({ width: Number.MAX_SAFE_INTEGER, height: 2 }),
    /2,000-cell limit/,
  );
});

test("cell budget must be a positive integer", () => {
  for (const maxCellCount of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(
      () => generateBoard({ width: 1, height: 1, maxCellCount }),
      /maxCellCount must be a positive integer/,
    );
  }
});

test("random restarts recover deterministic hard 20 by 20 seeds", () => {
  const result = generateBoard({ width: 20, height: 20, seed: "rect-20-14" });
  assert.equal(result.status, "solved");
  assert.ok(result.stats.attempts > 1);
  assert.equal(validateBoard(result.board as Board, { requireComplete: true }).valid, true);
});
