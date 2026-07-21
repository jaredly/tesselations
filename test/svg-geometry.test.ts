import assert from "node:assert/strict";
import test from "node:test";

import { DIRECTIONS, type Direction } from "../src/model/hex-grid.js";
import { orientedTile, ROTATIONS, TILE_TYPES } from "../src/model/tile.js";
import { RHOMBUS_SYSTEM, SQUARE_SYSTEM } from "../src/model/tile.js";
import type { SquareDirection } from "../src/model/square-grid.js";
import {
  cellCenter,
  edgeEndpoints,
  edgePathPlacementTransform,
  edgePathTransform,
  rhombusCellCenter,
  rhombusEdgeEndpoints,
  rhombusVertices,
  squareCellCenter,
  squareEdgeEndpoints,
  squareVertices,
  transformBounds,
  transformOpenPath,
  transformPoint,
} from "../src/svg/geometry.js";
import {
  fundamentalOpenPath,
  fundamentalPathBounds,
  nativePathLength,
  pathEnd,
  p0,
  p1,
  reverseOpenPath,
  serializeClosedPath,
  serializeOpenPath,
} from "../src/svg/path.js";

const EPSILON = 1e-9;

function close(actual: number, expected: number): void {
  assert.ok(Math.abs(actual - expected) <= EPSILON, `${actual} != ${expected}`);
}

function pointClose(actual: { readonly x: number; readonly y: number }, expected: { readonly x: number; readonly y: number }): void {
  close(actual.x, expected.x);
  close(actual.y, expected.y);
}

test("path endpoint and conservative bounds agree with the source commands", () => {
  assert.deepEqual(p0, { x: -0.20248701, y: -7.888353 });
  assert.deepEqual(p1, { x: 12.621706, y: -7.888353 });
  close(nativePathLength, p1.x - p0.x);
  const explicitPoints = [
    [-0.20248701, -7.888353], [3.0053696, -8.2234347],
    [6.574241, -10.352643], [6.3590275, -14.768381],
    [7.344127, -15.574222], [8.1075242, -15.204665],
    [8.9581849, -10.170702], [5.3273362, -7.0966005],
    [5.4503807, -4.9426271], [7.7000922, -6.4771975],
    [9.860729, -7.9637461], [12.621706, -7.888353],
  ];
  for (const [x, y] of explicitPoints) {
    assert.ok((x ?? Infinity) >= fundamentalPathBounds.minX - EPSILON && (x ?? -Infinity) <= fundamentalPathBounds.maxX + EPSILON);
    assert.ok((y ?? Infinity) >= fundamentalPathBounds.minY - EPSILON && (y ?? -Infinity) <= fundamentalPathBounds.maxY + EPSILON);
  }
});

test("structured path serializes deterministically and reverses without changing geometry", () => {
  assert.equal(fundamentalOpenPath.start, p0);
  assert.equal(pathEnd(fundamentalOpenPath), p1);
  assert.match(serializeOpenPath(fundamentalOpenPath), /^M -0\.20248701,-7\.888353 C /);

  const reversed = reverseOpenPath(fundamentalOpenPath);
  assert.equal(reversed.start, p1);
  assert.equal(pathEnd(reversed), p0);
  assert.deepEqual(reverseOpenPath(reversed), fundamentalOpenPath);

  const originalFinal = fundamentalOpenPath.commands.at(-1);
  const reversedFirst = reversed.commands[0];
  assert.equal(originalFinal?.kind, "cubic");
  assert.equal(reversedFirst?.kind, "cubic");
  if (originalFinal?.kind === "cubic" && reversedFirst?.kind === "cubic") {
    assert.equal(reversedFirst.control1, originalFinal.control2);
    assert.equal(reversedFirst.control2, originalFinal.control1);
    assert.deepEqual(reversedFirst.end, { x: 5.4503807, y: -4.9426271 });
  }

  assert.equal(serializeOpenPath(fundamentalOpenPath), serializeOpenPath(fundamentalOpenPath));
  assert.match(serializeClosedPath([fundamentalOpenPath]), / Z$/);
  assert.throws(() => serializeClosedPath([]), /at least one segment/);
});

test("structured path transforms every point", () => {
  const matrix = edgePathTransform({ x: 15, y: -4 }, { x: 30, y: 9 }, "red", 1);
  const transformed = transformOpenPath(fundamentalOpenPath, matrix);
  pointClose(transformed.start, transformPoint(matrix, fundamentalOpenPath.start));
  assert.equal(transformed.commands.length, fundamentalOpenPath.commands.length);

  for (let index = 0; index < transformed.commands.length; index += 1) {
    const source = fundamentalOpenPath.commands[index];
    const actual = transformed.commands[index];
    assert.notEqual(source, undefined);
    assert.notEqual(actual, undefined);
    if (source === undefined || actual === undefined) {
      continue;
    }
    pointClose(actual.end, transformPoint(matrix, source.end));
    assert.equal(actual.kind, source.kind);
    if (source.kind === "cubic" && actual.kind === "cubic") {
      pointClose(actual.control1, transformPoint(matrix, source.control1));
      pointClose(actual.control2, transformPoint(matrix, source.control2));
    }
  }
});

test("hex edges bisect the six axial neighbor center vectors", () => {
  const deltas: readonly (readonly [number, number])[] = [
    [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1],
  ];
  const origin = cellCenter(0, 0);
  for (let direction = 0; direction < 6; direction += 1) {
    const delta = deltas[direction];
    assert.notEqual(delta, undefined);
    const neighbor = cellCenter(delta?.[0] ?? 0, delta?.[1] ?? 0);
    const [start, end] = edgeEndpoints(origin, direction as Direction);
    pointClose(
      { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
      { x: neighbor.x / 2, y: neighbor.y / 2 },
    );
  }
});

test("edge transforms map the baseline endpoints for both signs", () => {
  const start = { x: 15, y: -4 };
  const end = { x: 30, y: 9 };
  for (const color of ["red", "blue"] as const) {
    const forward = edgePathTransform(start, end, color, 1);
    pointClose(transformPoint(forward, p0), start);
    pointClose(transformPoint(forward, p1), end);

    const reverse = edgePathTransform(start, end, color, -1);
    pointClose(transformPoint(reverse, p0), end);
    pointClose(transformPoint(reverse, p1), start);
  }
});

test("blue reflection is applied in native coordinates before edge mapping", () => {
  const start = { x: 3, y: 5 };
  const end = { x: 3 + nativePathLength, y: 5 };
  const nativePoint = { x: 2, y: 4 };
  const red = transformPoint(edgePathTransform(start, end, "red", 1), nativePoint);
  const blue = transformPoint(edgePathTransform(start, end, "blue", 1), nativePoint);
  const expectedX = start.x + nativePoint.x - p0.x;
  const baselineOffset = nativePoint.y - p0.y;
  pointClose(red, { x: expectedX, y: start.y + baselineOffset });
  pointClose(blue, { x: expectedX, y: start.y - baselineOffset });

  const reversedBlue = transformPoint(edgePathTransform(start, end, "blue", -1), nativePoint);
  pointClose(reversedBlue, {
    x: start.x + p1.x - nativePoint.x,
    y: start.y + baselineOffset,
  });
});

test("sign-only edge placement preserves authored perpendicular orientation", () => {
  const start = { x: 3, y: 5 };
  const end = { x: 3 + nativePathLength, y: 5 };
  const nativePoint = { x: 2, y: 4 };
  const expectedX = start.x + nativePoint.x - p0.x;
  const baselineOffset = nativePoint.y - p0.y;

  const forward = edgePathPlacementTransform(start, end, 1);
  pointClose(transformPoint(forward, p0), start);
  pointClose(transformPoint(forward, p1), end);
  pointClose(transformPoint(forward, nativePoint), {
    x: expectedX,
    y: start.y + baselineOffset,
  });

  const reverse = edgePathPlacementTransform(start, end, -1);
  pointClose(transformPoint(reverse, p0), end);
  pointClose(transformPoint(reverse, p1), start);
  pointClose(transformPoint(reverse, nativePoint), {
    x: start.x + p1.x - nativePoint.x,
    y: start.y - baselineOffset,
  });
});

test("transformed bounds contain every transformed source corner", () => {
  const matrix = edgePathTransform({ x: -8, y: 2 }, { x: 4, y: 20 }, "blue", -1);
  const transformed = transformBounds(fundamentalPathBounds, matrix);
  const corners = [
    { x: fundamentalPathBounds.minX, y: fundamentalPathBounds.minY },
    { x: fundamentalPathBounds.maxX, y: fundamentalPathBounds.minY },
    { x: fundamentalPathBounds.maxX, y: fundamentalPathBounds.maxY },
    { x: fundamentalPathBounds.minX, y: fundamentalPathBounds.maxY },
  ];
  for (const corner of corners) {
    const point = transformPoint(matrix, corner);
    assert.ok(point.x >= transformed.minX - EPSILON && point.x <= transformed.maxX + EPSILON);
    assert.ok(point.y >= transformed.minY - EPSILON && point.y <= transformed.maxY + EPSILON);
  }
});

test("matching neighbors produce the same physical path transform", () => {
  const sourceLabel = orientedTile(0, 0).edges[0];
  const neighborLabel = orientedTile(2, 2).edges[3];
  const sourceMatrix = edgePathTransform(
    ...edgeEndpoints(cellCenter(0, 0), 0),
    sourceLabel.color,
    sourceLabel.sign,
  );
  const neighborMatrix = edgePathTransform(
    ...edgeEndpoints(cellCenter(1, 0), 3),
    neighborLabel.color,
    neighborLabel.sign,
  );
  for (const key of ["a", "b", "c", "d", "e", "f"] as const) {
    close(sourceMatrix[key], neighborMatrix[key]);
  }
});

test("all oriented tile contours traverse six continuous transformed sides", () => {
  const center = cellCenter(0, 0);
  const reversedFundamental = reverseOpenPath(fundamentalOpenPath);

  for (const tileType of TILE_TYPES) {
    for (const rotation of ROTATIONS) {
      const tile = orientedTile(tileType, rotation);
      const sides = DIRECTIONS.map((direction) => {
        const label = tile.edges[direction];
        const [start, end] = edgeEndpoints(center, direction);
        const matrix = edgePathTransform(start, end, label.color, label.sign);
        const source = label.sign === -1 ? reversedFundamental : fundamentalOpenPath;
        const transformed = transformOpenPath(source, matrix);
        pointClose(transformed.start, start);
        pointClose(pathEnd(transformed), end);
        return transformed;
      });

      for (const direction of DIRECTIONS) {
        const side = sides[direction];
        const next = sides[(direction + 1) % 6];
        assert.notEqual(side, undefined);
        assert.notEqual(next, undefined);
        if (side !== undefined && next !== undefined) {
          pointClose(pathEnd(side), next.start);
        }
      }
    }
  }
});

test("square edges bisect the four orthogonal neighbor center vectors", () => {
  const deltas: readonly (readonly [number, number])[] = [
    [0, -1], [1, 0], [0, 1], [-1, 0],
  ];
  assert.equal(squareVertices().length, 4);
  const origin = squareCellCenter(0, 0);
  for (let direction = 0; direction < 4; direction += 1) {
    const delta = deltas[direction];
    assert.notEqual(delta, undefined);
    const neighbor = squareCellCenter(delta?.[0] ?? 0, delta?.[1] ?? 0);
    const [start, end] = squareEdgeEndpoints(origin, direction as SquareDirection);
    pointClose(
      { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
      { x: neighbor.x / 2, y: neighbor.y / 2 },
    );
  }
});

test("all square tile contours traverse four continuous transformed sides", () => {
  const center = squareCellCenter(0, 0);
  const reversedFundamental = reverseOpenPath(fundamentalOpenPath);
  for (const tileType of SQUARE_SYSTEM.tileTypes) {
    for (const rotation of SQUARE_SYSTEM.rotations) {
      const tile = SQUARE_SYSTEM.orientedTile(tileType, rotation);
      const sides = SQUARE_SYSTEM.directions.map((direction) => {
        const label = tile.edges[direction];
        assert.notEqual(label, undefined);
        const [start, end] = squareEdgeEndpoints(center, direction as SquareDirection);
        const matrix = edgePathTransform(start, end, label?.color ?? "red", label?.sign ?? 1);
        const source = label?.sign === -1 ? reversedFundamental : fundamentalOpenPath;
        const transformed = transformOpenPath(source, matrix);
        pointClose(transformed.start, start);
        pointClose(pathEnd(transformed), end);
        return transformed;
      });
      for (const direction of SQUARE_SYSTEM.directions) {
        const side = sides[direction];
        const next = sides[(direction + 1) % 4];
        assert.notEqual(side, undefined);
        assert.notEqual(next, undefined);
        if (side !== undefined && next !== undefined) {
          pointClose(pathEnd(side), next.start);
        }
      }
    }
  }
});

test("rhombus geometry uses equal sides and the selected lattice angle", () => {
  for (const angle of [25, 60, 90, 127.5]) {
    const vertices = rhombusVertices(angle);
    assert.equal(vertices.length, 4);
    const lengths = vertices.map((vertex, index) => {
      const next = vertices[(index + 1) % vertices.length];
      return Math.hypot((next?.x ?? 0) - vertex.x, (next?.y ?? 0) - vertex.y);
    });
    for (const length of lengths) {
      close(length, nativePathLength);
    }
    const q = rhombusCellCenter(1, 0, angle);
    const r = rhombusCellCenter(0, 1, angle);
    close(q.x, nativePathLength);
    close(q.y, 0);
    close(Math.hypot(r.x, r.y), nativePathLength);
    close(Math.atan2(r.y, r.x) * 180 / Math.PI, angle);
  }

  const rhombusSquare = rhombusVertices(90);
  const square = squareVertices();
  rhombusSquare.forEach((point, index) => pointClose(point, square[index] ?? point));
});

test("rhombus edges bisect skewed neighbor center vectors", () => {
  const deltas: readonly (readonly [number, number])[] = [
    [0, -1], [1, 0], [0, 1], [-1, 0],
  ];
  for (const angle of [33, 90, 141]) {
    const origin = rhombusCellCenter(0, 0, angle);
    for (let direction = 0; direction < 4; direction += 1) {
      const delta = deltas[direction];
      const neighbor = rhombusCellCenter(delta?.[0] ?? 0, delta?.[1] ?? 0, angle);
      const [start, end] = rhombusEdgeEndpoints(origin, direction as SquareDirection, angle);
      pointClose(
        { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
        { x: neighbor.x / 2, y: neighbor.y / 2 },
      );
    }
  }
});

test("matching rhombus neighbors produce identical custom-path transforms", () => {
  const angle = 72.25;
  const source = RHOMBUS_SYSTEM.orientedTile(0, 0);
  const neighbor = RHOMBUS_SYSTEM.orientedTile(1, 1);
  const sourceMatrix = edgePathTransform(
    ...rhombusEdgeEndpoints(rhombusCellCenter(0, 0, angle), 1, angle),
    source.edges[1]?.color ?? "red",
    source.edges[1]?.sign ?? 1,
  );
  const neighborMatrix = edgePathTransform(
    ...rhombusEdgeEndpoints(rhombusCellCenter(1, 0, angle), 3, angle),
    neighbor.edges[3]?.color ?? "red",
    neighbor.edges[3]?.sign ?? 1,
  );
  for (const key of ["a", "b", "c", "d", "e", "f"] as const) {
    close(sourceMatrix[key], neighborMatrix[key]);
  }
});
