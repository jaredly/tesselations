import assert from "node:assert/strict";
import test from "node:test";

import {
  piecesFromSolvedBoard,
  type Piece,
  type PiecePathCommand,
  type Point,
} from "../src/piece-geometry.js";
import { solveBoard, type SolvedBoard } from "../src/solve-board.js";

type UmkehrPathSegment =
  | { type: "Line"; to: Point; edgeId?: string }
  | { type: "Cubic"; control1: Point; control2: Point; to: Point; edgeId?: string };

function solvedBoard(
  shape: "hex" | "square" | "rhombus",
  rhombusAngleDegrees?: number,
): SolvedBoard {
  const result = solveBoard({
    shape,
    ...(rhombusAngleDegrees === undefined ? {} : { rhombusAngleDegrees }),
    width: 3,
    height: 3,
    seed: `pieces-${shape}-${rhombusAngleDegrees ?? "default"}`,
  });
  assert.equal(result.status, "solved");
  if (result.status !== "solved") {
    throw new Error("Expected solved test board");
  }
  return result.board;
}

function lastPoint(command: PiecePathCommand): Point {
  return command.to;
}

function maskForPiece(piece: Piece): UmkehrPathSegment[] {
  const first = piece.edges[0];
  assert.ok(first);
  return [
    { type: "Line", to: first.start },
    ...piece.edges.flatMap((edge) => edge.commands.map((command) => ({
      ...command,
      edgeId: edge.edgeId,
    }))),
  ];
}

test("piecesFromSolvedBoard emits complete centered geometry for every shape", () => {
  for (const [shape, angle, edgeCount] of [
    ["hex", undefined, 6],
    ["square", undefined, 4],
    ["rhombus", 35, 4],
    ["rhombus", 145, 4],
  ] as const) {
    const set = piecesFromSolvedBoard(solvedBoard(shape, angle));
    assert.equal(set.shape, shape);
    assert.equal(set.columns, 3);
    assert.equal(set.rows, 3);
    assert.equal(set.pieces.length, 9);
    assert.ok(set.bounds.width > 0);
    assert.ok(set.bounds.height > 0);
    assert.deepEqual(set.pieces[0]?.center, { x: 0, y: 0 });
    for (const piece of set.pieces) {
      assert.equal(piece.edges.length, edgeCount);
      assert.ok(Number.isFinite(piece.center.x));
      assert.ok(Number.isFinite(piece.center.y));
      assert.ok(piece.bounds.width > 0);
      assert.ok(piece.bounds.height > 0);
      const first = piece.edges[0];
      const last = piece.edges.at(-1)?.commands.at(-1);
      assert.ok(first);
      assert.ok(last);
      assert.deepEqual(lastPoint(last), first.start);
      assert.ok(maskForPiece(piece).length > edgeCount);
    }
  }
});

test("shared edge IDs and neighbor offsets are reciprocal", () => {
  const set = piecesFromSolvedBoard(solvedBoard("hex"));
  const owners = new Map<string, number[]>();
  for (const piece of set.pieces) {
    for (const edge of piece.edges) {
      const current = owners.get(edge.edgeId) ?? [];
      current.push(piece.index);
      owners.set(edge.edgeId, current);
      if (edge.neighborPiece === null) {
        assert.match(edge.edgeId, /^boundary:/);
        continue;
      }
      const reverse = set.pieces[edge.neighborPiece]?.edges.find(
        (candidate) => candidate.neighborPiece === piece.index,
      );
      assert.ok(reverse);
      assert.equal(reverse.edgeId, edge.edgeId);
      const neighbor = piece.neighbors.find((candidate) => candidate.piece === edge.neighborPiece);
      const reciprocal = set.pieces[edge.neighborPiece]?.neighbors.find(
        (candidate) => candidate.piece === piece.index,
      );
      assert.ok(neighbor);
      assert.ok(reciprocal);
      assert.ok(Math.abs(neighbor.offset.x + reciprocal.offset.x) < 1e-9);
      assert.ok(Math.abs(neighbor.offset.y + reciprocal.offset.y) < 1e-9);
    }
  }
  for (const [id, edgeOwners] of owners) {
    assert.equal(edgeOwners.length, id.startsWith("edge:") ? 2 : 1);
  }
});

test("custom paths flatten into Umkehr-compatible segments with edge IDs", () => {
  const set = piecesFromSolvedBoard(solvedBoard("square"), {
    redPathData: "M 0 0 L .2 -.1 C .35 -.5 .7 -.5 .8 -.1 L 1 0",
    bluePathData: "M 0 0 C .2 .2 .35 .4 .5 .4 C .65 .4 .8 .2 1 0",
  });
  const mask = maskForPiece(set.pieces[0] as Piece);
  assert.equal(mask[0]?.edgeId, undefined);
  assert.ok(mask.slice(1).every((segment) => typeof segment.edgeId === "string"));
  assert.ok(mask.some((segment) => segment.type === "Cubic"));
  assert.ok(mask.some((segment) => segment.type === "Line" && segment.edgeId !== undefined));
});

test("side length scales centers, commands, and tight bounds", () => {
  const board = solvedBoard("square");
  const base = piecesFromSolvedBoard(board, { sideLength: 10 });
  const doubled = piecesFromSolvedBoard(board, { sideLength: 20 });
  assert.equal(doubled.pieces[1]?.center.x, (base.pieces[1]?.center.x ?? 0) * 2);
  assert.equal(doubled.bounds.width, base.bounds.width * 2);
  assert.equal(doubled.bounds.height, base.bounds.height * 2);
  assert.equal(doubled.pieces[0]?.bounds.width, (base.pieces[0]?.bounds.width ?? 0) * 2);
});

test("piecesFromSolvedBoard rejects invalid boards and geometry options", () => {
  const board = solvedBoard("square");
  assert.throws(
    () => piecesFromSolvedBoard({ ...board, cells: [null] } as unknown as SolvedBoard),
    /dimensions|placements/,
  );
  assert.throws(
    () => piecesFromSolvedBoard({ ...board, cells: [{ tileType: 0, rotation: 0 }, ...board.cells.slice(1)] }),
    /matching edges/,
  );
  assert.throws(() => piecesFromSolvedBoard(board, { sideLength: 0 }), /positive finite/);
  assert.throws(
    () => piecesFromSolvedBoard(board, { redPathData: "M 0 0 Z" }),
    /not supported/,
  );
});
