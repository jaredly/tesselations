import assert from "node:assert/strict";
import test from "node:test";

import type { Direction } from "../src/model/hex-grid.js";
import { orientedTile } from "../src/model/tile.js";
import {
  cellCenter,
  edgeEndpoints,
  edgePathTransform,
  transformBounds,
  transformPoint,
} from "../src/svg/geometry.js";
import {
  fundamentalPathBounds,
  nativePathLength,
  p0,
  p1,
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
