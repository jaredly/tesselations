import assert from "node:assert/strict";
import test from "node:test";

import * as tessellations from "../src/index.js";
import {
  piecesFromSolvedBoard,
  solveBoard,
  type PartialBoard,
  type Piece,
  type PieceBounds,
  type PieceEdge,
  type PieceGeometryOptions,
  type PieceNeighbor,
  type PiecePathCommand,
  type PieceSet,
  type Placement,
  type Point,
  type SolveBoardOptions,
  type SolveBoardResult,
  type SolveStats,
  type SolvedBoard,
  type TileCountBound,
  type TileShape,
} from "../src/index.js";

type PublicModule = typeof import("../src/index.js");
type HasInternalSearch = "search" extends keyof PublicModule ? true : false;
type HasSvgRenderer = "renderBoardSvg" extends keyof PublicModule ? true : false;
type HasEnumeration = "enumerateBoards" extends keyof PublicModule ? true : false;

test("the public runtime exposes exactly the two supported operations", () => {
  assert.deepEqual(Object.keys(tessellations).sort(), ["piecesFromSolvedBoard", "solveBoard"]);
  assert.equal(false satisfies HasInternalSearch, false);
  assert.equal(false satisfies HasSvgRenderer, false);
  assert.equal(false satisfies HasEnumeration, false);
});

test("the public facade types compose through a solved piece workflow", () => {
  const shape: TileShape = "square";
  const placement: Placement = { tileType: 0, rotation: 0 };
  const bound: TileCountBound = { min: 0, max: 1 };
  const partial: PartialBoard = { shape, width: 1, height: 1, cells: [null] };
  const options: SolveBoardOptions = {
    shape,
    width: 1,
    height: 1,
    fixed: new Map([[0, placement]]),
    partialBoard: partial,
    tileCountBounds: { 0: bound },
    maxCellCount: 1,
  };
  const result: SolveBoardResult = solveBoard(options);
  assert.equal(result.status, "solved");
  if (result.status !== "solved") {
    return;
  }
  const board: SolvedBoard = result.board;
  const stats: SolveStats = result.stats;
  const geometryOptions: PieceGeometryOptions = { sideLength: 10 };
  const set: PieceSet = piecesFromSolvedBoard(board, geometryOptions);
  const piece: Piece = set.pieces[0] as Piece;
  const edge: PieceEdge = piece.edges[0] as PieceEdge;
  const neighbor: PieceNeighbor | undefined = piece.neighbors[0];
  const command: PiecePathCommand = edge.commands[0] as PiecePathCommand;
  const point: Point = command.to;
  const bounds: PieceBounds = piece.bounds;
  assert.deepEqual(board.cells[0], placement);
  assert.equal(typeof stats.elapsedMs, "number");
  assert.equal(neighbor, undefined);
  assert.ok(Number.isFinite(point.x));
  assert.ok(bounds.width > 0);
});
