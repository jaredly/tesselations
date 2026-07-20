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
  assert.equal(p1.x, 12.82419301);
  close(nativePathLength, p1.x - p0.x);
  const explicitPoints = [
    [0, 0], [3.20785661, -0.3350817], [6.77672801, -2.46429],
    [6.56151451, -6.880028], [7.74910102, 0.202484],
    [8.71498523, 8.460394], [9.76813294, 21.38271],
    [6.33977125, 32.3451645], [6.66530276, 42.3874909],
    [7.90257921, 1.4111555], [10.06321601, -0.0753931],
    [12.82419301, 0],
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
  pointClose(red, { x: 5, y: 9 });
  pointClose(blue, { x: 5, y: 1 });

  const reversedBlue = transformPoint(edgePathTransform(start, end, "blue", -1), nativePoint);
  pointClose(reversedBlue, { x: start.x + p1.x - nativePoint.x, y: 9 });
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
