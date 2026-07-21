import type { BoundarySign, EdgeColor } from "../model/edge.js";
import type { Direction } from "../model/hex-grid.js";
import { resolveRhombusAngleDegrees, type TileShape } from "../model/shape.js";
import type { SquareDirection } from "../model/square-grid.js";
import { nativePathLength, p0, p1, type OpenPath } from "./path.js";

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Bounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

export interface Matrix {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
}

export interface RenderLayout {
  readonly shape: TileShape;
  cellCenter(q: number, r: number, sideLength?: number): Point;
  vertices(sideLength?: number): readonly Point[];
  edgeEndpoints(center: Point, direction: number, sideLength?: number): readonly [Point, Point];
}

const SQRT_3 = Math.sqrt(3);

function multiply(left: Matrix, right: Matrix): Matrix {
  return {
    a: left.a * right.a + left.c * right.b,
    b: left.b * right.a + left.d * right.b,
    c: left.a * right.c + left.c * right.d,
    d: left.b * right.c + left.d * right.d,
    e: left.a * right.e + left.c * right.f + left.e,
    f: left.b * right.e + left.d * right.f + left.f,
  };
}

function translate(x: number, y: number): Matrix {
  return { a: 1, b: 0, c: 0, d: 1, e: x, f: y };
}

function scale(x: number, y: number): Matrix {
  return { a: x, b: 0, c: 0, d: y, e: 0, f: 0 };
}

function rotate(angle: number): Matrix {
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  return { a: cosine, b: sine, c: -sine, d: cosine, e: 0, f: 0 };
}

export function transformPoint(matrix: Matrix, point: Point): Point {
  return {
    x: matrix.a * point.x + matrix.c * point.y + matrix.e,
    y: matrix.b * point.x + matrix.d * point.y + matrix.f,
  };
}

export function transformOpenPath(path: OpenPath, matrix: Matrix): OpenPath {
  return {
    start: transformPoint(matrix, path.start),
    commands: path.commands.map((command) => {
      if (command.kind === "line") {
        return { kind: "line", end: transformPoint(matrix, command.end) };
      }
      return {
        kind: "cubic",
        control1: transformPoint(matrix, command.control1),
        control2: transformPoint(matrix, command.control2),
        end: transformPoint(matrix, command.end),
      };
    }),
  };
}

export function cellCenter(q: number, r: number, sideLength = nativePathLength): Point {
  return {
    x: 1.5 * sideLength * q,
    y: SQRT_3 * sideLength * (r + q / 2),
  };
}

export function hexVertices(sideLength = nativePathLength): readonly Point[] {
  const halfHeight = SQRT_3 * sideLength / 2;
  return [
    { x: sideLength, y: 0 },
    { x: sideLength / 2, y: halfHeight },
    { x: -sideLength / 2, y: halfHeight },
    { x: -sideLength, y: 0 },
    { x: -sideLength / 2, y: -halfHeight },
    { x: sideLength / 2, y: -halfHeight },
  ];
}

export function squareCellCenter(q: number, r: number, sideLength = nativePathLength): Point {
  return { x: sideLength * q, y: sideLength * r };
}

export function squareVertices(sideLength = nativePathLength): readonly Point[] {
  const half = sideLength / 2;
  return [
    { x: -half, y: -half },
    { x: half, y: -half },
    { x: half, y: half },
    { x: -half, y: half },
  ];
}

function rhombusVectors(angleDegrees: number, sideLength: number): {
  readonly u: Point;
  readonly v: Point;
} {
  const angle = resolveRhombusAngleDegrees(angleDegrees) * Math.PI / 180;
  return {
    u: { x: sideLength, y: 0 },
    v: { x: sideLength * Math.cos(angle), y: sideLength * Math.sin(angle) },
  };
}

export function rhombusCellCenter(
  q: number,
  r: number,
  angleDegrees = resolveRhombusAngleDegrees(undefined),
  sideLength = nativePathLength,
): Point {
  const { u, v } = rhombusVectors(angleDegrees, sideLength);
  return { x: q * u.x + r * v.x, y: q * u.y + r * v.y };
}

export function rhombusVertices(
  angleDegrees = resolveRhombusAngleDegrees(undefined),
  sideLength = nativePathLength,
): readonly Point[] {
  const { u, v } = rhombusVectors(angleDegrees, sideLength);
  return [
    { x: -(u.x + v.x) / 2, y: -(u.y + v.y) / 2 },
    { x: (u.x - v.x) / 2, y: (u.y - v.y) / 2 },
    { x: (u.x + v.x) / 2, y: (u.y + v.y) / 2 },
    { x: (-u.x + v.x) / 2, y: (-u.y + v.y) / 2 },
  ];
}

function endpointsFromVertices(
  vertices: readonly Point[],
  center: Point,
  direction: number,
): readonly [Point, Point] {
  const start = vertices[direction];
  const end = vertices[(direction + 1) % vertices.length];
  if (start === undefined || end === undefined) {
    throw new RangeError(`Invalid edge direction: ${direction}`);
  }
  return [
    { x: center.x + start.x, y: center.y + start.y },
    { x: center.x + end.x, y: center.y + end.y },
  ];
}

export function edgeEndpoints(
  center: Point,
  direction: Direction,
  sideLength = nativePathLength,
): readonly [Point, Point] {
  return endpointsFromVertices(hexVertices(sideLength), center, direction);
}

export function squareEdgeEndpoints(
  center: Point,
  direction: SquareDirection,
  sideLength = nativePathLength,
): readonly [Point, Point] {
  return endpointsFromVertices(squareVertices(sideLength), center, direction);
}

export function rhombusEdgeEndpoints(
  center: Point,
  direction: SquareDirection,
  angleDegrees = resolveRhombusAngleDegrees(undefined),
  sideLength = nativePathLength,
): readonly [Point, Point] {
  return endpointsFromVertices(rhombusVertices(angleDegrees, sideLength), center, direction);
}

export const HEX_RENDER_LAYOUT: RenderLayout = Object.freeze<RenderLayout>({
  shape: "hex",
  cellCenter,
  vertices: hexVertices,
  edgeEndpoints(center, direction, sideLength) {
    return edgeEndpoints(center, direction as Direction, sideLength);
  },
});

export const SQUARE_RENDER_LAYOUT: RenderLayout = Object.freeze<RenderLayout>({
  shape: "square",
  cellCenter: squareCellCenter,
  vertices: squareVertices,
  edgeEndpoints(center, direction, sideLength) {
    return squareEdgeEndpoints(center, direction as SquareDirection, sideLength);
  },
});

export function rhombusRenderLayout(angleDegrees?: number): RenderLayout {
  const resolvedAngle = resolveRhombusAngleDegrees(angleDegrees);
  return Object.freeze<RenderLayout>({
    shape: "rhombus",
    cellCenter(q, r, sideLength) {
      return rhombusCellCenter(q, r, resolvedAngle, sideLength);
    },
    vertices(sideLength) {
      return rhombusVertices(resolvedAngle, sideLength);
    },
    edgeEndpoints(center, direction, sideLength) {
      return rhombusEdgeEndpoints(
        center,
        direction as SquareDirection,
        resolvedAngle,
        sideLength,
      );
    },
  });
}

export function renderLayout(shape: TileShape, rhombusAngleDegrees?: number): RenderLayout {
  if (shape === "square") {
    return SQUARE_RENDER_LAYOUT;
  }
  return shape === "rhombus" ? rhombusRenderLayout(rhombusAngleDegrees) : HEX_RENDER_LAYOUT;
}

function baselineToEdge(sourceStart: Point, sourceEnd: Point, start: Point, end: Point): Matrix {
  const targetLength = Math.hypot(end.x - start.x, end.y - start.y);
  if (!Number.isFinite(targetLength) || targetLength <= 0) {
    throw new RangeError("An edge must have distinct finite endpoints");
  }
  const sourceLength = Math.hypot(sourceEnd.x - sourceStart.x, sourceEnd.y - sourceStart.y);
  if (!Number.isFinite(sourceLength) || sourceLength <= 0) {
    throw new RangeError("A source baseline must have distinct finite endpoints");
  }
  const sourceAngle = Math.atan2(sourceEnd.y - sourceStart.y, sourceEnd.x - sourceStart.x);
  const targetAngle = Math.atan2(end.y - start.y, end.x - start.x);
  return multiply(
    translate(start.x, start.y),
    multiply(
      rotate(targetAngle - sourceAngle),
      multiply(scale(targetLength / sourceLength, targetLength / sourceLength), translate(-sourceStart.x, -sourceStart.y)),
    ),
  );
}

export function edgePathTransform(
  start: Point,
  end: Point,
  color: EdgeColor,
  sign: BoundarySign,
): Matrix {
  const blueReflection = color === "blue" ? scale(1, -1) : scale(1, 1);
  const sourceStart = transformPoint(blueReflection, p0);
  const sourceEnd = transformPoint(blueReflection, p1);
  const reversal = sign === -1
    ? multiply(
      translate(sourceStart.x + sourceEnd.x, sourceStart.y + sourceEnd.y),
      scale(-1, -1),
    )
    : scale(1, 1);
  return multiply(
    baselineToEdge(sourceStart, sourceEnd, start, end),
    multiply(reversal, blueReflection),
  );
}

export function edgePathPlacementTransform(
  start: Point,
  end: Point,
  sign: BoundarySign,
): Matrix {
  const reversal = sign === -1
    ? multiply(
      translate(p0.x + p1.x, p0.y + p1.y),
      scale(-1, -1),
    )
    : scale(1, 1);
  return multiply(
    baselineToEdge(p0, p1, start, end),
    reversal,
  );
}

export function transformBounds(bounds: Bounds, matrix: Matrix): Bounds {
  const corners = [
    transformPoint(matrix, { x: bounds.minX, y: bounds.minY }),
    transformPoint(matrix, { x: bounds.maxX, y: bounds.minY }),
    transformPoint(matrix, { x: bounds.maxX, y: bounds.maxY }),
    transformPoint(matrix, { x: bounds.minX, y: bounds.maxY }),
  ];
  return {
    minX: Math.min(...corners.map((point) => point.x)),
    minY: Math.min(...corners.map((point) => point.y)),
    maxX: Math.max(...corners.map((point) => point.x)),
    maxY: Math.max(...corners.map((point) => point.y)),
  };
}

export function unionBounds(left: Bounds | undefined, right: Bounds): Bounds {
  if (left === undefined) {
    return right;
  }
  return {
    minX: Math.min(left.minX, right.minX),
    minY: Math.min(left.minY, right.minY),
    maxX: Math.max(left.maxX, right.maxX),
    maxY: Math.max(left.maxY, right.maxY),
  };
}
