import {describe, expect, test} from 'vitest';

import {
  HEX_VERTICES,
  DEFAULT_RHOMBUS_ANGLE_DEGREES,
  SQUARE_PREVIEW_SYSTEM,
  SQUARE_VERTICES,
  POINT_A,
  POINT_B,
  buildCompletedPath,
  closestCubicParameter,
  collapseHandle,
  createBaselineNodes,
  cubicPoint,
  deleteNode,
  edgePlacementMatrix,
  edgeMatrix,
  filterPoints,
  isHandleCollapsed,
  mapPointBetweenBaselines,
  normalizeStudioRhombusAngleDegrees,
  matrixAttribute,
  moveAnchor,
  moveHandle,
  nodesToPath,
  normalizeEditorPath,
  orientPointsTowardA,
  pathControlPoints,
  previewViewBox,
  previewSystem,
  resolveRhombusAngleDegrees,
  rhombusEditorGuidePath,
  rhombusPreviewSystem,
  rhombusVertices,
  reflectPathAcrossBaseline,
  reshapeSegment,
  segmentFromNodes,
  serializePath,
  splitSegment,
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

const EXPECTED_SQUARE_EDGES = [
  ["red:-1", "red:-1", "blue:1", "blue:1"],
  ["red:1", "red:-1", "blue:1", "blue:-1"],
  ["red:-1", "red:1", "blue:-1", "blue:1"],
  ["red:1", "red:1", "blue:-1", "blue:-1"],
];

const EXPECTED_RHOMBUS_EDGES = [
  ["red:1", "red:-1", "blue:1", "blue:-1"],
  ["red:-1", "red:1", "blue:-1", "blue:1"],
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

  test("all four square types match the production bit convention", () => {
    expect(SQUARE_VERTICES).toEqual([
      { x: -0.5, y: -0.5 },
      { x: 0.5, y: -0.5 },
      { x: 0.5, y: 0.5 },
      { x: -0.5, y: 0.5 },
    ]);
    for (let tileType = 0; tileType < 4; tileType += 1) {
      expect(tileEdges(tileType, SQUARE_PREVIEW_SYSTEM).map(
        ({ color, sign }) => `${color}:${sign}`,
      )).toEqual(EXPECTED_SQUARE_EDGES[tileType]);
    }
    expect(() => tileEdges(4, SQUARE_PREVIEW_SYSTEM)).toThrow(/0 through 3/);
    expect(previewSystem("square")).toBe(SQUARE_PREVIEW_SYSTEM);
    expect(() => previewSystem("triangle")).toThrow(/hex.*square.*rhombus/);
  });

  test("rhombus previews use the production catalog at arbitrary angles", () => {
    expect(resolveRhombusAngleDegrees()).toBe(DEFAULT_RHOMBUS_ANGLE_DEGREES);
    expect(resolveRhombusAngleDegrees(72.5)).toBe(72.5);
    for (const invalid of [0, 180, -1, 181, NaN, Infinity, "60"]) {
      expect(() => resolveRhombusAngleDegrees(invalid)).toThrow(/strictly between/);
    }
    for (const angle of [25, 60, 90, 132.5]) {
      const system = rhombusPreviewSystem(angle);
      expect(system.angleDegrees).toBe(angle);
      expect(system.vertices).toEqual(rhombusVertices(angle));
      for (let tileType = 0; tileType < 2; tileType += 1) {
        expect(tileEdges(tileType, system).map(
          ({ color, sign }) => `${color}:${sign}`,
        )).toEqual(EXPECTED_RHOMBUS_EDGES[tileType]);
      }
    }
    expect(() => tileEdges(2, previewSystem("rhombus"))).toThrow(/0 through 1/);
  });

  test("Studio rhombus angles clamp to the shared control range", () => {
    expect(normalizeStudioRhombusAngleDegrees(Number.NaN)).toBe(60);
    expect(normalizeStudioRhombusAngleDegrees(Number.NEGATIVE_INFINITY)).toBe(1);
    expect(normalizeStudioRhombusAngleDegrees(0)).toBe(1);
    expect(normalizeStudioRhombusAngleDegrees(72.5)).toBe(72.5);
    expect(normalizeStudioRhombusAngleDegrees(180)).toBe(179);
    expect(normalizeStudioRhombusAngleDegrees(Number.POSITIVE_INFINITY)).toBe(179);
  });

  test("rhombus editor guides remain finite and visible for acute and obtuse angles", () => {
    expect(rhombusEditorGuidePath(90)).toBe("M 40 210 L 160 90 L 280 210 L 160 330 Z");
    expect(rhombusEditorGuidePath(40)).toBe(rhombusEditorGuidePath(140));
    for (const angle of [1, 60, 90, 179]) {
      const values = rhombusEditorGuidePath(angle).match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
      expect(values.every(Number.isFinite)).toBe(true);
      expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...values)).toBeLessThanOrEqual(420);
    }
  });
});

describe("editable cubic paths", () => {
  function curvedNodes() {
    return [
      { anchor: { ...POINT_A }, incoming: { ...POINT_A }, outgoing: { x: 90, y: 30 } },
      {
        anchor: { x: 160, y: 80 },
        incoming: { x: 125, y: 45 },
        outgoing: { x: 195, y: 115 },
      },
      { anchor: { ...POINT_B }, incoming: { x: 245, y: 165 }, outgoing: { ...POINT_B } },
    ];
  }

  test("baseline nodes serialize as a cubic with collapsed controls", () => {
    const nodes = createBaselineNodes();
    expect(nodes).toHaveLength(2);
    expect(isHandleCollapsed(nodes[0], "outgoing")).toBe(true);
    expect(isHandleCollapsed(nodes[1], "incoming")).toBe(true);
    expect(serializePath(nodesToPath(nodes))).toBe("M 40 210 C 40 210 280 210 280 210");
  });

  test("cubic serialization, normalization, and control bounds are supported", () => {
    const path = nodesToPath(curvedNodes());
    expect(path.commands.every((command) => command.kind === "cubic")).toBe(true);
    const normalized = normalizeEditorPath(path);
    expectPoint(normalized.start, { x: 0, y: 0 });
    expectPoint(normalized.commands.at(-1).end, { x: 1, y: 0 });
    expect(pathControlPoints(path)).toHaveLength(7);
    expect(serializePath(path)).toContain(" C ");
    expect(previewViewBox(normalized).split(" ").every((value) => Number.isFinite(Number(value))))
      .toBe(true);
  });

  test("evaluates cubics and finds the closest parameter", () => {
    const segment = segmentFromNodes(curvedNodes(), 0);
    expectPoint(cubicPoint(segment, 0), segment.start);
    expectPoint(cubicPoint(segment, 1), segment.end);
    const expectedT = 0.37;
    const target = cubicPoint(segment, expectedT);
    expect(closestCubicParameter(segment, target)).toBeCloseTo(expectedT, 5);

    const degenerate = {
      start: { x: 2, y: 3 },
      control1: { x: 2, y: 3 },
      control2: { x: 2, y: 3 },
      end: { x: 2, y: 3 },
    };
    expect(Number.isFinite(closestCubicParameter(degenerate, { x: 4, y: 5 }))).toBe(true);
  });

  test("subdivision preserves both halves of the original curve", () => {
    const nodes = curvedNodes();
    const original = segmentFromNodes(nodes, 0);
    const splitAt = 0.4;
    const split = splitSegment(nodes, 0, splitAt);
    expect(split).toHaveLength(nodes.length + 1);
    const left = segmentFromNodes(split, 0);
    const right = segmentFromNodes(split, 1);
    for (const localT of [0, 0.2, 0.5, 0.8, 1]) {
      expectPoint(cubicPoint(left, localT), cubicPoint(original, localT * splitAt));
      expectPoint(
        cubicPoint(right, localT),
        cubicPoint(original, splitAt + localT * (1 - splitAt)),
      );
    }
  });

  test("anchor and handle edits remain independent and immutable", () => {
    const nodes = curvedNodes();
    const movedAnchor = moveAnchor(nodes, 1, { x: 5, y: -7 });
    expectPoint(movedAnchor[1].anchor, { x: 165, y: 73 });
    expectPoint(movedAnchor[1].incoming, { x: 130, y: 38 });
    expectPoint(movedAnchor[1].outgoing, { x: 200, y: 108 });
    expect(nodes[1].anchor).toEqual({ x: 160, y: 80 });

    const movedHandle = moveHandle(nodes, 1, "incoming", { x: 150, y: 20 });
    expect(movedHandle[1].incoming).toEqual({ x: 150, y: 20 });
    expect(movedHandle[1].outgoing).toEqual(nodes[1].outgoing);
  });

  test("handle collapse and node deletion enforce endpoint rules", () => {
    const nodes = curvedNodes();
    const collapsed = collapseHandle(nodes, 1, "incoming");
    expect(collapsed[1].incoming).toEqual(collapsed[1].anchor);
    expect(isHandleCollapsed(collapsed[1], "incoming")).toBe(true);

    const deleted = deleteNode(nodes, 1);
    expect(deleted).toHaveLength(2);
    expect(deleted[0].outgoing).toEqual(nodes[0].outgoing);
    expect(deleted[1].incoming).toEqual(nodes[2].incoming);
    expect(() => deleteNode(nodes, 0)).toThrow(/interior/);
    expect(() => moveAnchor(nodes, nodes.length - 1, { x: 1, y: 1 })).toThrow(/interior/);
  });

  test("curve reshaping follows the pointer exactly at fixed t", () => {
    const nodes = curvedNodes();
    const t = 0.42;
    const delta = { x: 12, y: -9 };
    const before = cubicPoint(segmentFromNodes(nodes, 0), t);
    const reshaped = reshapeSegment(nodes, 0, t, delta);
    const after = cubicPoint(segmentFromNodes(reshaped, 0), t);
    expectPoint(after, { x: before.x + delta.x, y: before.y + delta.y });
    expect(reshaped[0].anchor).toEqual(nodes[0].anchor);
    expect(reshaped[1].anchor).toEqual(nodes[1].anchor);
    expect(() => reshapeSegment(nodes, 0, 1e-8, delta)).toThrow(/close to an anchor/);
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
    const forward = [{ x: 42, y: 210 }, { x: 200, y: 220 }];
    expect(orientPointsTowardA(forward)).toEqual(forward);
    expect(orientPointsTowardA([...forward].reverse())).toEqual(forward);
  });

  test("preserves order on an equal-distance tie", () => {
    const tied = [{ x: 30, y: 210 }, { x: 50, y: 210 }];
    expect(orientPointsTowardA(tied)).toEqual(tied);
  });

  test("invalid filter thresholds fail", () => {
    expect(() => filterPoints([], -1)).toThrow(/non-negative/);
  });
});

describe("path construction", () => {
  test("no samples gives the straight A-to-B baseline", () => {
    expect(serializePath(buildCompletedPath([]))).toBe("M 40 210 L 280 210");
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
      { x: 42, y: 211 },
      { x: 160, y: 55 },
      { x: 278, y: 208 },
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

  test("sign-only placement preserves independently authored orientation", () => {
    const point = { x: 0.25, y: 0.4 };
    expectPoint(
      transformMatrixPoint(edgePlacementMatrix({ x: 0, y: 0 }, { x: 1, y: 0 }, 1), point),
      { x: 0.25, y: 0.4 },
    );
    expectPoint(
      transformMatrixPoint(edgePlacementMatrix({ x: 0, y: 0 }, { x: 1, y: 0 }, -1), point),
      { x: 0.75, y: -0.4 },
    );
  });

  test("path reflection preserves commands and is involutive", () => {
    const path = {
      start: { x: 10, y: 20 },
      commands: [
        { kind: "line", end: { x: 12, y: 18 } },
        { kind: "quadratic", control: { x: 14, y: 16 }, end: { x: 16, y: 18 } },
        {
          kind: "cubic",
          control1: { x: 18, y: 22 },
          control2: { x: 19, y: 24 },
          end: { x: 20, y: 20 },
        },
      ],
    };
    const reflected = reflectPathAcrossBaseline(path, { x: 10, y: 20 }, { x: 20, y: 20 });
    expect(reflected.commands.map(({ kind }) => kind)).toEqual(["line", "quadratic", "cubic"]);
    expectPoint(reflected.commands[0].end, { x: 12, y: 22 });
    expectPoint(reflected.commands[1].control, { x: 14, y: 24 });
    expectPoint(reflected.commands[2].control2, { x: 19, y: 16 });
    expect(reflectPathAcrossBaseline(
      reflected,
      { x: 10, y: 20 },
      { x: 20, y: 20 },
    )).toEqual(path);
  });

  test("reflection works across an angled baseline", () => {
    const reflected = reflectPathAcrossBaseline({
      start: { x: 0, y: 0 },
      commands: [{ kind: "line", end: { x: 0, y: 1 } }],
    }, { x: 0, y: 0 }, { x: 1, y: 1 });
    expectPoint(reflected.commands[0].end, { x: 1, y: 0 });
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

  test("shared view boxes include an independently tall blue path", () => {
    const baseline = normalizeEditorPath(buildCompletedPath([]));
    const tallBlue = {
      start: { x: 0, y: 0 },
      commands: [{
        kind: "cubic",
        control1: { x: 0.25, y: 3 },
        control2: { x: 0.75, y: 3 },
        end: { x: 1, y: 0 },
      }],
    };
    for (const system of [previewSystem("hex"), SQUARE_PREVIEW_SYSTEM]) {
      const baselineBox = previewViewBox(baseline, { system, bluePath: baseline })
        .split(" ").map(Number);
      const tallBox = previewViewBox(baseline, { system, bluePath: tallBlue })
        .split(" ").map(Number);
      expect(tallBox[2]).toBeGreaterThan(baselineBox[2]);
      expect(tallBox[3]).toBeGreaterThan(baselineBox[3]);
    }
  });

  test("square edge transforms and preview bounds use the square system", () => {
    for (let tileType = 0; tileType < 4; tileType += 1) {
      const edges = tileEdges(tileType, SQUARE_PREVIEW_SYSTEM);
      for (let direction = 0; direction < SQUARE_VERTICES.length; direction += 1) {
        const start = SQUARE_VERTICES[direction];
        const end = SQUARE_VERTICES[(direction + 1) % SQUARE_VERTICES.length];
        const label = edges[direction];
        const matrix = edgeMatrix(start, end, label.color, label.sign);
        expectPoint(
          transformMatrixPoint(matrix, { x: 0, y: 0 }),
          label.sign === 1 ? start : end,
        );
        expectPoint(
          transformMatrixPoint(matrix, { x: 1, y: 0 }),
          label.sign === 1 ? end : start,
        );
      }
    }

    const baseline = normalizeEditorPath(buildCompletedPath([]));
    const tall = normalizeEditorPath(buildCompletedPath([
      POINT_A,
      { x: 160, y: -300 },
      POINT_B,
    ]));
    const baselineBox = previewViewBox(baseline, { system: SQUARE_PREVIEW_SYSTEM })
      .split(" ").map(Number);
    const tallBox = previewViewBox(tall, { system: SQUARE_PREVIEW_SYSTEM })
      .split(" ").map(Number);
    expect(baselineBox).toHaveLength(4);
    expect(tallBox.every(Number.isFinite)).toBe(true);
    expect(tallBox[2]).toBeGreaterThan(baselineBox[2]);
    expect(tallBox[3]).toBeGreaterThan(baselineBox[3]);
  });

  test("rhombus preview bounds follow angle and contain tall custom paths", () => {
    const baseline = normalizeEditorPath(buildCompletedPath([]));
    const tall = normalizeEditorPath(buildCompletedPath([
      POINT_A,
      { x: 160, y: -300 },
      POINT_B,
    ]));
    const acute = previewViewBox(baseline, { system: rhombusPreviewSystem(35) })
      .split(" ").map(Number);
    const obtuse = previewViewBox(baseline, { system: rhombusPreviewSystem(125) })
      .split(" ").map(Number);
    const tallBox = previewViewBox(tall, { system: rhombusPreviewSystem(35) })
      .split(" ").map(Number);
    expect(acute.every(Number.isFinite)).toBe(true);
    expect(obtuse.every(Number.isFinite)).toBe(true);
    expect(obtuse).not.toEqual(acute);
    expect(tallBox[2]).toBeGreaterThan(acute[2]);
    expect(tallBox[3]).toBeGreaterThan(acute[3]);
  });
});
