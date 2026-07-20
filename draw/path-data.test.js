import { describe, expect, test } from "bun:test";

import {
  POINT_A,
  POINT_B,
  cubicPoint,
  segmentFromNodes,
} from "./geometry.js";
import { parsePathDataToNodes } from "./path-data.js";

function expectPoint(actual, expected) {
  expect(actual.x).toBeCloseTo(expected.x, 9);
  expect(actual.y).toBeCloseTo(expected.y, 9);
}

describe("editable SVG path import", () => {
  test("parses absolute and relative line, quadratic, and cubic commands", () => {
    const absolute = parsePathDataToNodes(
      "M 0 0 L 1 1 Q 2 2 3 1 C 4 0 5 0 6 1",
    );
    const relative = parsePathDataToNodes(
      "m 0 0 l 1 1 q 1 1 2 0 c 1 -1 2 -1 3 0",
    );
    expect(relative).toEqual(absolute);
    expect(absolute).toHaveLength(4);
    expect(absolute[0].anchor).toEqual(POINT_A);
    expect(absolute.at(-1).anchor).toEqual(POINT_B);
  });

  test("supports repeated groups, moveto line groups, decimals, and exponents", () => {
    const nodes = parsePathDataToNodes("M.5,-1 1e0,-.5 2,0 L 3 1 4 0");
    expect(nodes).toHaveLength(5);
    expect(nodes[0].anchor).toEqual(POINT_A);
    expect(nodes.at(-1).anchor).toEqual(POINT_B);
  });

  test("converts lines and quadratics to equivalent cubics", () => {
    const lineNodes = parsePathDataToNodes("M 0 0 L 1 0");
    expect(lineNodes[0].outgoing).toEqual(POINT_A);
    expect(lineNodes[1].incoming).toEqual(POINT_B);

    const quadraticNodes = parsePathDataToNodes("M 0 0 Q .5 1 1 0");
    const segment = segmentFromNodes(quadraticNodes, 0);
    expectPoint(cubicPoint(segment, 0.5), { x: 160, y: 330 });
  });

  test("maps angled and reversed baselines to exact A and B", () => {
    const angled = parsePathDataToNodes("M 10 20 C 0 22 20 28 10 30");
    expect(angled[0].anchor).toEqual(POINT_A);
    expect(angled[1].anchor).toEqual(POINT_B);
    expect(angled[0].outgoing.x).not.toBe(POINT_A.x);

    const reversed = parsePathDataToNodes("M 1 0 C .7 1 .3 1 0 0");
    expect(reversed[0].anchor).toEqual(POINT_A);
    expect(reversed[1].anchor).toEqual(POINT_B);
  });

  test("rejects unsupported commands and multiple or closed subpaths", () => {
    for (const value of [
      "M 0 0 A 1 1 0 0 0 1 0",
      "M 0 0 H 1",
      "M 0 0 S .5 1 1 0",
      "M 0 0 L 1 0 Z",
      "M 0 0 L 1 0 M 2 0 L 3 0",
    ]) {
      expect(() => parsePathDataToNodes(value)).toThrow(/not supported|continuous/);
    }
  });

  test("rejects empty, incomplete, malformed, and coincident paths", () => {
    for (const value of [
      "",
      "L 1 0",
      "M 0 0",
      "M 0 0 L 1",
      "M 0 0 L nope",
      "M 0 0 L 0 0",
      "M 0 0 L 1e309 0",
    ]) {
      expect(() => parsePathDataToNodes(value)).toThrow();
    }
  });
});
