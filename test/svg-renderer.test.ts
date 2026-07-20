import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import type { Board } from "../src/model/board.js";
import { orientedTile, ROTATIONS, TILE_TYPES } from "../src/model/tile.js";
import { nativePathLength } from "../src/svg/path.js";
import { renderBoardSvg } from "../src/svg/render-board.js";

function useCount(svg: string): number {
  return svg.match(/<use /g)?.length ?? 0;
}

test("one tile emits six uses and one source path", () => {
  const svg = renderBoardSvg({ width: 1, height: 1, cells: [{ tileType: 0, rotation: 0 }] });
  assert.equal(useCount(svg), 6);
  assert.equal(svg.match(/<path /g)?.length, 1);
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="/);
  assert.match(svg, /fill="none"/);
});

test("all oriented states emit edge metadata from the tile model", () => {
  for (const tileType of TILE_TYPES) {
    for (const rotation of ROTATIONS) {
      const tile = orientedTile(tileType, rotation);
      const svg = renderBoardSvg({ width: 1, height: 1, cells: [{ tileType, rotation }] });
      tile.edges.forEach((edge, direction) => {
        assert.match(
          svg,
          new RegExp(`data-cell-index="0" data-edge="${direction}" data-color="${edge.color}" data-sign="${edge.sign}"`),
        );
      });
    }
  }
});

test("an occupied shared edge is emitted once", () => {
  const valid = renderBoardSvg({
    width: 2,
    height: 1,
    cells: [{ tileType: 0, rotation: 0 }, { tileType: 2, rotation: 2 }],
  });
  assert.equal(useCount(valid), 11);

  const mismatched = renderBoardSvg({
    width: 2,
    height: 1,
    cells: [{ tileType: 0, rotation: 0 }, { tileType: 0, rotation: 0 }],
  });
  assert.equal(useCount(mismatched), 11);
  assert.match(mismatched, /data-cell-index="0" data-edge="0" data-color="red" data-sign="-1"/);
  assert.doesNotMatch(mismatched, /data-cell-index="1" data-edge="3"/);
});

test("empty and malformed cells are blank without collapsing board bounds", () => {
  const partial = renderBoardSvg({
    width: 2,
    height: 1,
    cells: [{ tileType: 0, rotation: 0 }, null],
  });
  assert.equal(useCount(partial), 6);

  const empty = renderBoardSvg({ width: 2, height: 1, cells: [null, null] });
  assert.equal(useCount(empty), 0);
  const viewBox = empty.match(/viewBox="([^"]+)"/)?.[1]?.split(" ").map(Number);
  assert.equal(viewBox?.length, 4);
  assert.ok((viewBox?.[2] ?? 0) > 2 * nativePathLength);

  const malformed = renderBoardSvg({
    width: 2,
    height: 1,
    cells: [{ tileType: 0, rotation: 0 }, { tileType: 9, rotation: 0 }],
  } as unknown as Board);
  assert.equal(useCount(malformed), 6);
});

test("invalid board dimensions and cell counts fail clearly", () => {
  assert.throws(() => renderBoardSvg({ width: 0, height: 1, cells: [] }), /positive integers/);
  assert.throws(() => renderBoardSvg({ width: 2, height: 2, cells: [] }), /cell count/);
});

test("serialization is deterministic and matches the canonical one-tile snapshot", () => {
  const board: Board = { width: 1, height: 1, cells: [{ tileType: 4, rotation: 2 }] };
  const first = renderBoardSvg(board);
  const second = renderBoardSvg(board);
  assert.equal(first, second);
  assert.equal(
    createHash("sha256").update(first).digest("hex"),
    "8f6f2adb981c5b455c3faaa24982aae0cc5d7169b9094aa5a3a14807dc5d18f3",
  );
});
