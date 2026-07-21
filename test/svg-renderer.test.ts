import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import type { Board } from "../src/model/board.js";
import { boardTopology } from "../src/model/board-topology.js";
import { orientedTile, ROTATIONS, TILE_TYPES } from "../src/model/tile.js";
import { RHOMBUS_SYSTEM, SQUARE_SYSTEM } from "../src/model/tile.js";
import { colors } from "../src/svg/colors.js";
import { fundamentalPath, nativePathLength } from "../src/svg/path.js";
import { renderBoardSvg } from "../src/svg/render-board.js";

function useCount(svg: string): number {
  return svg.match(/<use /g)?.length ?? 0;
}

function fillCount(svg: string): number {
  return svg.match(/<path data-tile-fill="true"/g)?.length ?? 0;
}

function fillStart(svg: string, index: number): readonly [number, number] {
  const match = svg.match(new RegExp(`data-cell-index="${index}"[^>]+ d="M ([^, ]+),([^ ]+)`));
  assert.notEqual(match, null);
  return [Number(match?.[1]), Number(match?.[2])];
}

test("one tile emits one closed fill, six uses, and one source path", () => {
  const svg = renderBoardSvg({ width: 1, height: 1, cells: [{ tileType: 0, rotation: 0 }] });
  assert.equal(useCount(svg), 6);
  assert.equal(fillCount(svg), 1);
  assert.equal(svg.match(/<path /g)?.length, 2);
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="/);
  assert.match(svg, /fill="none"/);
  assert.match(svg, /stroke-width="0\.35"/);
  assert.equal(svg.match(/stroke="#000000"/g)?.length, 6);
  assert.doesNotMatch(svg, /stroke="#(?:d32f2f|1976d2)"/);
  assert.match(
    svg,
    new RegExp(`<path data-tile-fill="true" data-cell-index="0" data-tile-type="0" data-rotation="0" d="M [^"]+ Z" fill="#${colors[0]}" fill-rule="nonzero"\\/>`),
  );
});

test("colored borders are an explicit renderer option", () => {
  const svg = renderBoardSvg(
    { width: 1, height: 1, cells: [{ tileType: 0, rotation: 0 }] },
    { colorBorders: true },
  );
  assert.match(svg, /stroke="#d32f2f"/);
  assert.match(svg, /stroke="#1976d2"/);
  assert.doesNotMatch(svg, /stroke="#000000"/);
  assert.match(svg, /stroke-width="0\.35"/);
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
      assert.match(
        svg,
        new RegExp(`data-tile-type="${tileType}" data-rotation="${rotation}" d="[^"]+" fill="#${colors[tileType]}"`),
      );
    }
  }
});

test("tile colors use the first eight palette entries independent of rotation", () => {
  for (const tileType of TILE_TYPES) {
    const fills = ROTATIONS.map((rotation) => {
      const svg = renderBoardSvg({ width: 1, height: 1, cells: [{ tileType, rotation }] });
      return svg.match(/data-tile-fill="true"[^>]+ fill="(#[0-9a-f]+)"/)?.[1];
    });
    assert.deepEqual(fills, ROTATIONS.map(() => `#${colors[tileType]}`));
  }

  const board: Board = {
    width: 8,
    height: 1,
    cells: TILE_TYPES.map((tileType) => ({ tileType, rotation: 0 })),
  };
  const svg = renderBoardSvg(board);
  assert.equal(fillCount(svg), 8);
  assert.doesNotMatch(svg, new RegExp(`fill="#(?:${colors.slice(8).join("|")})"`));
});

test("all fills are painted before all outlines", () => {
  const svg = renderBoardSvg({
    width: 2,
    height: 1,
    cells: [{ tileType: 0, rotation: 0 }, { tileType: 2, rotation: 2 }],
  });
  assert.equal(fillCount(svg), 2);
  assert.ok(svg.lastIndexOf("data-tile-fill=\"true\"") < svg.indexOf("<use "));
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
  assert.equal(fillCount(partial), 1);

  const empty = renderBoardSvg({ width: 2, height: 1, cells: [null, null] });
  assert.equal(useCount(empty), 0);
  assert.equal(fillCount(empty), 0);
  const viewBox = empty.match(/viewBox="([^"]+)"/)?.[1]?.split(" ").map(Number);
  assert.equal(viewBox?.length, 4);
  assert.ok((viewBox?.[2] ?? 0) > 2 * nativePathLength);

  const malformed = renderBoardSvg({
    width: 2,
    height: 1,
    cells: [{ tileType: 0, rotation: 0 }, { tileType: 9, rotation: 0 }],
  } as unknown as Board);
  assert.equal(useCount(malformed), 6);
  assert.equal(fillCount(malformed), 1);
});

test("valid and mismatched neighbors each emit two natural fills and eleven outlines", () => {
  const valid = renderBoardSvg({
    width: 2,
    height: 1,
    cells: [{ tileType: 0, rotation: 0 }, { tileType: 2, rotation: 2 }],
  });
  assert.equal(fillCount(valid), 2);
  assert.equal(useCount(valid), 11);

  const mismatched = renderBoardSvg({
    width: 2,
    height: 1,
    cells: [{ tileType: 0, rotation: 0 }, { tileType: 0, rotation: 0 }],
  });
  assert.equal(fillCount(mismatched), 2);
  assert.equal(useCount(mismatched), 11);
  assert.match(mismatched, /data-cell-index="1" data-tile-type="0"/);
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
    "189b4ea7a58634ee2c2ad41291429135d99c6bac8f404fe9cd643a699aa3938c",
  );
});

test("custom path data drives definitions and fill contours", () => {
  const board: Board = { width: 1, height: 1, cells: [{ tileType: 0, rotation: 0 }] };
  const defaultSvg = renderBoardSvg(board);
  const customSvg = renderBoardSvg(board, {
    pathData: "M 0 0 C .2 -.4 .8 -.4 1 0",
  });

  const defaultDefinition = defaultSvg.match(/<path id="tessellations-edge-path" d="([^"]+)"/)?.[1];
  const customDefinition = customSvg.match(/<path id="tessellations-edge-path" d="([^"]+)"/)?.[1];
  const defaultFill = defaultSvg.match(/data-tile-fill="true"[^>]+ d="([^"]+)"/)?.[1];
  const customFill = customSvg.match(/data-tile-fill="true"[^>]+ d="([^"]+)"/)?.[1];
  assert.notEqual(customDefinition, defaultDefinition);
  assert.notEqual(customFill, defaultFill);
  assert.match(customDefinition ?? "", /^M -0\.20248701,-7\.888353 C /);
});

test("custom path bounds expand the viewBox for large excursions", () => {
  const board: Board = { width: 1, height: 1, cells: [{ tileType: 0, rotation: 0 }] };
  const baseline = renderBoardSvg(board, { pathData: "M 0 0 L 1 0" });
  const tall = renderBoardSvg(board, { pathData: "M 0 0 C .25 -3 .75 -3 1 0" });
  const baselineViewBox = baseline.match(/viewBox="([^"]+)"/)?.[1]?.split(" ").map(Number);
  const tallViewBox = tall.match(/viewBox="([^"]+)"/)?.[1]?.split(" ").map(Number);
  assert.equal(baselineViewBox?.length, 4);
  assert.equal(tallViewBox?.length, 4);
  assert.ok((tallViewBox?.[2] ?? 0) > (baselineViewBox?.[2] ?? Infinity));
  assert.ok((tallViewBox?.[3] ?? 0) > (baselineViewBox?.[3] ?? Infinity));
});

test("custom paths retain edge variants and shared-edge ownership", () => {
  const svg = renderBoardSvg({
    width: 2,
    height: 1,
    cells: [{ tileType: 0, rotation: 0 }, { tileType: 2, rotation: 2 }],
  }, { pathData: "M 0 0 Q .5 -.5 1 0" });
  assert.equal(useCount(svg), 11);
  assert.match(svg, /data-color="red" data-sign="-1"/);
  assert.match(svg, /data-color="blue" data-sign="1"/);
  assert.doesNotMatch(svg, /data-cell-index="1" data-edge="3"/);
});

test("custom rendering is deterministic and rejects malformed path data", () => {
  const board: Board = { width: 1, height: 1, cells: [{ tileType: 4, rotation: 2 }] };
  const options = { pathData: "M 0 0 C .3 -.2 .7 .2 1 0" } as const;
  assert.equal(renderBoardSvg(board, options), renderBoardSvg(board, options));
  assert.throws(() => renderBoardSvg(board, { pathData: "M 0 0 Z" }), /not supported/);
  assert.throws(() => renderBoardSvg(board, { bluePathData: "M 0 0 Z" }), /not supported/);
});

test("explicit blue path data uses separate definitions without a second reflection", () => {
  const board: Board = { width: 1, height: 1, cells: [{ tileType: 0, rotation: 0 }] };
  const svg = renderBoardSvg(board, {
    pathData: "M 0 0 L .5 -.25 L 1 0",
    bluePathData: "M 0 0 L .5 .75 L 1 0",
  });

  assert.match(svg, /<path id="tessellations-edge-path-red" d="M [^"]+ L [^"]+"\/>/);
  assert.match(svg, /<path id="tessellations-edge-path-blue" d="M [^"]+ L [^"]+"\/>/);
  assert.match(svg, /href="#tessellations-edge-path-red"[^>]+data-color="red"/);
  assert.match(svg, /href="#tessellations-edge-path-blue"[^>]+data-color="blue"/);
  assert.doesNotMatch(svg, /<path id="tessellations-edge-path" /);

  const blueDefinition = svg.match(/id="tessellations-edge-path-blue" d="([^"]+)"/)?.[1];
  assert.match(blueDefinition ?? "", /L 6\.209609495,-?\d+/);
  const blueMidpointY = Number(blueDefinition?.match(/L [^,]+,([^ ]+)/)?.[1]);
  assert.ok(blueMidpointY > -7.888353);
});

test("explicit blue geometry drives fill contours and viewBox bounds", () => {
  const board: Board = { width: 1, height: 1, cells: [{ tileType: 0, rotation: 0 }] };
  const baseline = renderBoardSvg(board, {
    pathData: "M 0 0 L 1 0",
    bluePathData: "M 0 0 L 1 0",
  });
  const tallBlue = renderBoardSvg(board, {
    pathData: "M 0 0 L 1 0",
    bluePathData: "M 0 0 C .25 3 .75 3 1 0",
  });
  const baselineFill = baseline.match(/data-tile-fill="true"[^>]+ d="([^"]+)"/)?.[1];
  const tallFill = tallBlue.match(/data-tile-fill="true"[^>]+ d="([^"]+)"/)?.[1];
  const baselineViewBox = baseline.match(/viewBox="([^"]+)"/)?.[1]?.split(" ").map(Number);
  const tallViewBox = tallBlue.match(/viewBox="([^"]+)"/)?.[1]?.split(" ").map(Number);
  assert.notEqual(tallFill, baselineFill);
  assert.ok((tallViewBox?.[2] ?? 0) > (baselineViewBox?.[2] ?? Infinity));
  assert.ok((tallViewBox?.[3] ?? 0) > (baselineViewBox?.[3] ?? Infinity));
});

test("explicit blue works without custom red and remains deterministic for square boards", () => {
  const board: Board = {
    shape: "square",
    width: 1,
    height: 1,
    cells: [{ tileType: 0, rotation: 0 }],
  };
  const options = { bluePathData: "M 0 0 C .2 .6 .8 .6 1 0" } as const;
  const first = renderBoardSvg(board, options);
  assert.equal(first, renderBoardSvg(board, options));
  assert.match(first, new RegExp(`<path id="tessellations-edge-path-red" d="${fundamentalPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"/>`));
  assert.match(first, /href="#tessellations-edge-path-blue"[^>]+data-color="blue"/);
});

test("one square tile emits a four-sided fill and four outlines", () => {
  const svg = renderBoardSvg({
    shape: "square",
    width: 1,
    height: 1,
    cells: [{ tileType: 0, rotation: 0 }],
  });
  assert.equal(useCount(svg), 4);
  assert.equal(fillCount(svg), 1);
  assert.match(svg, /data-tile-type="0" data-rotation="0"/);
  for (const direction of SQUARE_SYSTEM.directions) {
    assert.match(svg, new RegExp(`data-edge="${direction}"`));
  }
});

test("all square states render catalog metadata and first-four fill colors", () => {
  for (const tileType of SQUARE_SYSTEM.tileTypes) {
    for (const rotation of SQUARE_SYSTEM.rotations) {
      const tile = SQUARE_SYSTEM.orientedTile(tileType, rotation);
      const svg = renderBoardSvg({
        shape: "square",
        width: 1,
        height: 1,
        cells: [{ tileType, rotation }],
      });
      tile.edges.forEach((edge, direction) => {
        assert.match(
          svg,
          new RegExp(`data-edge="${direction}" data-color="${edge.color}" data-sign="${edge.sign}"`),
        );
      });
      assert.match(svg, new RegExp(`fill="#${colors[tileType]}"`));
    }
  }
});

test("adjacent square cells share one outline with lower-index ownership", () => {
  const svg = renderBoardSvg({
    shape: "square",
    width: 2,
    height: 1,
    cells: [{ tileType: 0, rotation: 0 }, { tileType: 0, rotation: 0 }],
  });
  assert.equal(fillCount(svg), 2);
  assert.equal(useCount(svg), 7);
  assert.match(svg, /data-cell-index="0" data-edge="1"/);
  assert.doesNotMatch(svg, /data-cell-index="1" data-edge="3"/);
});

test("square custom paths drive fills and expand square bounds", () => {
  const board: Board = {
    shape: "square",
    width: 1,
    height: 1,
    cells: [{ tileType: 3, rotation: 2 }],
  };
  const baseline = renderBoardSvg(board, { pathData: "M 0 0 L 1 0" });
  const tall = renderBoardSvg(board, { pathData: "M 0 0 C .25 -3 .75 -3 1 0" });
  assert.notEqual(
    baseline.match(/data-tile-fill="true"[^>]+ d="([^"]+)"/)?.[1],
    tall.match(/data-tile-fill="true"[^>]+ d="([^"]+)"/)?.[1],
  );
  const baselineViewBox = baseline.match(/viewBox="([^"]+)"/)?.[1]?.split(" ").map(Number);
  const tallViewBox = tall.match(/viewBox="([^"]+)"/)?.[1]?.split(" ").map(Number);
  assert.ok((tallViewBox?.[2] ?? 0) > (baselineViewBox?.[2] ?? Infinity));
  assert.ok((tallViewBox?.[3] ?? 0) > (baselineViewBox?.[3] ?? Infinity));
});

test("all rhombus states render four edges with first-two fill colors", () => {
  for (const tileType of RHOMBUS_SYSTEM.tileTypes) {
    for (const rotation of RHOMBUS_SYSTEM.rotations) {
      const tile = RHOMBUS_SYSTEM.orientedTile(tileType, rotation);
      const svg = renderBoardSvg({
        shape: "rhombus",
        rhombusAngleDegrees: 68,
        width: 1,
        height: 1,
        cells: [{ tileType, rotation }],
      });
      assert.equal(fillCount(svg), 1);
      assert.equal(useCount(svg), 4);
      tile.edges.forEach((edge, direction) => {
        assert.match(svg, new RegExp(`data-edge="${direction}" data-color="${edge.color}" data-sign="${edge.sign}"`));
      });
      assert.match(svg, new RegExp(`fill="#${colors[tileType]}"`));
    }
  }
});

test("rhombus neighbors share one outline across acute and obtuse layouts", () => {
  for (const angle of [32.5, 90, 137]) {
    const svg = renderBoardSvg({
      shape: "rhombus",
      rhombusAngleDegrees: angle,
      width: 2,
      height: 1,
      cells: [{ tileType: 0, rotation: 0 }, { tileType: 1, rotation: 1 }],
    });
    assert.equal(fillCount(svg), 2);
    assert.equal(useCount(svg), 7);
    assert.match(svg, /data-cell-index="0" data-edge="1"/);
    assert.doesNotMatch(svg, /data-cell-index="1" data-edge="3"/);
    const viewBox = svg.match(/viewBox="([^"]+)"/)?.[1]?.split(" ").map(Number);
    assert.ok(viewBox?.every(Number.isFinite));
  }
});

test("rhombus angle and custom paths change finite view-box geometry", () => {
  const board = (angle: number): Board => ({
    shape: "rhombus",
    rhombusAngleDegrees: angle,
    width: 2,
    height: 2,
    cells: [
      { tileType: 0, rotation: 0 }, { tileType: 1, rotation: 1 },
      { tileType: 1, rotation: 1 }, { tileType: 0, rotation: 0 },
    ],
  });
  const acute = renderBoardSvg(board(40), { pathData: "M 0 0 L 1 0" });
  const obtuse = renderBoardSvg(board(130), { pathData: "M 0 0 L 1 0" });
  const tall = renderBoardSvg(board(40), { pathData: "M 0 0 C .25 -3 .75 -3 1 0" });
  const values = (svg: string): number[] => svg.match(/viewBox="([^"]+)"/)?.[1]?.split(" ").map(Number) ?? [];
  assert.notDeepEqual(values(acute), values(obtuse));
  assert.ok(values(tall)[3] as number > (values(acute)[3] as number));
  assert.ok(values(tall).every(Number.isFinite));
  assert.throws(
    () => renderBoardSvg({ ...board(40), rhombusAngleDegrees: 180 }),
    /strictly between 0 and 180/,
  );
});

test("hex rendering alternates column height without cumulative shear", () => {
  const cells = Array.from({ length: 9 }, () => ({ tileType: 0, rotation: 0 }));
  const svg = renderBoardSvg({ width: 3, height: 3, cells }, { pathData: "M 0 0 L 1 0" });
  const first = fillStart(svg, 0);
  const second = fillStart(svg, 1);
  const third = fillStart(svg, 2);
  assert.ok(Math.abs(first[1] - third[1]) < 1e-9);
  assert.ok(Math.abs(second[1] - first[1] - Math.sqrt(3) * nativePathLength / 2) < 1e-9);
});

test("rhombus rendering keeps acute and obtuse row shear bounded", () => {
  for (const angle of [35, 90, 145]) {
    const cells = Array.from({ length: 10 }, () => ({ tileType: 0, rotation: 0 }));
    const svg = renderBoardSvg({
      shape: "rhombus",
      rhombusAngleDegrees: angle,
      width: 1,
      height: 10,
      cells,
    }, { pathData: "M 0 0 L 1 0" });
    const starts = cells.map((_, index) => fillStart(svg, index)[0]);
    assert.ok(Math.max(...starts) - Math.min(...starts) <= nativePathLength + 1e-9);
    if (angle === 90) {
      assert.ok(Math.max(...starts) - Math.min(...starts) < 1e-9);
    }
  }
});

test("rhombus shared-outline ownership follows staggered cross-row topology", () => {
  const width = 4;
  const height = 5;
  const angle = 35;
  const cells = Array.from({ length: width * height }, () => ({ tileType: 0, rotation: 0 }));
  const svg = renderBoardSvg({
    shape: "rhombus",
    rhombusAngleDegrees: angle,
    width,
    height,
    cells,
  });
  const topology = boardTopology("rhombus", angle);
  let sharedEdges = 0;
  for (let index = 0; index < cells.length; index += 1) {
    for (const direction of RHOMBUS_SYSTEM.forwardDirections) {
      if (topology.neighborIndex(width, height, index, direction) !== null) {
        sharedEdges += 1;
      }
    }
  }
  assert.equal(useCount(svg), cells.length * 4 - sharedEdges);
});
