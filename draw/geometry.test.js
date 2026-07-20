import { describe, expect, test } from "bun:test";

import {
  HEX_VERTICES,
  POINT_A,
  POINT_B,
  buildCompletedPath,
  edgeMatrix,
  filterPoints,
  mapPointBetweenBaselines,
  matrixAttribute,
  normalizeEditorPath,
  orientPointsTowardA,
  pathControlPoints,
  previewViewBox,
  serializePath,
  tileEdges,
  transformMatrixPoint,
} from "./geometry.js";

const EXPECTED_EDGES = [
  ["red:-1", "red:-1", "red:-1", "blue:1", "blue:1", "blue:1"],
  ["red:1", "red:-1", "red:-1", "blue:1", "blue:1", "blue:-1"],
  ["red:-1", "red:1", "red:-1", "blue:1", "blue:-1", "blue:1"],
  ["red:1", "red:1", "red:-1", "blue:1", "blue:-1", "blue:-1"],
  ["red:-1", "red:-1", "red:1", "blue:-1", "blue:1", "blue:1"],
  ["red:1", "red:-1", "red:1", "blue:-1", "blue:1", "blue:-1"],
  ["red:-1", "red:1", "red:1", "blue:-1", "blue:-1", "blue:1"],
  ["red:1", "red:1", "red:1", "blue:-1", "blue:-1", "blue:-1"],
];

function expectPoint(actual, expected) {
  expect(actual.x).toBeCloseTo(expected.x, 10);
  expect(actual.y).toBeCloseTo(expected.y, 10);
}

describe("tile labels", () => {
  test("all eight base types match the production bit convention", () => {
    for (let tileType = 0; tileType < 8; tileType += 1) {
      expect(tileEdges(tileType).map(({ color, sign }) => `${color}:${sign}`)).toEqual(
        EXPECTED_EDGES[tileType],
      );
    }
  });

  test("invalid tile types fail clearly", () => {
    for (const invalid of [-1, 8, 1.5, NaN, "2"]) {
      expect(() => tileEdges(invalid)).toThrow(/0 through 7/);
    }
  });
});

describe("sample filtering and orientation", () => {
  test("filters jitter, rejects non-finite samples, and retains the final point", () => {
    const points = filterPoints([
      { x: 0, y: 0 },
      { x: 0.5, y: 0 },
      { x: NaN, y: 2 },
      { x: 4, y: 0 },
      { x: 4.25, y: 0 },
    ], 2);
    expect(points).toEqual([
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4.25, y: 0 },
    ]);
  });

  test("orients whichever endpoint is nearest A first", () => {
    const forward = [{ x: 42, y: 110 }, { x: 200, y: 120 }];
    expect(orientPointsTowardA(forward)).toEqual(forward);
    expect(orientPointsTowardA([...forward].reverse())).toEqual(forward);
  });

  test("preserves order on an equal-distance tie", () => {
    const tied = [{ x: 30, y: 110 }, { x: 50, y: 110 }];
    expect(orientPointsTowardA(tied)).toEqual(tied);
  });

  test("invalid filter thresholds fail", () => {
    expect(() => filterPoints([], -1)).toThrow(/non-negative/);
  });
});

describe("path construction", () => {
  test("no samples gives the straight A-to-B baseline", () => {
    expect(serializePath(buildCompletedPath([]))).toBe("M 40 110 L 280 110");
  });

  test("one sample is connected with straight segments", () => {
    const path = buildCompletedPath([{ x: 160, y: 70 }]);
    expect(path.commands).toEqual([
      { kind: "line", end: { x: 160, y: 70 } },
      { kind: "line", end: POINT_B },
    ]);
  });

  test("two incomplete endpoints get explicit straight completion lines", () => {
    const path = buildCompletedPath([
      { x: 80, y: 80 },
      { x: 240, y: 75 },
    ]);
    expect(path.commands.map((command) => command.kind)).toEqual(["line", "line", "line"]);
    expect(path.commands[0].end).toEqual({ x: 80, y: 80 });
    expect(path.commands[2].end).toEqual(POINT_B);
  });

  test("near endpoints snap exactly without tiny connectors", () => {
    const path = buildCompletedPath([
      { x: 42, y: 111 },
      { x: 160, y: 55 },
      { x: 278, y: 108 },
    ]);
    expect(path.start).toEqual(POINT_A);
    expect(path.commands[0].kind).toBe("quadratic");
    expect(path.commands.at(-1).end).toEqual(POINT_B);
  });

  test("smoothing keeps finite controls and the exact final endpoint", () => {
    const path = buildCompletedPath([
      POINT_A,
      { x: 100, y: 50 },
      { x: 190, y: 150 },
      POINT_B,
    ]);
    expect(path.commands.some((command) => command.kind === "quadratic")).toBe(true);
    for (const point of pathControlPoints(path)) {
      expect(Number.isFinite(point.x)).toBe(true);
      expect(Number.isFinite(point.y)).toBe(true);
    }
    expect(path.commands.at(-1).end).toEqual(POINT_B);
  });

  test("normalization is deterministic and maps endpoints to zero and one", () => {
    const path = buildCompletedPath([
      POINT_A,
      { x: 160, y: 50 },
      POINT_B,
    ]);
    const normalized = normalizeEditorPath(path);
    expect(normalized.start).toEqual({ x: 0, y: 0 });
    expectPoint(normalized.commands.at(-1).end, { x: 1, y: 0 });
    expect(serializePath(normalized)).toBe(serializePath(normalized));
  });
});

describe("baseline and preview transforms", () => {
  test("maps between angled baselines with perpendicular shape intact", () => {
    expectPoint(
      mapPointBetweenBaselines(
        { x: 0.5, y: 1 },
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 10, y: 20 },
        { x: 10, y: 30 },
      ),
      { x: 0, y: 25 },
    );
  });

  test("all four color/sign variants match the normalized local formulas", () => {
    const start = { x: 0, y: 0 };
    const end = { x: 1, y: 0 };
    const point = { x: 0.25, y: 0.4 };
    const cases = [
      ["red", 1, { x: 0.25, y: 0.4 }],
      ["red", -1, { x: 0.75, y: -0.4 }],
      ["blue", 1, { x: 0.25, y: -0.4 }],
      ["blue", -1, { x: 0.75, y: 0.4 }],
    ];
    for (const [color, sign, expected] of cases) {
      expectPoint(transformMatrixPoint(edgeMatrix(start, end, color, sign), point), expected);
    }
  });

  test("every edge transform maps normalized endpoints to the expected vertices", () => {
    for (let tileType = 0; tileType < 8; tileType += 1) {
      const edges = tileEdges(tileType);
      for (let direction = 0; direction < 6; direction += 1) {
        const start = HEX_VERTICES[direction];
        const end = HEX_VERTICES[(direction + 1) % 6];
        const label = edges[direction];
        const matrix = edgeMatrix(start, end, label.color, label.sign);
        const expectedStart = label.sign === 1 ? start : end;
        const expectedEnd = label.sign === 1 ? end : start;
        expectPoint(transformMatrixPoint(matrix, { x: 0, y: 0 }), expectedStart);
        expectPoint(transformMatrixPoint(matrix, { x: 1, y: 0 }), expectedEnd);
        expect(matrixAttribute(matrix)).toMatch(/^matrix\([^)]*\)$/);
      }
    }
  });

  test("shared view boxes are finite and expand for tall paths", () => {
    const baseline = normalizeEditorPath(buildCompletedPath([]));
    const tall = normalizeEditorPath(buildCompletedPath([
      POINT_A,
      { x: 160, y: -300 },
      POINT_B,
    ]));
    const baselineBox = previewViewBox(baseline).split(" ").map(Number);
    const tallBox = previewViewBox(tall).split(" ").map(Number);
    expect(baselineBox).toHaveLength(4);
    expect(tallBox.every(Number.isFinite)).toBe(true);
    expect(tallBox[2]).toBeGreaterThan(baselineBox[2]);
    expect(tallBox[3]).toBeGreaterThan(baselineBox[3]);
  });
});
