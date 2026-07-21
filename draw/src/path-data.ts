import {
  POINT_A,
  POINT_B,
  isFinitePoint,
  mapPointBetweenBaselines,
  pointsEqual,
  validateNodes,
  type PathNode,
  type Point,
} from "./geometry.js";

const NUMBER_PATTERN = /^[+-]?(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?/;
const SUPPORTED_COMMANDS = new Set(["M", "m", "L", "l", "Q", "q", "C", "c"]);

interface CommandToken {
  type: "command";
  value: string;
  index: number;
}

interface NumberToken {
  type: "number";
  value: number;
  index: number;
}

type PathToken = CommandToken | NumberToken;

function tokenize(pathData: string): PathToken[] {
  if (typeof pathData !== "string" || pathData.trim().length === 0) {
    throw new Error("Enter SVG path data to import.");
  }
  const tokens: PathToken[] = [];
  let index = 0;
  while (index < pathData.length) {
    const character = pathData[index]!;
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
    if (!match) {
      throw new Error(`Invalid SVG path data near character ${index + 1}.`);
    }
    const value = Number(match[0]);
    if (!Number.isFinite(value)) {
      throw new Error("SVG path coordinates must be finite.");
    }
    tokens.push({ type: "number", value, index });
    index += match[0].length;
  }
  return tokens;
}

function translated(point: Point, x: number, y: number, relative: boolean): Point {
  return relative ? { x: point.x + x, y: point.y + y } : { x, y };
}

function transformNode(
  node: PathNode,
  sourceStart: Point,
  sourceEnd: Point,
  pointA: Point,
  pointB: Point,
): PathNode {
  const transform = (point: Point) => mapPointBetweenBaselines(
    point,
    sourceStart,
    sourceEnd,
    pointA,
    pointB,
  );
  return {
    anchor: transform(node.anchor),
    incoming: transform(node.incoming),
    outgoing: transform(node.outgoing),
  };
}

export function parsePathDataToNodes(
  pathData: string,
  pointA: Point = POINT_A,
  pointB: Point = POINT_B,
): PathNode[] {
  if (!isFinitePoint(pointA) || !isFinitePoint(pointB) || pointsEqual(pointA, pointB)) {
    throw new TypeError("target endpoints must be distinct finite points");
  }
  const tokens = tokenize(pathData);
  let tokenIndex = 0;
  let command: string | null = null;
  let current = { x: 0, y: 0 };
  let sourceStart: Point | null = null;
  const nodes: PathNode[] = [];

  function nextNumber(commandName: string): number {
    const token = tokens[tokenIndex];
    if (!token || token.type !== "number") {
      throw new Error(`Command ${commandName} has incomplete coordinates.`);
    }
    tokenIndex += 1;
    return token.value;
  }

  function appendSegment(control1: Point, control2: Point, end: Point) {
    const previous = nodes[nodes.length - 1]!;
    previous.outgoing = control1;
    nodes.push({ anchor: end, incoming: control2, outgoing: { ...end } });
    current = end;
  }

  while (tokenIndex < tokens.length) {
    const token = tokens[tokenIndex]!;
    if (token.type === "command") {
      command = token.value;
      tokenIndex += 1;
      if (!SUPPORTED_COMMANDS.has(command)) {
        throw new Error(`SVG command ${command} is not supported in Path mode.`);
      }
    } else if (command === null) {
      throw new Error("SVG path data must begin with M or m.");
    }

    if (command === "M" || command === "m") {
      if (sourceStart !== null) {
        throw new Error("Import one continuous SVG subpath.");
      }
      const relative: boolean = command === "m";
      const moved = translated(current, nextNumber(command), nextNumber(command), relative);
      current = moved;
      sourceStart = { ...moved };
      nodes.push({ anchor: { ...moved }, incoming: { ...moved }, outgoing: { ...moved } });
      command = relative ? "l" : "L";
      continue;
    }

    if (sourceStart === null) {
      throw new Error("SVG path data must begin with M or m.");
    }

    const currentCommand = command;
    if (currentCommand === null) {
      throw new Error("SVG path data must begin with M or m.");
    }
    const relative: boolean = currentCommand === currentCommand.toLowerCase();
    const upper = currentCommand.toUpperCase();
    const arity = upper === "L" ? 2 : upper === "Q" ? 4 : 6;
    if (tokenIndex >= tokens.length || tokens[tokenIndex]!.type === "command") {
      throw new Error(`Command ${currentCommand} requires coordinates.`);
    }

    while (tokenIndex < tokens.length && tokens[tokenIndex]!.type === "number") {
      const values = Array.from({ length: arity }, () => nextNumber(currentCommand));
      const start = current;
      if (upper === "L") {
        const end = translated(start, values[0]!, values[1]!, relative);
        appendSegment({ ...start }, { ...end }, end);
      } else if (upper === "Q") {
        const control = translated(start, values[0]!, values[1]!, relative);
        const end = translated(start, values[2]!, values[3]!, relative);
        appendSegment(
          {
            x: start.x + (2 / 3) * (control.x - start.x),
            y: start.y + (2 / 3) * (control.y - start.y),
          },
          {
            x: end.x + (2 / 3) * (control.x - end.x),
            y: end.y + (2 / 3) * (control.y - end.y),
          },
          end,
        );
      } else {
        appendSegment(
          translated(start, values[0]!, values[1]!, relative),
          translated(start, values[2]!, values[3]!, relative),
          translated(start, values[4]!, values[5]!, relative),
        );
      }
    }
  }

  if (nodes.length < 2) {
    throw new Error("The imported path must contain at least one segment.");
  }
  if (sourceStart === null || pointsEqual(sourceStart, current)) {
    throw new Error("The imported path must have distinct start and end points.");
  }

  const transformed = nodes.map((node) => transformNode(
    node,
    sourceStart,
    current,
    pointA,
    pointB,
  ));
  transformed[0]!.anchor = { ...pointA };
  transformed[transformed.length - 1]!.anchor = { ...pointB };
  return validateNodes(transformed, pointA, pointB);
}
