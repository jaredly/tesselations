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

export function pathEnd(path: OpenPath): PathPoint {
  return path.commands.at(-1)?.end ?? path.start;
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
