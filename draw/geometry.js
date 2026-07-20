export const EDITOR_VIEW_BOX = Object.freeze({ width: 320, height: 220 });
export const POINT_A = Object.freeze({ x: 40, y: 110 });
export const POINT_B = Object.freeze({ x: 280, y: 110 });
export const SAMPLE_DISTANCE = 2;
export const SNAP_RADIUS = 8;

const SQRT_3 = Math.sqrt(3);
export const HEX_VERTICES = Object.freeze([
  Object.freeze({ x: 1, y: 0 }),
  Object.freeze({ x: 0.5, y: SQRT_3 / 2 }),
  Object.freeze({ x: -0.5, y: SQRT_3 / 2 }),
  Object.freeze({ x: -1, y: 0 }),
  Object.freeze({ x: -0.5, y: -SQRT_3 / 2 }),
  Object.freeze({ x: 0.5, y: -SQRT_3 / 2 }),
]);

function isFinitePoint(point) {
  return point !== null
    && typeof point === "object"
    && Number.isFinite(point.x)
    && Number.isFinite(point.y);
}

function clonePoint(point) {
  return { x: point.x, y: point.y };
}

function distanceSquared(left, right) {
  const dx = right.x - left.x;
  const dy = right.y - left.y;
  return dx * dx + dy * dy;
}

function pointsEqual(left, right) {
  return left.x === right.x && left.y === right.y;
}

export function filterPoints(points, minimumDistance = SAMPLE_DISTANCE) {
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

  const filtered = [clonePoint(valid[0])];
  const thresholdSquared = minimumDistance * minimumDistance;
  for (let index = 1; index < valid.length - 1; index += 1) {
    const point = valid[index];
    const previous = filtered[filtered.length - 1];
    if (distanceSquared(previous, point) >= thresholdSquared) {
      filtered.push(clonePoint(point));
    }
  }

  const finalPoint = valid[valid.length - 1];
  const acceptedFinal = filtered[filtered.length - 1];
  if (!pointsEqual(acceptedFinal, finalPoint)) {
    filtered.push(clonePoint(finalPoint));
  }
  return filtered;
}

export function orientPointsTowardA(points, pointA = POINT_A) {
  if (!Array.isArray(points) || !isFinitePoint(pointA)) {
    throw new TypeError("points and pointA must contain finite coordinates");
  }
  const oriented = points.filter(isFinitePoint).map(clonePoint);
  if (oriented.length < 2) {
    return oriented;
  }
  const firstDistance = distanceSquared(oriented[0], pointA);
  const lastDistance = distanceSquared(oriented[oriented.length - 1], pointA);
  return lastDistance < firstDistance ? oriented.reverse() : oriented;
}

function midpoint(left, right) {
  return {
    x: (left.x + right.x) / 2,
    y: (left.y + right.y) / 2,
  };
}

function appendLine(commands, cursor, end) {
  if (!pointsEqual(cursor, end)) {
    commands.push({ kind: "line", end: clonePoint(end) });
    return clonePoint(end);
  }
  return cursor;
}

export function buildCompletedPath(
  points,
  { pointA = POINT_A, pointB = POINT_B, snapRadius = SNAP_RADIUS } = {},
) {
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
  const commands = [];
  let cursor = clonePoint(pointA);
  if (userPoints.length === 0) {
    appendLine(commands, cursor, pointB);
    return { start: clonePoint(pointA), commands };
  }

  const snapSquared = snapRadius * snapRadius;
  if (userPoints.length === 1) {
    let only = userPoints[0];
    if (distanceSquared(only, pointA) <= snapSquared) {
      only = clonePoint(pointA);
    } else if (distanceSquared(only, pointB) <= snapSquared) {
      only = clonePoint(pointB);
    }
    cursor = appendLine(commands, cursor, only);
    appendLine(commands, cursor, pointB);
    return { start: clonePoint(pointA), commands };
  }

  if (distanceSquared(userPoints[0], pointA) <= snapSquared) {
    userPoints[0] = clonePoint(pointA);
  }
  const lastIndex = userPoints.length - 1;
  if (distanceSquared(userPoints[lastIndex], pointB) <= snapSquared) {
    userPoints[lastIndex] = clonePoint(pointB);
  }

  cursor = appendLine(commands, cursor, userPoints[0]);
  if (userPoints.length === 2) {
    cursor = appendLine(commands, cursor, userPoints[1]);
  } else {
    for (let index = 1; index < userPoints.length - 1; index += 1) {
      const control = userPoints[index];
      const end = midpoint(control, userPoints[index + 1]);
      commands.push({
        kind: "quadratic",
        control: clonePoint(control),
        end,
      });
      cursor = end;
    }
    const finalUserPoint = userPoints[userPoints.length - 1];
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

export function formatNumber(value) {
  if (!Number.isFinite(value)) {
    throw new RangeError("SVG coordinates must be finite");
  }
  const rounded = Math.abs(value) < 1e-10 ? 0 : Number(value.toFixed(6));
  return String(rounded);
}

function formatPoint(point) {
  return `${formatNumber(point.x)} ${formatNumber(point.y)}`;
}

export function serializePath(path) {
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
    } else {
      throw new TypeError("path contains an invalid command");
    }
  }
  return serialized.join(" ");
}

export function mapPointBetweenBaselines(point, sourceStart, sourceEnd, targetStart, targetEnd) {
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

export function transformPath(path, transformPoint) {
  if (typeof transformPoint !== "function") {
    throw new TypeError("transformPoint must be a function");
  }
  return {
    start: transformPoint(path.start),
    commands: path.commands.map((command) => command.kind === "line"
      ? { kind: "line", end: transformPoint(command.end) }
      : {
          kind: "quadratic",
          control: transformPoint(command.control),
          end: transformPoint(command.end),
        }),
  };
}

export function normalizeEditorPath(path, pointA = POINT_A, pointB = POINT_B) {
  return transformPath(path, (point) => mapPointBetweenBaselines(
    point,
    pointA,
    pointB,
    { x: 0, y: 0 },
    { x: 1, y: 0 },
  ));
}

function bitSign(tileType, bit) {
  return (tileType & (1 << bit)) === 0 ? -1 : 1;
}

export function tileEdges(tileType) {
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
    { color: "blue", sign: -s2 },
    { color: "blue", sign: -s1 },
    { color: "blue", sign: -s0 },
  ];
}

export function edgeMatrix(start, end, color, sign) {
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

export function transformMatrixPoint(matrix, point) {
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

export function matrixAttribute(matrix) {
  return `matrix(${[
    matrix.a,
    matrix.b,
    matrix.c,
    matrix.d,
    matrix.e,
    matrix.f,
  ].map(formatNumber).join(" ")})`;
}

export function pathControlPoints(path) {
  const points = [clonePoint(path.start)];
  for (const command of path.commands) {
    if (command.kind === "quadratic") {
      points.push(clonePoint(command.control));
    }
    points.push(clonePoint(command.end));
  }
  return points;
}

export function previewViewBox(path, { padding = 0.14, strokeWidth = 0.045 } = {}) {
  if (!Number.isFinite(padding) || padding < 0 || !Number.isFinite(strokeWidth) || strokeWidth < 0) {
    throw new RangeError("preview padding and stroke width must be non-negative");
  }
  const sourcePoints = pathControlPoints(path);
  let minX = -1;
  let minY = -SQRT_3 / 2;
  let maxX = 1;
  let maxY = SQRT_3 / 2;

  for (let tileType = 0; tileType < 8; tileType += 1) {
    const edges = tileEdges(tileType);
    for (let direction = 0; direction < 6; direction += 1) {
      const start = HEX_VERTICES[direction];
      const end = HEX_VERTICES[(direction + 1) % 6];
      const label = edges[direction];
      const matrix = edgeMatrix(start, end, label.color, label.sign);
      for (const sourcePoint of sourcePoints) {
        const point = transformMatrixPoint(matrix, sourcePoint);
        minX = Math.min(minX, point.x);
        minY = Math.min(minY, point.y);
        maxX = Math.max(maxX, point.x);
        maxY = Math.max(maxY, point.y);
      }
    }
  }

  const inset = padding + strokeWidth / 2;
  minX = Math.min(minX, -1.08) - inset;
  minY = Math.min(minY, -1.08) - inset;
  maxX = Math.max(maxX, 1.08) + inset;
  maxY = Math.max(maxY, 1.08) + inset;
  return `${formatNumber(minX)} ${formatNumber(minY)} ${formatNumber(maxX - minX)} ${formatNumber(maxY - minY)}`;
}
