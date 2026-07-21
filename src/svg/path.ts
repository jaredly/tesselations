export interface PathPoint {
  readonly x: number;
  readonly y: number;
}

export type PathCommand =
  | { readonly kind: "line"; readonly end: PathPoint }
  | {
    readonly kind: "cubic";
    readonly control1: PathPoint;
    readonly control2: PathPoint;
    readonly end: PathPoint;
  };

export interface OpenPath {
  readonly start: PathPoint;
  readonly commands: readonly PathCommand[];
}

const NUMBER_PATTERN = /^[+-]?(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?/;
const SUPPORTED_COMMANDS = new Set(["M", "m", "L", "l", "Q", "q", "C", "c"]);

type PathToken =
  | { readonly type: "command"; readonly value: string; readonly index: number }
  | { readonly type: "number"; readonly value: number; readonly index: number };

export const p0 = Object.freeze({ x: -0.20248701, y: -7.888353 });
export const p1 = Object.freeze({ x: 12.621706, y: -7.888353 });

export const fundamentalOpenPath: OpenPath = Object.freeze({
  start: p0,
  commands: Object.freeze([
    {
      kind: "cubic",
      control1: { x: 3.0053696, y: -8.2234347 },
      control2: { x: 6.574241, y: -10.352643 },
      end: { x: 6.3590275, y: -14.768381 },
    },
    { kind: "line", end: { x: 7.344127, y: -15.574222 } },
    { kind: "line", end: { x: 8.1075242, y: -15.204665 } },
    { kind: "line", end: { x: 8.9581849, y: -10.170702 } },
    { kind: "line", end: { x: 5.3273362, y: -7.0966005 } },
    { kind: "line", end: { x: 5.4503807, y: -4.9426271 } },
    {
      kind: "cubic",
      control1: { x: 7.7000922, y: -6.4771975 },
      control2: { x: 9.860729, y: -7.9637461 },
      end: p1,
    },
  ] satisfies readonly PathCommand[]),
});

function tokenizePathData(pathData: string): readonly PathToken[] {
  if (pathData.trim().length === 0) {
    throw new Error("SVG path data must not be empty");
  }
  const tokens: PathToken[] = [];
  let index = 0;
  while (index < pathData.length) {
    const character = pathData[index];
    if (character === undefined) {
      break;
    }
    if (/\s|,/.test(character)) {
      index += 1;
      continue;
    }
    if (/[A-Za-z]/.test(character)) {
      tokens.push({ type: "command", value: character, index });
      index += 1;
      continue;
    }
    const match = pathData.slice(index).match(NUMBER_PATTERN);
    if (match === null) {
      throw new Error(`Invalid SVG path data near character ${index + 1}`);
    }
    const value = Number(match[0]);
    if (!Number.isFinite(value)) {
      throw new Error("SVG path coordinates must be finite");
    }
    tokens.push({ type: "number", value, index });
    index += match[0].length;
  }
  return tokens;
}

function translatedPoint(start: PathPoint, x: number, y: number, relative: boolean): PathPoint {
  return relative ? { x: start.x + x, y: start.y + y } : { x, y };
}

export function parseOpenPathData(pathData: string): OpenPath {
  if (typeof pathData !== "string") {
    throw new TypeError("SVG path data must be a string");
  }
  const tokens = tokenizePathData(pathData);
  const commands: PathCommand[] = [];
  let tokenIndex = 0;
  let command: string | undefined;
  let current: PathPoint = { x: 0, y: 0 };
  let start: PathPoint | undefined;

  function nextNumber(commandName: string): number {
    const token = tokens[tokenIndex];
    if (token === undefined || token.type !== "number") {
      throw new Error(`SVG command ${commandName} has incomplete coordinates`);
    }
    tokenIndex += 1;
    return token.value;
  }

  while (tokenIndex < tokens.length) {
    const token = tokens[tokenIndex];
    if (token === undefined) {
      break;
    }
    if (token.type === "command") {
      command = token.value;
      tokenIndex += 1;
      if (!SUPPORTED_COMMANDS.has(command)) {
        throw new Error(`SVG command ${command} is not supported`);
      }
    } else if (command === undefined) {
      throw new Error("SVG path data must begin with M or m");
    }

    if (command === "M" || command === "m") {
      if (start !== undefined) {
        throw new Error("SVG path data must contain one continuous subpath");
      }
      const relative = command === "m";
      current = translatedPoint(current, nextNumber(command), nextNumber(command), relative);
      start = current;
      command = relative ? "l" : "L";
      continue;
    }

    if (start === undefined || command === undefined) {
      throw new Error("SVG path data must begin with M or m");
    }
    const relative = command === command.toLowerCase();
    const upper = command.toUpperCase();
    const next = tokens[tokenIndex];
    if (next === undefined || next.type === "command") {
      throw new Error(`SVG command ${command} requires coordinates`);
    }

    while (tokens[tokenIndex]?.type === "number") {
      const segmentStart = current;
      if (upper === "L") {
        const end = translatedPoint(
          segmentStart,
          nextNumber(command),
          nextNumber(command),
          relative,
        );
        commands.push({ kind: "line", end });
        current = end;
        continue;
      }
      if (upper === "Q") {
        const control = translatedPoint(
          segmentStart,
          nextNumber(command),
          nextNumber(command),
          relative,
        );
        const end = translatedPoint(
          segmentStart,
          nextNumber(command),
          nextNumber(command),
          relative,
        );
        commands.push({
          kind: "cubic",
          control1: {
            x: segmentStart.x + (2 / 3) * (control.x - segmentStart.x),
            y: segmentStart.y + (2 / 3) * (control.y - segmentStart.y),
          },
          control2: {
            x: end.x + (2 / 3) * (control.x - end.x),
            y: end.y + (2 / 3) * (control.y - end.y),
          },
          end,
        });
        current = end;
        continue;
      }
      const control1 = translatedPoint(
        segmentStart,
        nextNumber(command),
        nextNumber(command),
        relative,
      );
      const control2 = translatedPoint(
        segmentStart,
        nextNumber(command),
        nextNumber(command),
        relative,
      );
      const end = translatedPoint(
        segmentStart,
        nextNumber(command),
        nextNumber(command),
        relative,
      );
      commands.push({ kind: "cubic", control1, control2, end });
      current = end;
    }
  }

  if (start === undefined) {
    throw new Error("SVG path data must begin with M or m");
  }
  if (commands.length === 0) {
    throw new Error("SVG path data must contain at least one segment");
  }
  if (current.x === start.x && current.y === start.y) {
    throw new Error("SVG path data must have distinct start and end points");
  }
  return { start, commands };
}

export function pathEnd(path: OpenPath): PathPoint {
  return path.commands.at(-1)?.end ?? path.start;
}

function mapPointBetweenBaselines(
  point: PathPoint,
  sourceStart: PathPoint,
  sourceEnd: PathPoint,
  targetStart: PathPoint,
  targetEnd: PathPoint,
): PathPoint {
  const sourceX = sourceEnd.x - sourceStart.x;
  const sourceY = sourceEnd.y - sourceStart.y;
  const sourceLengthSquared = sourceX * sourceX + sourceY * sourceY;
  const targetX = targetEnd.x - targetStart.x;
  const targetY = targetEnd.y - targetStart.y;
  if (!Number.isFinite(sourceLengthSquared) || sourceLengthSquared <= 0) {
    throw new RangeError("A source baseline must have distinct finite endpoints");
  }
  const offsetX = point.x - sourceStart.x;
  const offsetY = point.y - sourceStart.y;
  const along = (offsetX * sourceX + offsetY * sourceY) / sourceLengthSquared;
  const perpendicular = (-offsetX * sourceY + offsetY * sourceX) / sourceLengthSquared;
  const result = {
    x: targetStart.x + along * targetX - perpendicular * targetY,
    y: targetStart.y + along * targetY + perpendicular * targetX,
  };
  if (!Number.isFinite(result.x) || !Number.isFinite(result.y)) {
    throw new RangeError("Normalized SVG path coordinates must be finite");
  }
  return result;
}

export function normalizeOpenPath(path: OpenPath): OpenPath {
  const sourceEnd = pathEnd(path);
  const transform = (point: PathPoint): PathPoint => mapPointBetweenBaselines(
    point,
    path.start,
    sourceEnd,
    p0,
    p1,
  );
  const commands = path.commands.map((command): PathCommand => (
    command.kind === "line"
      ? { kind: "line", end: transform(command.end) }
      : {
        kind: "cubic",
        control1: transform(command.control1),
        control2: transform(command.control2),
        end: transform(command.end),
      }
  ));
  const final = commands.at(-1);
  if (final === undefined) {
    throw new RangeError("An open path must contain at least one segment");
  }
  commands[commands.length - 1] = final.kind === "line"
    ? { kind: "line", end: p1 }
    : { ...final, end: p1 };
  return { start: p0, commands };
}

export interface PathBounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

export function openPathBounds(path: OpenPath): PathBounds {
  const points: PathPoint[] = [path.start];
  for (const command of path.commands) {
    if (command.kind === "cubic") {
      points.push(command.control1, command.control2);
    }
    points.push(command.end);
  }
  return {
    minX: Math.min(...points.map((point) => point.x)),
    minY: Math.min(...points.map((point) => point.y)),
    maxX: Math.max(...points.map((point) => point.x)),
    maxY: Math.max(...points.map((point) => point.y)),
  };
}

function cubicCoordinate(
  start: number,
  control1: number,
  control2: number,
  end: number,
  t: number,
): number {
  const remaining = 1 - t;
  return remaining * remaining * remaining * start
    + 3 * remaining * remaining * t * control1
    + 3 * remaining * t * t * control2
    + t * t * t * end;
}

function cubicExtrema(
  start: number,
  control1: number,
  control2: number,
  end: number,
): readonly number[] {
  const a = -start + 3 * control1 - 3 * control2 + end;
  const b = 3 * start - 6 * control1 + 3 * control2;
  const c = -3 * start + 3 * control1;
  const quadratic = 3 * a;
  const linear = 2 * b;
  const epsilon = 1e-12;
  if (Math.abs(quadratic) <= epsilon) {
    if (Math.abs(linear) <= epsilon) {
      return [];
    }
    const root = -c / linear;
    return root > 0 && root < 1 ? [root] : [];
  }
  const discriminant = linear * linear - 4 * quadratic * c;
  if (discriminant < 0) {
    return [];
  }
  const root = Math.sqrt(Math.max(0, discriminant));
  const first = (-linear - root) / (2 * quadratic);
  const second = (-linear + root) / (2 * quadratic);
  return [first, second].filter((value, index, values) => (
    value > 0 && value < 1 && (index === 0 || Math.abs(value - (values[0] ?? value)) > epsilon)
  ));
}

export function tightOpenPathBounds(path: OpenPath): PathBounds {
  let minX = path.start.x;
  let minY = path.start.y;
  let maxX = path.start.x;
  let maxY = path.start.y;
  let start = path.start;
  const include = (x: number, y: number): void => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const command of path.commands) {
    include(command.end.x, command.end.y);
    if (command.kind === "cubic") {
      const parameters = new Set([
        ...cubicExtrema(start.x, command.control1.x, command.control2.x, command.end.x),
        ...cubicExtrema(start.y, command.control1.y, command.control2.y, command.end.y),
      ]);
      for (const parameter of parameters) {
        include(
          cubicCoordinate(start.x, command.control1.x, command.control2.x, command.end.x, parameter),
          cubicCoordinate(start.y, command.control1.y, command.control2.y, command.end.y, parameter),
        );
      }
    }
    start = command.end;
  }
  return { minX, minY, maxX, maxY };
}

export function reverseOpenPath(path: OpenPath): OpenPath {
  const segments: { readonly start: PathPoint; readonly command: PathCommand }[] = [];
  let start = path.start;
  for (const command of path.commands) {
    segments.push({ start, command });
    start = command.end;
  }

  return {
    start,
    commands: segments.reverse().map(({ start: segmentStart, command }) => (
      command.kind === "line"
        ? { kind: "line", end: segmentStart }
        : {
          kind: "cubic",
          control1: command.control2,
          control2: command.control1,
          end: segmentStart,
        }
    )),
  };
}

export function formatPathNumber(value: number): string {
  const rounded = Math.abs(value) < 1e-12 ? 0 : Number(value.toFixed(12));
  return String(rounded);
}

function pointData(point: PathPoint): string {
  return `${formatPathNumber(point.x)},${formatPathNumber(point.y)}`;
}

function commandData(command: PathCommand): string {
  if (command.kind === "line") {
    return `L ${pointData(command.end)}`;
  }
  return `C ${pointData(command.control1)} ${pointData(command.control2)} ${pointData(command.end)}`;
}

export function serializeOpenPath(path: OpenPath): string {
  return [`M ${pointData(path.start)}`, ...path.commands.map(commandData)].join(" ");
}

export function serializeClosedPath(paths: readonly OpenPath[]): string {
  const first = paths[0];
  if (first === undefined) {
    throw new RangeError("A closed path requires at least one segment");
  }
  return [
    `M ${pointData(first.start)}`,
    ...paths.flatMap((path) => path.commands.map(commandData)),
    "Z",
  ].join(" ");
}

export const fundamentalPath = serializeOpenPath(fundamentalOpenPath);

export const nativePathLength = Math.hypot(p1.x - p0.x, p1.y - p0.y);

// Conservative control-point bounds; the Bezier curves remain within this box.
export const fundamentalPathBounds = Object.freeze({
  minX: -0.20248701,
  minY: -15.574222,
  maxX: 12.621706,
  maxY: -4.9426271,
});
