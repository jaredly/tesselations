import assert from "node:assert/strict";
import test from "node:test";

import type { Board } from "../src/model/board.js";
import { enumerateBoards } from "../src/solver/enumerate.js";
import { generateBoard } from "../src/solver/generate.js";
import { validateBoard } from "../src/validate/validate-board.js";

test("one cell has all 48 exact oriented solutions", () => {
  const boards: Board[] = [];
  const summary = enumerateBoards({ width: 1, height: 1, seed: "all" }, (board) => {
    boards.push(board);
  });
  assert.equal(summary.status, "complete");
  assert.equal(summary.solutionCount, 48);
  assert.equal(new Set(boards.map((board) => JSON.stringify(board.cells[0]))).size, 48);
  assert.ok(boards.every((board) => validateBoard(board, { requireComplete: true }).valid));
});

test("enumeration streams and stops exactly at the solution limit", () => {
  let emitted = 0;
  const summary = enumerateBoards({ width: 2, height: 2, seed: "limited", maxSolutions: 7 }, (board) => {
    emitted += 1;
    assert.equal(validateBoard(board, { requireComplete: true }).valid, true);
  });
  assert.equal(summary.status, "limit-reached");
  assert.equal(summary.solutionCount, 7);
  assert.equal(emitted, 7);
});

test("callback can stop streaming without retaining solutions", () => {
  const summary = enumerateBoards({ width: 2, height: 2, seed: "stop" }, () => false);
  assert.equal(summary.status, "callback-stopped");
  assert.equal(summary.solutionCount, 1);
});

test("first enumerated board matches generation for a seed", () => {
  const generated = generateBoard({ width: 4, height: 3, seed: "shared" });
  let first: Board | undefined;
  enumerateBoards({ width: 4, height: 3, seed: "shared", maxSolutions: 1 }, (board) => {
    first = board;
  });
  assert.deepEqual(first, generated.board);
});

test("unsupported symmetry deduplication fails explicitly", () => {
  assert.throws(
    () => enumerateBoards({ width: 1, height: 1, uniqueBy: "board-symmetry" }, () => undefined),
    /not implemented/,
  );
});
