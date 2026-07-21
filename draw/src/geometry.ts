import type {TileShape} from 'tessellations';

export type {TileShape} from 'tessellations';

export interface Point {
  x: number;
  y: number;
}

export interface LineCommand {
  kind: "line";
  end: Point;
}

export interface QuadraticCommand {
  kind: "quadratic";
  control: Point;
  end: Point;
}

export interface CubicCommand {
  kind: "cubic";
  control1: Point;
  control2: Point;
  end: Point;
}

export type PathCommand = LineCommand | QuadraticCommand | CubicCommand;

export interface EditorPath {
  start: Point;
  commands: PathCommand[];
}

export interface PathNode {
  anchor: Point;
  incoming: Point;
  outgoing: Point;
}

export type Handle = "incoming" | "outgoing";
export type EdgeColor = "red" | "blue";
export type EdgeSign = -1 | 1;
export interface EdgeLabel {
  color: EdgeColor;
  sign: EdgeSign;
}

export interface TransformMatrix {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

export interface PreviewSystem {
  shape: TileShape;
  angleDegrees?: number;
  vertices: readonly Readonly<Point>[];
  typeCount: number;
  minimumHalfExtent: number;
  tileEdges: (tileType: number) => EdgeLabel[];
}

interface CompletedPathOptions {
  pointA?: Point;
  pointB?: Point;
  snapRadius?: number;
}

interface PreviewViewBoxOptions {
  bluePath?: EditorPath;
  padding?: number;
  strokeWidth?: number;
  system?: PreviewSystem;
}

export const EDITOR_VIEW_BOX = Object.freeze({ width: 320, height: 420 });
export const POINT_A = Object.freeze({ x: 40, y: 210 });
export const POINT_B = Object.freeze({ x: 280, y: 210 });
export const SAMPLE_DISTANCE = 2;
export const SNAP_RADIUS = 8;
export const DEFAULT_RHOMBUS_ANGLE_DEGREES = 60;
export const MIN_STUDIO_RHOMBUS_ANGLE_DEGREES = 1;
export const MAX_STUDIO_RHOMBUS_ANGLE_DEGREES = 179;

const SQRT_3 = Math.sqrt(3);
const CURVE_DRAG_MIN_WEIGHT = 1e-5;
const INSERT_ENDPOINT_EPSILON = 1e-4;
export const HEX_VERTICES = Object.freeze([
  Object.freeze({ x: 1, y: 0 }),
  Object.freeze({ x: 0.5, y: SQRT_3 / 2 }),
  Object.freeze({ x: -0.5, y: SQRT_3 / 2 }),
  Object.freeze({ x: -1, y: 0 }),
  Object.freeze({ x: -0.5, y: -SQRT_3 / 2 }),
  Object.freeze({ x: 0.5, y: -SQRT_3 / 2 }),
]);
export const SQUARE_VERTICES = Object.freeze([
  Object.freeze({ x: -0.5, y: -0.5 }),
  Object.freeze({ x: 0.5, y: -0.5 }),
  Object.freeze({ x: 0.5, y: 0.5 }),
  Object.freeze({ x: -0.5, y: 0.5 }),
]);

export function resolveRhombusAngleDegrees(value = DEFAULT_RHOMBUS_ANGLE_DEGREES) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value >= 180) {
    throw new RangeError("rhombus angle must be a finite number strictly between 0 and 180 degrees");
  }
  return value;
}

export function normalizeStudioRhombusAngleDegrees(value: number): number {
  if (Number.isNaN(value)) {
    return DEFAULT_RHOMBUS_ANGLE_DEGREES;
  }
  return Math.min(
    MAX_STUDIO_RHOMBUS_ANGLE_DEGREES,
    Math.max(MIN_STUDIO_RHOMBUS_ANGLE_DEGREES, value),
  );
}

export function rhombusVertices(angleDegrees = DEFAULT_RHOMBUS_ANGLE_DEGREES) {
  const angle = resolveRhombusAngleDegrees(angleDegrees) * Math.PI / 180;
  const u = { x: 1, y: 0 };
  const v = { x: Math.cos(angle), y: Math.sin(angle) };
  return Object.freeze([
    Object.freeze({ x: -(u.x + v.x) / 2, y: -(u.y + v.y) / 2 }),
    Object.freeze({ x: (u.x - v.x) / 2, y: (u.y - v.y) / 2 }),
    Object.freeze({ x: (u.x + v.x) / 2, y: (u.y + v.y) / 2 }),
    Object.freeze({ x: (-u.x + v.x) / 2, y: (-u.y + v.y) / 2 }),
  ]);
}

export function rhombusEditorGuidePath(
  angleDegrees = DEFAULT_RHOMBUS_ANGLE_DEGREES,
  pointA = POINT_A,
  pointB = POINT_B,
) {
  if (!isFinitePoint(pointA) || !isFinitePoint(pointB) || pointsEqual(pointA, pointB)) {
    throw new TypeError("guide endpoints must be distinct finite points");
  }
  const acuteAngle = Math.min(
    resolveRhombusAngleDegrees(angleDegrees),
    180 - resolveRhombusAngleDegrees(angleDegrees),
  );
  const center = midpoint(pointA, pointB);
  const halfDiagonal = Math.hypot(pointB.x - pointA.x, pointB.y - pointA.y) / 2;
  const halfOtherDiagonal = halfDiagonal * Math.tan(acuteAngle * Math.PI / 360);
  const dx = (pointB.x - pointA.x) / (2 * halfDiagonal);
  const dy = (pointB.y - pointA.y) / (2 * halfDiagonal);
  const perpendicular = { x: -dy * halfOtherDiagonal, y: dx * halfOtherDiagonal };
  return `M ${formatNumber(pointA.x)} ${formatNumber(pointA.y)} L ${formatNumber(center.x - perpendicular.x)} ${formatNumber(center.y - perpendicular.y)} L ${formatNumber(pointB.x)} ${formatNumber(pointB.y)} L ${formatNumber(center.x + perpendicular.x)} ${formatNumber(center.y + perpendicular.y)} Z`;
}

export function isFinitePoint(point: unknown): point is Point {
  return point !== null
    && typeof point === "object"
    && "x" in point
    && "y" in point
    && Number.isFinite(point.x)
    && Number.isFinite(point.y);
}

export function clonePoint(point: Readonly<Point>): Point {
  return { x: point.x, y: point.y };
}

export function distanceSquared(left: Readonly<Point>, right: Readonly<Point>): number {
  const dx = right.x - left.x;
  const dy = right.y - left.y;
  return dx * dx + dy * dy;
}

export function pointsEqual(left: Readonly<Point>, right: Readonly<Point>): boolean {
  return left.x === right.x && left.y === right.y;
}

export function filterPoints(points: readonly unknown[], minimumDistance = SAMPLE_DISTANCE): Point[] {
  if (!Array.isArray(points)) {
    throw new TypeError("points must be an array");
  }
  if (!Number.isFinite(minimumDistance) || minimumDistance < 0) {
    throw new RangeError("minimumDistance must be finite and non-negative");
  }

  const valid = points.filter(isFinitePoint);
  if (valid.length === 0) {
    return [];
  }

  const filtered = [clonePoint(valid[0]!)];
  const thresholdSquared = minimumDistance * minimumDistance;
  for (let index = 1; index < valid.length - 1; index += 1) {
    const point = valid[index]!;
    const previous = filtered[filtered.length - 1]!;
    if (distanceSquared(previous, point) >= thresholdSquared) {
      filtered.push(clonePoint(point));
    }
  }

  const finalPoint = valid[valid.length - 1]!;
  const acceptedFinal = filtered[filtered.length - 1]!;
  if (!pointsEqual(acceptedFinal, finalPoint)) {
    filtered.push(clonePoint(finalPoint));
  }
  return filtered;
}

export function orientPointsTowardA(points: readonly unknown[], pointA: Point = POINT_A): Point[] {
  if (!Array.isArray(points) || !isFinitePoint(pointA)) {
    throw new TypeError("points and pointA must contain finite coordinates");
  }
  const oriented = points.filter(isFinitePoint).map(clonePoint);
  if (oriented.length < 2) {
    return oriented;
  }
  const firstDistance = distanceSquared(oriented[0]!, pointA);
  const lastDistance = distanceSquared(oriented[oriented.length - 1]!, pointA);
  return lastDistance < firstDistance ? oriented.reverse() : oriented;
}

function midpoint(left: Readonly<Point>, right: Readonly<Point>): Point {
  return {
    x: (left.x + right.x) / 2,
    y: (left.y + right.y) / 2,
  };
}

function appendLine(commands: PathCommand[], cursor: Point, end: Readonly<Point>): Point {
  if (!pointsEqual(cursor, end)) {
    commands.push({ kind: "line", end: clonePoint(end) });
    return clonePoint(end);
  }
  return cursor;
}

export function buildCompletedPath(
  points: readonly unknown[],
  { pointA = POINT_A, pointB = POINT_B, snapRadius = SNAP_RADIUS }: CompletedPathOptions = {},
): EditorPath {
  if (!Array.isArray(points) || !isFinitePoint(pointA) || !isFinitePoint(pointB)) {
    throw new TypeError("path points and endpoints must contain finite coordinates");
  }
  if (!Number.isFinite(snapRadius) || snapRadius < 0) {
    throw new RangeError("snapRadius must be finite and non-negative");
  }
  if (pointsEqual(pointA, pointB)) {
    throw new RangeError("path endpoints must be distinct");
  }

  const userPoints = points.filter(isFinitePoint).map(clonePoint);
  const commands: PathCommand[] = [];
  let cursor = clonePoint(pointA);
  if (userPoints.length === 0) {
    appendLine(commands, cursor, pointB);
    return { start: clonePoint(pointA), commands };
  }

  const snapSquared = snapRadius * snapRadius;
  if (userPoints.length === 1) {
    let only = userPoints[0]!;
    if (distanceSquared(only, pointA) <= snapSquared) {
      only = clonePoint(pointA);
    } else if (distanceSquared(only, pointB) <= snapSquared) {
      only = clonePoint(pointB);
    }
    cursor = appendLine(commands, cursor, only);
    appendLine(commands, cursor, pointB);
    return { start: clonePoint(pointA), commands };
  }

  if (distanceSquared(userPoints[0]!, pointA) <= snapSquared) {
    userPoints[0] = clonePoint(pointA);
  }
  const lastIndex = userPoints.length - 1;
  if (distanceSquared(userPoints[lastIndex]!, pointB) <= snapSquared) {
    userPoints[lastIndex] = clonePoint(pointB);
  }

  cursor = appendLine(commands, cursor, userPoints[0]!);
  if (userPoints.length === 2) {
    cursor = appendLine(commands, cursor, userPoints[1]!);
  } else {
    for (let index = 1; index < userPoints.length - 1; index += 1) {
      const control = userPoints[index]!;
      const end = midpoint(control, userPoints[index + 1]!);
      commands.push({
        kind: "quadratic",
        control: clonePoint(control),
        end,
      });
      cursor = end;
    }
    const finalUserPoint = userPoints[userPoints.length - 1]!;
    commands.push({
      kind: "quadratic",
      control: clonePoint(finalUserPoint),
      end: clonePoint(finalUserPoint),
    });
    cursor = clonePoint(finalUserPoint);
  }
  appendLine(commands, cursor, pointB);
  return { start: clonePoint(pointA), commands };
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) {
    throw new RangeError("SVG coordinates must be finite");
  }
  const rounded = Math.abs(value) < 1e-10 ? 0 : Number(value.toFixed(6));
  return String(rounded);
}

function formatPoint(point: Readonly<Point>): string {
  return `${formatNumber(point.x)} ${formatNumber(point.y)}`;
}

export function serializePath(path: EditorPath): string {
  if (!path || !isFinitePoint(path.start) || !Array.isArray(path.commands)) {
    throw new TypeError("path must have a finite start and commands array");
  }
  const serialized = [`M ${formatPoint(path.start)}`];
  for (const command of path.commands) {
    if (command?.kind === "line" && isFinitePoint(command.end)) {
      serialized.push(`L ${formatPoint(command.end)}`);
    } else if (
      command?.kind === "quadratic"
      && isFinitePoint(command.control)
      && isFinitePoint(command.end)
    ) {
      serialized.push(`Q ${formatPoint(command.control)} ${formatPoint(command.end)}`);
    } else if (
      command?.kind === "cubic"
      && isFinitePoint(command.control1)
      && isFinitePoint(command.control2)
      && isFinitePoint(command.end)
    ) {
      serialized.push(
        `C ${formatPoint(command.control1)} ${formatPoint(command.control2)} ${formatPoint(command.end)}`,
      );
    } else {
      throw new TypeError("path contains an invalid command");
    }
  }
  return serialized.join(" ");
}

export function mapPointBetweenBaselines(
  point: Point,
  sourceStart: Point,
  sourceEnd: Point,
  targetStart: Point,
  targetEnd: Point,
): Point {
  if (![point, sourceStart, sourceEnd, targetStart, targetEnd].every(isFinitePoint)) {
    throw new TypeError("baseline points must contain finite coordinates");
  }
  const sourceX = sourceEnd.x - sourceStart.x;
  const sourceY = sourceEnd.y - sourceStart.y;
  const sourceLengthSquared = sourceX * sourceX + sourceY * sourceY;
  const targetX = targetEnd.x - targetStart.x;
  const targetY = targetEnd.y - targetStart.y;
  if (sourceLengthSquared <= 0 || targetX * targetX + targetY * targetY <= 0) {
    throw new RangeError("source and target baselines must be distinct");
  }

  const offsetX = point.x - sourceStart.x;
  const offsetY = point.y - sourceStart.y;
  const along = (offsetX * sourceX + offsetY * sourceY) / sourceLengthSquared;
  const perpendicular = (-offsetX * sourceY + offsetY * sourceX) / sourceLengthSquared;
  return {
    x: targetStart.x + along * targetX - perpendicular * targetY,
    y: targetStart.y + along * targetY + perpendicular * targetX,
  };
}

export function transformPath(
  path: EditorPath,
  transformPoint: (point: Point) => Point,
): EditorPath {
  if (typeof transformPoint !== "function") {
    throw new TypeError("transformPoint must be a function");
  }
  return {
    start: transformPoint(path.start),
    commands: path.commands.map((command): PathCommand => {
      if (command.kind === "line") {
        return { kind: "line", end: transformPoint(command.end) };
      }
      if (command.kind === "quadratic") {
        return {
          kind: "quadratic",
          control: transformPoint(command.control),
          end: transformPoint(command.end),
        };
      }
      if (command.kind === "cubic") {
        return {
          kind: "cubic",
          control1: transformPoint(command.control1),
          control2: transformPoint(command.control2),
          end: transformPoint(command.end),
        };
      }
      throw new TypeError("path contains an invalid command");
    }),
  };
}

export function normalizeEditorPath(
  path: EditorPath,
  pointA: Point = POINT_A,
  pointB: Point = POINT_B,
): EditorPath {
  return transformPath(path, (point) => mapPointBetweenBaselines(
    point,
    pointA,
    pointB,
    { x: 0, y: 0 },
    { x: 1, y: 0 },
  ));
}

export function reflectPathAcrossBaseline(path: EditorPath, start: Point, end: Point): EditorPath {
  if (!isFinitePoint(start) || !isFinitePoint(end) || pointsEqual(start, end)) {
    throw new TypeError("reflection baseline endpoints must be distinct finite points");
  }
  return transformPath(path, (point) => {
    const local = mapPointBetweenBaselines(
      point,
      start,
      end,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    );
    return mapPointBetweenBaselines(
      { x: local.x, y: -local.y },
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      start,
      end,
    );
  });
}

function bitSign(tileType: number, bit: number): EdgeSign {
  return (tileType & (1 << bit)) === 0 ? -1 : 1;
}

function hexTileEdges(tileType: number): EdgeLabel[] {
  if (!Number.isInteger(tileType) || tileType < 0 || tileType > 7) {
    throw new RangeError("tileType must be an integer from 0 through 7");
  }
  const s0 = bitSign(tileType, 0);
  const s1 = bitSign(tileType, 1);
  const s2 = bitSign(tileType, 2);
  return [
    { color: "red", sign: s0 },
    { color: "red", sign: s1 },
    { color: "red", sign: s2 },
    { color: "blue", sign: -s2 as EdgeSign },
    { color: "blue", sign: -s1 as EdgeSign },
    { color: "blue", sign: -s0 as EdgeSign },
  ];
}

function squareTileEdges(tileType: number): EdgeLabel[] {
  if (!Number.isInteger(tileType) || tileType < 0 || tileType > 3) {
    throw new RangeError("tileType must be an integer from 0 through 3");
  }
  const s0 = bitSign(tileType, 0);
  const s1 = bitSign(tileType, 1);
  return [
    { color: "red", sign: s0 },
    { color: "red", sign: s1 },
    { color: "blue", sign: -s1 as EdgeSign },
    { color: "blue", sign: -s0 as EdgeSign },
  ];
}

function rhombusTileEdges(tileType: number): EdgeLabel[] {
  if (!Number.isInteger(tileType) || tileType < 0 || tileType > 1) {
    throw new RangeError("tileType must be an integer from 0 through 1");
  }
  const sign: EdgeSign = tileType === 0 ? 1 : -1;
  return [
    { color: "red", sign },
    { color: "red", sign: -sign as EdgeSign },
    { color: "blue", sign },
    { color: "blue", sign: -sign as EdgeSign },
  ];
}

export const HEX_PREVIEW_SYSTEM: PreviewSystem = Object.freeze({
  shape: "hex",
  vertices: HEX_VERTICES,
  typeCount: 8,
  minimumHalfExtent: 1.08,
  tileEdges: hexTileEdges,
});

export const SQUARE_PREVIEW_SYSTEM: PreviewSystem = Object.freeze({
  shape: "square",
  vertices: SQUARE_VERTICES,
  typeCount: 4,
  minimumHalfExtent: 0.58,
  tileEdges: squareTileEdges,
});

export function rhombusPreviewSystem(angleDegrees = DEFAULT_RHOMBUS_ANGLE_DEGREES): PreviewSystem {
  const resolvedAngle = resolveRhombusAngleDegrees(angleDegrees);
  return Object.freeze({
    shape: "rhombus",
    angleDegrees: resolvedAngle,
    vertices: rhombusVertices(resolvedAngle),
    typeCount: 2,
    minimumHalfExtent: 0.58,
    tileEdges: rhombusTileEdges,
  });
}

export function previewSystem(
  shape: TileShape = "hex",
  rhombusAngleDegrees = DEFAULT_RHOMBUS_ANGLE_DEGREES,
): PreviewSystem {
  if (shape === "hex") {
    return HEX_PREVIEW_SYSTEM;
  }
  if (shape === "square") {
    return SQUARE_PREVIEW_SYSTEM;
  }
  if (shape === "rhombus") {
    return rhombusPreviewSystem(rhombusAngleDegrees);
  }
  throw new RangeError('shape must be "hex", "square", or "rhombus"');
}

export function tileEdges(tileType: number, system: PreviewSystem = HEX_PREVIEW_SYSTEM): EdgeLabel[] {
  return system.tileEdges(tileType);
}

export function edgeMatrix(
  start: Point,
  end: Point,
  color: EdgeColor,
  sign: EdgeSign,
): TransformMatrix {
  if (!isFinitePoint(start) || !isFinitePoint(end)) {
    throw new TypeError("edge endpoints must contain finite coordinates");
  }
  if (color !== "red" && color !== "blue") {
    throw new RangeError("edge color must be red or blue");
  }
  if (sign !== -1 && sign !== 1) {
    throw new RangeError("edge sign must be -1 or 1");
  }
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (dx * dx + dy * dy <= 0) {
    throw new RangeError("edge endpoints must be distinct");
  }

  if (sign === 1 && color === "red") {
    return { a: dx, b: dy, c: -dy, d: dx, e: start.x, f: start.y };
  }
  if (sign === 1) {
    return { a: dx, b: dy, c: dy, d: -dx, e: start.x, f: start.y };
  }
  if (color === "red") {
    return { a: -dx, b: -dy, c: dy, d: -dx, e: end.x, f: end.y };
  }
  return { a: -dx, b: -dy, c: -dy, d: dx, e: end.x, f: end.y };
}

export function edgePlacementMatrix(start: Point, end: Point, sign: EdgeSign): TransformMatrix {
  if (!isFinitePoint(start) || !isFinitePoint(end)) {
    throw new TypeError("edge endpoints must contain finite coordinates");
  }
  if (sign !== -1 && sign !== 1) {
    throw new RangeError("edge sign must be -1 or 1");
  }
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (dx * dx + dy * dy <= 0) {
    throw new RangeError("edge endpoints must be distinct");
  }
  return sign === 1
    ? { a: dx, b: dy, c: -dy, d: dx, e: start.x, f: start.y }
    : { a: -dx, b: -dy, c: dy, d: -dx, e: end.x, f: end.y };
}

export function transformMatrixPoint(matrix: TransformMatrix, point: Point): Point {
  if (!matrix || !isFinitePoint(point)) {
    throw new TypeError("matrix and point are required");
  }
  const values = [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f];
  if (!values.every(Number.isFinite)) {
    throw new RangeError("matrix values must be finite");
  }
  return {
    x: matrix.a * point.x + matrix.c * point.y + matrix.e,
    y: matrix.b * point.x + matrix.d * point.y + matrix.f,
  };
}

export function matrixAttribute(matrix: TransformMatrix): string {
  return `matrix(${[
    matrix.a,
    matrix.b,
    matrix.c,
    matrix.d,
    matrix.e,
    matrix.f,
  ].map(formatNumber).join(" ")})`;
}

export function pathControlPoints(path: EditorPath): Point[] {
  const points = [clonePoint(path.start)];
  for (const command of path.commands) {
    if (command.kind === "quadratic") {
      points.push(clonePoint(command.control));
    } else if (command.kind === "cubic") {
      points.push(clonePoint(command.control1), clonePoint(command.control2));
    }
    points.push(clonePoint(command.end));
  }
  return points;
}

function cloneNode(node: PathNode): PathNode {
  return {
    anchor: clonePoint(node.anchor),
    incoming: clonePoint(node.incoming),
    outgoing: clonePoint(node.outgoing),
  };
}

export function createBaselineNodes(pointA: Point = POINT_A, pointB: Point = POINT_B): PathNode[] {
  if (!isFinitePoint(pointA) || !isFinitePoint(pointB) || pointsEqual(pointA, pointB)) {
    throw new TypeError("baseline endpoints must be distinct finite points");
  }
  return [
    { anchor: clonePoint(pointA), incoming: clonePoint(pointA), outgoing: clonePoint(pointA) },
    { anchor: clonePoint(pointB), incoming: clonePoint(pointB), outgoing: clonePoint(pointB) },
  ];
}

export function cloneNodes(nodes: PathNode[]): PathNode[] {
  validateNodes(nodes);
  return nodes.map(cloneNode);
}

export function validateNodes(
  nodes: PathNode[],
  pointA: Point = POINT_A,
  pointB: Point = POINT_B,
): PathNode[] {
  if (!Array.isArray(nodes) || nodes.length < 2) {
    throw new TypeError("path nodes must contain at least A and B");
  }
  for (const node of nodes) {
    if (!node || !isFinitePoint(node.anchor) || !isFinitePoint(node.incoming)
      || !isFinitePoint(node.outgoing)) {
      throw new TypeError("path nodes must contain finite anchors and handles");
    }
  }
  if (!pointsEqual(nodes[0]!.anchor, pointA)
    || !pointsEqual(nodes[nodes.length - 1]!.anchor, pointB)) {
    throw new RangeError("path nodes must begin at A and end at B");
  }
  return nodes;
}

export function isHandleCollapsed(node: PathNode, handle: Handle): boolean {
  if (!node || (handle !== "incoming" && handle !== "outgoing")) {
    throw new TypeError("node and handle are required");
  }
  return pointsEqual(node.anchor, node[handle]);
}

export function nodesToPath(nodes: PathNode[]): EditorPath {
  validateNodes(nodes);
  return {
    start: clonePoint(nodes[0]!.anchor),
    commands: nodes.slice(1).map((node, index) => ({
      kind: "cubic",
      control1: clonePoint(nodes[index]!.outgoing),
      control2: clonePoint(node.incoming),
      end: clonePoint(node.anchor),
    })),
  };
}

export function lerpPoint(left: Point, right: Point, t: number): Point {
  if (!isFinitePoint(left) || !isFinitePoint(right) || !Number.isFinite(t)) {
    throw new TypeError("lerp requires finite points and parameter");
  }
  return {
    x: left.x + (right.x - left.x) * t,
    y: left.y + (right.y - left.y) * t,
  };
}

export interface CubicSegment {
  start: Point;
  control1: Point;
  control2: Point;
  end: Point;
}

export function cubicPoint(segment: CubicSegment, t: number): Point {
  if (!segment || ![segment.start, segment.control1, segment.control2, segment.end]
    .every(isFinitePoint) || !Number.isFinite(t)) {
    throw new TypeError("cubic segment and finite parameter are required");
  }
  const clamped = Math.max(0, Math.min(1, t));
  const oneMinus = 1 - clamped;
  const b0 = oneMinus ** 3;
  const b1 = 3 * oneMinus ** 2 * clamped;
  const b2 = 3 * oneMinus * clamped ** 2;
  const b3 = clamped ** 3;
  return {
    x: b0 * segment.start.x + b1 * segment.control1.x
      + b2 * segment.control2.x + b3 * segment.end.x,
    y: b0 * segment.start.y + b1 * segment.control1.y
      + b2 * segment.control2.y + b3 * segment.end.y,
  };
}

function cubicDerivative(segment: CubicSegment, t: number): Point {
  const oneMinus = 1 - t;
  return {
    x: 3 * oneMinus ** 2 * (segment.control1.x - segment.start.x)
      + 6 * oneMinus * t * (segment.control2.x - segment.control1.x)
      + 3 * t ** 2 * (segment.end.x - segment.control2.x),
    y: 3 * oneMinus ** 2 * (segment.control1.y - segment.start.y)
      + 6 * oneMinus * t * (segment.control2.y - segment.control1.y)
      + 3 * t ** 2 * (segment.end.y - segment.control2.y),
  };
}

function cubicSecondDerivative(segment: CubicSegment, t: number): Point {
  return {
    x: 6 * (1 - t) * (segment.control2.x - 2 * segment.control1.x + segment.start.x)
      + 6 * t * (segment.end.x - 2 * segment.control2.x + segment.control1.x),
    y: 6 * (1 - t) * (segment.control2.y - 2 * segment.control1.y + segment.start.y)
      + 6 * t * (segment.end.y - 2 * segment.control2.y + segment.control1.y),
  };
}

export function closestCubicParameter(
  segment: CubicSegment,
  point: Point,
  sampleCount = 32,
): number {
  if (!isFinitePoint(point) || !Number.isInteger(sampleCount) || sampleCount < 4) {
    throw new TypeError("closest-point search requires a point and at least four samples");
  }
  cubicPoint(segment, 0);
  let bestIndex = 0;
  let bestDistance = Infinity;
  for (let index = 0; index <= sampleCount; index += 1) {
    const t = index / sampleCount;
    const distance = distanceSquared(cubicPoint(segment, t), point);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  }

  const minimum = Math.max(0, (bestIndex - 1) / sampleCount);
  const maximum = Math.min(1, (bestIndex + 1) / sampleCount);
  let t = bestIndex / sampleCount;
  for (let iteration = 0; iteration < 8; iteration += 1) {
    const curve = cubicPoint(segment, t);
    const first = cubicDerivative(segment, t);
    const second = cubicSecondDerivative(segment, t);
    const offsetX = curve.x - point.x;
    const offsetY = curve.y - point.y;
    const numerator = offsetX * first.x + offsetY * first.y;
    const denominator = first.x ** 2 + first.y ** 2
      + offsetX * second.x + offsetY * second.y;
    if (!Number.isFinite(denominator) || Math.abs(denominator) < 1e-12) {
      break;
    }
    const next = Math.max(minimum, Math.min(maximum, t - numerator / denominator));
    if (Math.abs(next - t) < 1e-8) {
      t = next;
      break;
    }
    t = next;
  }

  const candidates = [minimum, t, maximum, 0, 1];
  return candidates.reduce((best, candidate) => (
    distanceSquared(cubicPoint(segment, candidate), point)
      < distanceSquared(cubicPoint(segment, best), point) ? candidate : best
  ), t);
}

export function segmentFromNodes(nodes: PathNode[], segmentIndex: number): CubicSegment {
  validateNodes(nodes);
  if (!Number.isInteger(segmentIndex) || segmentIndex < 0 || segmentIndex >= nodes.length - 1) {
    throw new RangeError("segment index is out of range");
  }
  return {
    start: clonePoint(nodes[segmentIndex]!.anchor),
    control1: clonePoint(nodes[segmentIndex]!.outgoing),
    control2: clonePoint(nodes[segmentIndex + 1]!.incoming),
    end: clonePoint(nodes[segmentIndex + 1]!.anchor),
  };
}

export function splitSegment(nodes: PathNode[], segmentIndex: number, t: number): PathNode[] {
  const segment = segmentFromNodes(nodes, segmentIndex);
  if (!Number.isFinite(t) || t <= INSERT_ENDPOINT_EPSILON || t >= 1 - INSERT_ENDPOINT_EPSILON) {
    throw new RangeError("split parameter must be inside the segment");
  }
  const q0 = lerpPoint(segment.start, segment.control1, t);
  const q1 = lerpPoint(segment.control1, segment.control2, t);
  const q2 = lerpPoint(segment.control2, segment.end, t);
  const r0 = lerpPoint(q0, q1, t);
  const r1 = lerpPoint(q1, q2, t);
  const anchor = lerpPoint(r0, r1, t);
  const result = nodes.map(cloneNode);
  result[segmentIndex]!.outgoing = q0;
  result[segmentIndex + 1]!.incoming = q2;
  result.splice(segmentIndex + 1, 0, { anchor, incoming: r0, outgoing: r1 });
  return validateNodes(result);
}

function translatedPoint(point: Point, delta: Point): Point {
  if (!isFinitePoint(delta)) {
    throw new TypeError("edit delta must be finite");
  }
  return { x: point.x + delta.x, y: point.y + delta.y };
}

export function moveAnchor(nodes: PathNode[], nodeIndex: number, delta: Point): PathNode[] {
  validateNodes(nodes);
  if (!Number.isInteger(nodeIndex) || nodeIndex <= 0 || nodeIndex >= nodes.length - 1) {
    throw new RangeError("only interior anchors can move");
  }
  const result = nodes.map(cloneNode);
  const node = result[nodeIndex]!;
  node.anchor = translatedPoint(node.anchor, delta);
  node.incoming = translatedPoint(node.incoming, delta);
  node.outgoing = translatedPoint(node.outgoing, delta);
  return validateNodes(result);
}

export function moveHandle(
  nodes: PathNode[],
  nodeIndex: number,
  handle: Handle,
  point: Point,
): PathNode[] {
  validateNodes(nodes);
  if (!Number.isInteger(nodeIndex) || nodeIndex < 0 || nodeIndex >= nodes.length
    || (handle !== "incoming" && handle !== "outgoing") || !isFinitePoint(point)) {
    throw new RangeError("handle target is invalid");
  }
  const result = nodes.map(cloneNode);
  result[nodeIndex]![handle] = clonePoint(point);
  return validateNodes(result);
}

export function collapseHandle(nodes: PathNode[], nodeIndex: number, handle: Handle): PathNode[] {
  validateNodes(nodes);
  if (!Number.isInteger(nodeIndex) || nodeIndex < 0 || nodeIndex >= nodes.length
    || (handle !== "incoming" && handle !== "outgoing")) {
    throw new RangeError("handle target is invalid");
  }
  const result = nodes.map(cloneNode);
  result[nodeIndex]![handle] = clonePoint(result[nodeIndex]!.anchor);
  return validateNodes(result);
}

export function deleteNode(nodes: PathNode[], nodeIndex: number): PathNode[] {
  validateNodes(nodes);
  if (!Number.isInteger(nodeIndex) || nodeIndex <= 0 || nodeIndex >= nodes.length - 1) {
    throw new RangeError("only interior anchors can be deleted");
  }
  const result = nodes.map(cloneNode);
  result.splice(nodeIndex, 1);
  return validateNodes(result);
}

export function reshapeSegment(
  nodes: PathNode[],
  segmentIndex: number,
  t: number,
  delta: Point,
): PathNode[] {
  segmentFromNodes(nodes, segmentIndex);
  if (!Number.isFinite(t) || t <= 0 || t >= 1 || !isFinitePoint(delta)) {
    throw new RangeError("curve reshape requires an interior parameter and finite delta");
  }
  const oneMinus = 1 - t;
  const weight1 = 3 * oneMinus ** 2 * t;
  const weight2 = 3 * oneMinus * t ** 2;
  const denominator = weight1 ** 2 + weight2 ** 2;
  if (denominator < CURVE_DRAG_MIN_WEIGHT) {
    throw new RangeError("curve point is too close to an anchor to reshape safely");
  }
  const result = nodes.map(cloneNode);
  result[segmentIndex]!.outgoing = translatedPoint(
    result[segmentIndex]!.outgoing,
    { x: delta.x * weight1 / denominator, y: delta.y * weight1 / denominator },
  );
  result[segmentIndex + 1]!.incoming = translatedPoint(
    result[segmentIndex + 1]!.incoming,
    { x: delta.x * weight2 / denominator, y: delta.y * weight2 / denominator },
  );
  return validateNodes(result);
}

export function previewViewBox(
  path: EditorPath,
  {
    bluePath = reflectPathAcrossBaseline(path, { x: 0, y: 0 }, { x: 1, y: 0 }),
    padding = 0.14,
    strokeWidth = 0.045,
    system = HEX_PREVIEW_SYSTEM,
  }: PreviewViewBoxOptions = {},
): string {
  if (!Number.isFinite(padding) || padding < 0 || !Number.isFinite(strokeWidth) || strokeWidth < 0) {
    throw new RangeError("preview padding and stroke width must be non-negative");
  }
  const sourcePoints = {
    red: pathControlPoints(path),
    blue: pathControlPoints(bluePath),
  };
  const xs = system.vertices.map(({ x }) => x);
  const ys = system.vertices.map(({ y }) => y);
  let minX = Math.min(...xs);
  let minY = Math.min(...ys);
  let maxX = Math.max(...xs);
  let maxY = Math.max(...ys);

  for (let tileType = 0; tileType < system.typeCount; tileType += 1) {
    const edges = tileEdges(tileType, system);
    for (let direction = 0; direction < system.vertices.length; direction += 1) {
      const start = system.vertices[direction]!;
      const end = system.vertices[(direction + 1) % system.vertices.length]!;
      const label = edges[direction]!;
      const matrix = edgePlacementMatrix(start, end, label.sign);
      for (const sourcePoint of sourcePoints[label.color]) {
        const point = transformMatrixPoint(matrix, sourcePoint);
        minX = Math.min(minX, point.x);
        minY = Math.min(minY, point.y);
        maxX = Math.max(maxX, point.x);
        maxY = Math.max(maxY, point.y);
      }
    }
  }

  const inset = padding + strokeWidth / 2;
  minX = Math.min(minX, -system.minimumHalfExtent);
  minY = Math.min(minY, -system.minimumHalfExtent);
  maxX = Math.max(maxX, system.minimumHalfExtent);
  maxY = Math.max(maxY, system.minimumHalfExtent);
  minX -= inset;
  minY -= inset;
  maxX += inset;
  maxY += inset;
  return `${formatNumber(minX)} ${formatNumber(minY)} ${formatNumber(maxX - minX)} ${formatNumber(maxY - minY)}`;
}
