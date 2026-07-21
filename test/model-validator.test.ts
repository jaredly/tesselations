import assert from "node:assert/strict";
import test from "node:test";

import type { Board, Placement } from "../src/model/board.js";
import { edgesMatch } from "../src/model/edge.js";
import { DIRECTIONS, coordinates, neighborIndex, opposite } from "../src/model/hex-grid.js";
import { ORIENTED_TILES, ROTATIONS, TILE_TYPES, orientedTile } from "../src/model/tile.js";
import { validateBoard } from "../src/validate/validate-board.js";

function motifBoard(width: number, height: number): Board {
  const motif: readonly (readonly Placement[])[] = [
    [{ tileType: 0, rotation: 0 }, { tileType: 7, rotation: 3 }],
    [{ tileType: 2, rotation: 2 }, { tileType: 5, rotation: 5 }],
  ];
  return {
    width,
    height,
    cells: Array.from({ length: width * height }, (_, index) => {
      const [q, r] = coordinates(width, index);
      const qParity = ((q % 2) + 2) % 2;
      const rParity = ((r % 2) + 2) % 2;
      return motif[qParity]?.[rParity] ?? null;
    }),
  };
}

test("catalog contains the generated 48 oriented states", () => {
  assert.equal(ORIENTED_TILES.length, 48);
  for (const tileType of TILE_TYPES) {
    for (const rotation of ROTATIONS) {
      const tile = orientedTile(tileType, rotation);
      assert.equal(tile.stateId, tileType * 6 + rotation);
      assert.equal(tile.edges.filter((edge) => edge.color === "red").length, 3);
      assert.equal(tile.edges.filter((edge) => edge.color === "blue").length, 3);
    }
    assert.deepEqual(orientedTile(tileType, 0).edges, orientedTile(tileType, 0).edges);
  }
});

test("edge matching is symmetric for all oriented edges", () => {
  for (const a of ORIENTED_TILES) {
    for (const b of ORIENTED_TILES) {
      for (const direction of DIRECTIONS) {
        const reverse = opposite(direction);
        assert.equal(
          edgesMatch(a.edges[direction], b.edges[reverse]),
          edgesMatch(b.edges[reverse], a.edges[direction]),
        );
      }
    }
  }
});

test("axial neighbors are reciprocal in all six directions", () => {
  const center = 4;
  for (const direction of DIRECTIONS) {
    const neighbor = neighborIndex(3, 3, center, direction);
    assert.notEqual(neighbor, null);
    assert.equal(neighborIndex(3, 3, neighbor as number, opposite(direction)), center);
  }
  assert.equal(neighborIndex(3, 3, 0, 3), null);
  assert.equal(neighborIndex(3, 3, 0, 4), null);
  assert.equal(neighborIndex(3, 3, 0, 5), null);
});

test("periodic motif validates on finite crops", () => {
  for (const [width, height] of [[2, 2], [4, 4], [8, 6]]) {
    const result = validateBoard(motifBoard(width ?? 0, height ?? 0), { requireComplete: true });
    assert.equal(result.valid, true, JSON.stringify(result.issues));
    assert.equal(result.complete, true);
  }
});

test("validator localizes malformed and incompatible placements", () => {
  const valid = motifBoard(4, 4);
  const cells = [...valid.cells];
  cells[5] = { tileType: 0, rotation: 1 };
  const invalid = validateBoard({ ...valid, cells }, { requireComplete: true });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.issues.some((issue) => issue.kind === "edge-mismatch"));

  const malformedCells = [...valid.cells] as unknown[];
  malformedCells[0] = { tileType: 9, rotation: 0 };
  const malformed = validateBoard({ ...valid, cells: malformedCells } as unknown as Board);
  assert.ok(malformed.issues.some((issue) => issue.kind === "invalid-placement" && issue.index === 0));
});

test("validator handles partial, singleton, and malformed dimensions", () => {
  assert.deepEqual(validateBoard({ width: 1, height: 1, cells: [{ tileType: 4, rotation: 2 }] }), {
    valid: true,
    complete: true,
    issues: [],
  });
  const partial = validateBoard({ width: 1, height: 1, cells: [null] });
  assert.equal(partial.valid, true);
  assert.equal(partial.complete, false);
  assert.equal(validateBoard({ width: 1, height: 1, cells: [null] }, { requireComplete: true }).valid, false);

  for (const board of [
    { width: 0, height: 1, cells: [] },
    { width: -1, height: 1, cells: [] },
    { width: 1.5, height: 1, cells: [] },
    { width: 2, height: 2, cells: [] },
  ]) {
    assert.equal(validateBoard(board).issues[0]?.kind, "invalid-dimensions");
  }
});
