import assert from "node:assert/strict";
import test from "node:test";

import {
  normalizeOpenPath,
  openPathBounds,
  parseOpenPathData,
  pathEnd,
  p0,
  p1,
  tightOpenPathBounds,
} from "../src/svg/path.js";

const EPSILON = 1e-9;

function pointClose(
  actual: { readonly x: number; readonly y: number },
  expected: { readonly x: number; readonly y: number },
): void {
  assert.ok(Math.abs(actual.x - expected.x) <= EPSILON, `${actual.x} != ${expected.x}`);
  assert.ok(Math.abs(actual.y - expected.y) <= EPSILON, `${actual.y} != ${expected.y}`);
}

test("parses studio cubic paths and repeated absolute groups", () => {
  const path = parseOpenPathData(
    "M 0 0 C .2 -.1 .3 -.2 .4 0 .5 .2 .8 .1 1 0",
  );
  assert.deepEqual(path.start, { x: 0, y: 0 });
  assert.equal(path.commands.length, 2);
  assert.deepEqual(pathEnd(path), { x: 1, y: 0 });
  assert.equal(path.commands[0]?.kind, "cubic");
});

test("parses bug.path-shaped cubic data", () => {
  const path = parseOpenPathData(
    "M 0 0 C 0.176353 -0.111272 0.188134 -0.25909 0.314787 -0.276132 "
      + "C 0.475034 -0.233763 0.431654 -0.672445 0.48085 -0.425886 "
      + "C 0.508963 -0.273575 0.497422 -0.225836 0.683802 -0.26142 "
      + "C 0.738332 -0.271831 0.307587 0.253076 0.338828 0.326302 "
      + "C 0.353077 0.359701 0.432953 0.684323 0.523665 0.639734 "
      + "C 0.583716 0.610217 0.445317 0.344003 0.511122 0.247009 "
      + "C 0.813957 -0.26779 0.640666 0.350427 1 0",
  );
  assert.equal(path.commands.length, 7);
  assert.deepEqual(pathEnd(path), { x: 1, y: 0 });
});

test("supports relative commands, moveto lines, quadratics, commas, and exponents", () => {
  const path = parseOpenPathData("m .5,-1 5e-1,.5 l 1,1 q 1,1 2,0 c 1,-1 2,-1 3,0");
  assert.deepEqual(path.start, { x: 0.5, y: -1 });
  assert.equal(path.commands.length, 4);
  assert.equal(path.commands[0]?.kind, "line");
  assert.equal(path.commands[1]?.kind, "line");
  assert.equal(path.commands[2]?.kind, "cubic");
  assert.equal(path.commands[3]?.kind, "cubic");
  assert.deepEqual(pathEnd(path), { x: 7, y: 0.5 });
});

test("converts quadratic controls to equivalent cubic controls", () => {
  const path = parseOpenPathData("M 0 0 Q 0.5 1 1 0");
  const command = path.commands[0];
  assert.equal(command?.kind, "cubic");
  if (command?.kind === "cubic") {
    pointClose(command.control1, { x: 1 / 3, y: 2 / 3 });
    pointClose(command.control2, { x: 2 / 3, y: 2 / 3 });
  }
});

test("normalizes angled and reversed baselines to exact native endpoints", () => {
  for (const source of [
    "M 10 20 C 0 22 20 28 10 30",
    "M 1 0 C .7 1 .3 1 0 0",
  ]) {
    const path = normalizeOpenPath(parseOpenPathData(source));
    assert.equal(path.start, p0);
    assert.deepEqual(pathEnd(path), p1);
    assert.ok(path.commands.length > 0);
  }
});

test("computed bounds contain every endpoint and control", () => {
  const path = parseOpenPathData("M 0 0 L .2 -.5 C .3 -2 .8 3 1 0");
  const bounds = openPathBounds(path);
  assert.deepEqual(bounds, { minX: 0, minY: -2, maxX: 1, maxY: 3 });
});

test("tight bounds use cubic extrema instead of control-point bounds", () => {
  const path = parseOpenPathData("M 0 0 C 0 1 1 1 1 0");
  assert.deepEqual(tightOpenPathBounds(path), { minX: 0, minY: 0, maxX: 1, maxY: 0.75 });
});

test("tight bounds handle linear and degenerate cubic derivatives", () => {
  const lineLike = parseOpenPathData("M 0 0 C .333333333333 0 .666666666667 0 1 0");
  const vertical = parseOpenPathData("M 2 -1 C 2 -1 2 3 2 3");
  const mixed = parseOpenPathData("M 0 0 L -2 4 C -1 8 3 -4 5 2");
  assert.deepEqual(tightOpenPathBounds(lineLike), { minX: 0, minY: 0, maxX: 1, maxY: 0 });
  assert.deepEqual(tightOpenPathBounds(vertical), { minX: 2, minY: -1, maxX: 2, maxY: 3 });
  const bounds = tightOpenPathBounds(mixed);
  assert.equal(bounds.minX, -2);
  assert.equal(bounds.maxX, 5);
  assert.equal(bounds.minY, 0);
  assert.ok(bounds.maxY > 4);
  assert.ok(bounds.maxY < 8);
});

test("rejects unsupported, closed, multiple, malformed, and degenerate paths", () => {
  for (const source of [
    "",
    "L 1 0",
    "M 0 0",
    "M 0 0 L 1",
    "M 0 0 L nope",
    "M 0 0 L 0 0",
    "M 0 0 L 1e309 0",
    "M 0 0 A 1 1 0 0 0 1 0",
    "M 0 0 H 1",
    "M 0 0 S .5 1 1 0",
    "M 0 0 L 1 0 Z",
    "M 0 0 L 1 0 M 2 0 L 3 0",
  ]) {
    assert.throws(() => parseOpenPathData(source), source);
  }
});

test("rejects normalization that would overflow finite coordinates", () => {
  const path = parseOpenPathData("M 0 0 C 1e308 1e308 0 0 1e-150 0");
  assert.throws(() => normalizeOpenPath(path), /must be finite/);
});
