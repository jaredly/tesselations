import assert from "node:assert/strict";
import test from "node:test";

import {
  boardDocument,
  isPlacementForShape,
  parseBoard,
  type Board,
} from "../src/model/board.js";
import { boardTopology } from "../src/model/board-topology.js";
import { edgesMatch } from "../src/model/edge.js";
import { resolveRhombusAngleDegrees, resolveShape } from "../src/model/shape.js";
import { SQUARE_DIRECTIONS, squareNeighborIndex, squareOpposite } from "../src/model/square-grid.js";
import { HEX_SYSTEM, RHOMBUS_SYSTEM, SQUARE_SYSTEM } from "../src/model/tile.js";
import { stateMask } from "../src/solver/bitset.js";
import { compatibilityForSystem } from "../src/solver/compatibility.js";
import { enumerateBoards } from "../src/solver/enumerate.js";
import { generateBoard } from "../src/solver/generate.js";
import { validateBoard } from "../src/validate/validate-board.js";

const EXPECTED_SQUARE_EDGES = [
  ["red:-1", "red:-1", "blue:1", "blue:1"],
  ["red:1", "red:-1", "blue:1", "blue:-1"],
  ["red:-1", "red:1", "blue:-1", "blue:1"],
  ["red:1", "red:1", "blue:-1", "blue:-1"],
] as const;

test("shape resolution defaults to hex and rejects unknown values", () => {
  assert.equal(resolveShape(undefined), "hex");
  assert.equal(resolveShape("hex"), "hex");
  assert.equal(resolveShape("square"), "square");
  assert.equal(resolveShape("rhombus"), "rhombus");
  assert.throws(() => resolveShape("triangle"), /hex.*square.*rhombus/);
});

test("rhombus angle resolution defaults and rejects degenerate values", () => {
  assert.equal(resolveRhombusAngleDegrees(undefined), 60);
  assert.equal(resolveRhombusAngleDegrees(37.5), 37.5);
  for (const value of [0, 180, -1, 181, Number.NaN, Number.POSITIVE_INFINITY, "60"]) {
    assert.throws(() => resolveRhombusAngleDegrees(value), /strictly between 0 and 180/);
  }
});

test("square topology uses clockwise reciprocal directions", () => {
  const center = 4;
  const expected = [1, 5, 7, 3];
  for (const direction of SQUARE_DIRECTIONS) {
    const neighbor = squareNeighborIndex(3, 3, center, direction);
    assert.equal(neighbor, expected[direction]);
    assert.equal(
      squareNeighborIndex(3, 3, neighbor as number, squareOpposite(direction)),
      center,
    );
  }
  assert.equal(squareNeighborIndex(3, 3, 0, 0), null);
  assert.equal(squareNeighborIndex(3, 3, 0, 3), null);
});

test("square catalog contains four types and sixteen oriented states", () => {
  assert.equal(SQUARE_SYSTEM.orientedTiles.length, 16);
  assert.equal(SQUARE_SYSTEM.rotationCount, 4);
  for (const tileType of SQUARE_SYSTEM.tileTypes) {
    const base = SQUARE_SYSTEM.orientedTile(tileType, 0);
    assert.equal(base.stateId, tileType * 4);
    assert.deepEqual(
      base.edges.map((edge) => `${edge.color}:${edge.sign}`),
      EXPECTED_SQUARE_EDGES[tileType],
    );
    for (const rotation of SQUARE_SYSTEM.rotations) {
      assert.equal(SQUARE_SYSTEM.orientedTile(tileType, rotation).stateId, tileType * 4 + rotation);
    }
    assert.deepEqual(
      SQUARE_SYSTEM.orientedTile(tileType, 0).edges,
      SQUARE_SYSTEM.orientedTile(tileType, 0).edges,
    );
  }
  assert.equal(HEX_SYSTEM.orientedTiles.length, 48);
});

test("rhombus catalog uses two complementary types and half-turn rotations", () => {
  assert.equal(RHOMBUS_SYSTEM.stateCount, 4);
  assert.deepEqual(RHOMBUS_SYSTEM.tileTypes, [0, 1]);
  assert.deepEqual(RHOMBUS_SYSTEM.rotations, [0, 1]);
  assert.equal(RHOMBUS_SYSTEM.rotationEdgeOffset(0), 0);
  assert.equal(RHOMBUS_SYSTEM.rotationEdgeOffset(1), 2);
  assert.deepEqual(
    RHOMBUS_SYSTEM.orientedTile(0, 0).edges.map((edge) => `${edge.color}:${edge.sign}`),
    ["red:1", "red:-1", "blue:1", "blue:-1"],
  );
  assert.deepEqual(
    RHOMBUS_SYSTEM.orientedTile(1, 0).edges.map((edge) => `${edge.color}:${edge.sign}`),
    ["red:-1", "red:1", "blue:-1", "blue:1"],
  );
  assert.deepEqual(
    RHOMBUS_SYSTEM.orientedTile(0, 1).edges,
    [
      { color: "blue", sign: 1 },
      { color: "blue", sign: -1 },
      { color: "red", sign: 1 },
      { color: "red", sign: -1 },
    ],
  );
  for (const tileType of RHOMBUS_SYSTEM.tileTypes) {
    for (const rotation of RHOMBUS_SYSTEM.rotations) {
      assert.equal(
        RHOMBUS_SYSTEM.orientedTile(tileType, rotation).stateId,
        tileType * 2 + rotation,
      );
    }
  }
});

test("each rhombus state has one complementary neighbor in every direction", () => {
  const compatible = compatibilityForSystem(RHOMBUS_SYSTEM);
  for (const source of RHOMBUS_SYSTEM.orientedTiles) {
    const expectedNeighbor = RHOMBUS_SYSTEM.stateId(1 - source.tileType, 1 - source.rotation);
    for (const direction of RHOMBUS_SYSTEM.directions) {
      assert.equal(compatible[direction]?.[source.stateId], stateMask(expectedNeighbor));
    }
  }
});

test("placement validation uses the selected shape ranges", () => {
  assert.equal(isPlacementForShape({ tileType: 3, rotation: 3 }, "square"), true);
  assert.equal(isPlacementForShape({ tileType: 4, rotation: 0 }, "square"), false);
  assert.equal(isPlacementForShape({ tileType: 0, rotation: 4 }, "square"), false);
  assert.equal(isPlacementForShape({ tileType: 7, rotation: 5 }, "hex"), true);
  assert.equal(isPlacementForShape({ tileType: 1, rotation: 1 }, "rhombus"), true);
  assert.equal(isPlacementForShape({ tileType: 2, rotation: 0 }, "rhombus"), false);
  assert.equal(isPlacementForShape({ tileType: 0, rotation: 2 }, "rhombus"), false);
});

test("board documents normalize and serialize shape explicitly", () => {
  const legacy = parseBoard({ width: 1, height: 1, cells: [null] });
  assert.equal(legacy.shape, "hex");
  assert.deepEqual(boardDocument(legacy), {
    schemaVersion: 1,
    shape: "hex",
    width: 1,
    height: 1,
    cells: [null],
  });

  const square: Board = { shape: "square", width: 1, height: 1, cells: [null] };
  assert.equal(boardDocument(square).shape, "square");
  assert.equal(parseBoard(boardDocument(square)).shape, "square");

  const rhombus: Board = { shape: "rhombus", width: 1, height: 1, cells: [null] };
  assert.deepEqual(boardDocument(rhombus), {
    schemaVersion: 1,
    shape: "rhombus",
    rhombusAngleDegrees: 60,
    width: 1,
    height: 1,
    cells: [null],
  });
  assert.equal(parseBoard({ ...boardDocument(rhombus), rhombusAngleDegrees: 72.5 }).rhombusAngleDegrees, 72.5);
  assert.throws(
    () => parseBoard({ ...boardDocument(square), rhombusAngleDegrees: 60 }),
    /only valid for rhombus/,
  );
  assert.throws(
    () => parseBoard({ shape: "triangle", width: 1, height: 1, cells: [null] }),
    /hex.*square/,
  );
});

test("square compatibility masks agree with direct edge matching", () => {
  const compatible = compatibilityForSystem(SQUARE_SYSTEM);
  for (const direction of SQUARE_SYSTEM.directions) {
    for (const source of SQUARE_SYSTEM.orientedTiles) {
      const sourceEdge = source.edges[direction];
      assert.notEqual(sourceEdge, undefined);
      for (const neighbor of SQUARE_SYSTEM.orientedTiles) {
        const neighborEdge = neighbor.edges[SQUARE_SYSTEM.opposite(direction)];
        assert.notEqual(neighborEdge, undefined);
        const inMask = ((compatible[direction]?.[source.stateId] ?? 0n) & stateMask(neighbor.stateId)) !== 0n;
        const direct = sourceEdge !== undefined
          && neighborEdge !== undefined
          && edgesMatch(sourceEdge, neighborEdge);
        assert.equal(inMask, direct);
      }
    }
  }
});

test("square generation is deterministic and independently valid", () => {
  const options = { shape: "square", width: 6, height: 4, seed: "square-repeatable" } as const;
  const first = generateBoard(options);
  const second = generateBoard(options);
  assert.equal(first.status, "solved");
  assert.deepEqual(first.board, second.board);
  assert.equal(first.board?.shape, "square");
  assert.equal(validateBoard(first.board as Board, { requireComplete: true }).valid, true);

  const hex = generateBoard({ width: 2, height: 2, seed: "interleaved" });
  const square = generateBoard({ shape: "square", width: 2, height: 2, seed: "interleaved" });
  assert.equal(hex.board?.shape, "hex");
  assert.equal(square.board?.shape, "square");
  assert.equal(validateBoard(hex.board as Board, { requireComplete: true }).valid, true);
  assert.equal(validateBoard(square.board as Board, { requireComplete: true }).valid, true);
});

test("rhombus generation emits a valid forced checkerboard with explicit angle", () => {
  const options = {
    shape: "rhombus",
    rhombusAngleDegrees: 73.5,
    width: 5,
    height: 4,
    seed: "rhombus-repeatable",
  } as const;
  const first = generateBoard(options);
  const second = generateBoard(options);
  assert.equal(first.status, "solved");
  assert.deepEqual(first.board, second.board);
  assert.equal(first.board?.shape, "rhombus");
  assert.equal(first.board?.rhombusAngleDegrees, 73.5);
  assert.equal(validateBoard(first.board as Board, { requireComplete: true }).valid, true);

  const board = first.board as Board;
  const topology = boardTopology("rhombus", board.rhombusAngleDegrees);
  for (let index = 0; index < board.cells.length; index += 1) {
    const placement = board.cells[index];
    assert.notEqual(placement, null);
    for (const direction of RHOMBUS_SYSTEM.forwardDirections) {
      const neighbor = topology.neighborIndex(board.width, board.height, index, direction);
      if (neighbor === null) {
        continue;
      }
      assert.equal(board.cells[neighbor]?.tileType, 1 - (placement?.tileType ?? -1));
      assert.equal(board.cells[neighbor]?.rotation, 1 - (placement?.rotation ?? -1));
    }
  }
});

test("connected rhombus boards enumerate four global checkerboards", () => {
  const boards: Board[] = [];
  const summary = enumerateBoards({
    shape: "rhombus",
    rhombusAngleDegrees: 41,
    width: 3,
    height: 2,
    seed: "rhombus-all",
  }, (board) => {
    boards.push(board);
  });
  assert.equal(summary.status, "complete");
  assert.equal(summary.solutionCount, 4);
  assert.equal(new Set(boards.map((board) => JSON.stringify(board.cells))).size, 4);
  assert.ok(boards.every((board) => (
    board.rhombusAngleDegrees === 41
    && validateBoard(board, { requireComplete: true }).valid
  )));
});

test("disconnected narrow rhombus crops enumerate each component independently", () => {
  const boards: Board[] = [];
  const summary = enumerateBoards({
    shape: "rhombus",
    rhombusAngleDegrees: 60,
    width: 1,
    height: 3,
    seed: "rhombus-components",
  }, (board) => {
    boards.push(board);
  });
  assert.equal(summary.status, "complete");
  assert.equal(summary.solutionCount, 16);
  assert.equal(new Set(boards.map((board) => JSON.stringify(board.cells))).size, 16);
  assert.ok(boards.every((board) => validateBoard(board, { requireComplete: true }).valid));
});

test("rhombus constraints and partial boards enforce catalog and angle", () => {
  const constrained = generateBoard({
    shape: "rhombus",
    rhombusAngleDegrees: 80,
    width: 2,
    height: 2,
    allowedTileTypes: [0, 1],
    allowedRotations: [0, 1],
    fixed: new Map([[0, { tileType: 0, rotation: 0 }]]),
    tileCountBounds: { 0: { min: 2, max: 2 }, 1: { min: 2, max: 2 } },
  });
  assert.equal(constrained.status, "solved");
  assert.deepEqual(constrained.board?.cells[0], { tileType: 0, rotation: 0 });
  assert.throws(
    () => generateBoard({ shape: "rhombus", width: 1, height: 1, allowedTileTypes: [2] }),
    /invalid tile type/,
  );
  assert.throws(
    () => generateBoard({ shape: "rhombus", width: 1, height: 1, allowedRotations: [2] }),
    /invalid rotation/,
  );
  assert.throws(
    () => generateBoard({
      shape: "rhombus",
      rhombusAngleDegrees: 80,
      width: 1,
      height: 1,
      partialBoard: {
        shape: "rhombus",
        rhombusAngleDegrees: 81,
        width: 1,
        height: 1,
        cells: [null],
      },
    }),
    /angle must match/,
  );
});

test("rhombus validation rejects geometry and localized checkerboard mismatches", () => {
  const malformedAngle = validateBoard({
    shape: "rhombus",
    rhombusAngleDegrees: 180,
    width: 1,
    height: 1,
    cells: [{ tileType: 0, rotation: 0 }],
  });
  assert.equal(malformedAngle.valid, false);
  assert.equal(malformedAngle.issues[0]?.kind, "invalid-geometry");

  const mismatch = validateBoard({
    shape: "rhombus",
    rhombusAngleDegrees: 60,
    width: 2,
    height: 1,
    cells: [{ tileType: 0, rotation: 0 }, { tileType: 1, rotation: 0 }],
  }, { requireComplete: true });
  assert.equal(mismatch.valid, false);
  assert.ok(mismatch.issues.some((issue) => issue.kind === "edge-mismatch" && issue.direction === 1));
});

test("one square cell enumerates all sixteen oriented states", () => {
  const boards: Board[] = [];
  const summary = enumerateBoards({ shape: "square", width: 1, height: 1, seed: "square-all" }, (board) => {
    boards.push(board);
  });
  assert.equal(summary.status, "complete");
  assert.equal(summary.solutionCount, 16);
  assert.equal(new Set(boards.map((board) => JSON.stringify(board.cells[0]))).size, 16);
  assert.ok(boards.every((board) => board.shape === "square"));
});

test("square constraints and partial-board shape checks use square ranges", () => {
  const constrained = generateBoard({
    shape: "square",
    width: 1,
    height: 1,
    seed: "square-constrained",
    allowedTileTypes: [3],
    allowedRotations: [2],
    tileCountBounds: { 3: { min: 1, max: 1 } },
  });
  assert.deepEqual(constrained.board?.cells, [{ tileType: 3, rotation: 2 }]);
  assert.throws(
    () => generateBoard({ shape: "square", width: 1, height: 1, allowedTileTypes: [4] }),
    /invalid tile type/,
  );
  assert.throws(
    () => generateBoard({
      shape: "square",
      width: 1,
      height: 1,
      partialBoard: { width: 1, height: 1, cells: [null] },
    }),
    /shape must match/,
  );
});

test("square validator applies square adjacency and placement rules", () => {
  const mismatched: Board = {
    shape: "square",
    width: 2,
    height: 1,
    cells: [{ tileType: 0, rotation: 0 }, { tileType: 0, rotation: 0 }],
  };
  const result = validateBoard(mismatched, { requireComplete: true });
  assert.equal(result.valid, false);
  assert.ok(result.issues.some((issue) => issue.kind === "edge-mismatch" && issue.direction === 1));

  const invalid = validateBoard({
    shape: "square",
    width: 1,
    height: 1,
    cells: [{ tileType: 4, rotation: 0 }],
  });
  assert.match(invalid.issues[0]?.message ?? "", /tileType 0\.\.3.*rotation 0\.\.3/);
});
