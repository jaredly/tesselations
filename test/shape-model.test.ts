import assert from "node:assert/strict";
import test from "node:test";

import {
  HEX_SYSTEM,
  SQUARE_DIRECTIONS,
  SQUARE_SYSTEM,
  boardDocument,
  compatibilityForSystem,
  edgesMatch,
  enumerateBoards,
  generateBoard,
  isPlacementForShape,
  parseBoard,
  resolveShape,
  squareNeighborIndex,
  squareOpposite,
  stateMask,
  validateBoard,
  type Board,
} from "../src/index.js";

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
  assert.throws(() => resolveShape("triangle"), /hex.*square/);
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

test("placement validation uses the selected shape ranges", () => {
  assert.equal(isPlacementForShape({ tileType: 3, rotation: 3 }, "square"), true);
  assert.equal(isPlacementForShape({ tileType: 4, rotation: 0 }, "square"), false);
  assert.equal(isPlacementForShape({ tileType: 0, rotation: 4 }, "square"), false);
  assert.equal(isPlacementForShape({ tileType: 7, rotation: 5 }, "hex"), true);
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
