import { boardRhombusAngleDegrees, isPlacementForShape } from "./model/board.js";
import { boardTopology } from "./model/board-topology.js";
import { resolveShape } from "./model/shape.js";
import { tileSystem } from "./model/tile.js";
import type { Placement, SolvedBoard, TileShape } from "./solve-board.js";
import { placeEdgePath, resolveEdgePaths } from "./svg/edge-path.js";
import { renderLayout } from "./svg/geometry.js";
import { nativePathLength, tightOpenPathBounds, type OpenPath } from "./svg/path.js";
import { validateBoard } from "./validate/validate-board.js";

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface PieceBounds {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export type PiecePathCommand =
  | { readonly type: "Line"; readonly to: Point }
  | {
    readonly type: "Cubic";
    readonly control1: Point;
    readonly control2: Point;
    readonly to: Point;
  };

export interface PieceEdge {
  readonly edgeId: string;
  readonly direction: number;
  readonly neighborPiece: number | null;
  readonly color: "red" | "blue";
  readonly sign: -1 | 1;
  readonly start: Point;
  readonly commands: readonly PiecePathCommand[];
}

export interface PieceNeighbor {
  readonly piece: number;
  readonly offset: Point;
}

export interface Piece {
  readonly index: number;
  readonly placement: Placement;
  readonly center: Point;
  readonly bounds: PieceBounds;
  readonly edges: readonly PieceEdge[];
  readonly neighbors: readonly PieceNeighbor[];
}

export interface PieceSet {
  readonly shape: TileShape;
  readonly columns: number;
  readonly rows: number;
  readonly bounds: PieceBounds;
  readonly pieces: readonly Piece[];
}

export interface PieceGeometryOptions {
  readonly redPathData?: string;
  readonly bluePathData?: string;
  readonly sideLength?: number;
}

function localPoint(point: Point, center: Point): Point {
  const x = point.x - center.x;
  const y = point.y - center.y;
  return {
    x: Object.is(x, -0) ? 0 : x,
    y: Object.is(y, -0) ? 0 : y,
  };
}

function localPath(
  path: OpenPath,
  center: Point,
  exactStart: Point,
  exactEnd: Point,
): OpenPath {
  const commands = path.commands.map((command) => (
    command.kind === "line"
      ? { kind: "line" as const, end: localPoint(command.end, center) }
      : {
        kind: "cubic" as const,
        control1: localPoint(command.control1, center),
        control2: localPoint(command.control2, center),
        end: localPoint(command.end, center),
      }
  ));
  const final = commands.at(-1);
  if (final === undefined) {
    throw new RangeError("An edge path must contain at least one command");
  }
  commands[commands.length - 1] = final.kind === "line"
    ? { kind: "line", end: exactEnd }
    : { ...final, end: exactEnd };
  return { start: exactStart, commands };
}

function publicCommands(path: OpenPath): readonly PiecePathCommand[] {
  return path.commands.map((command) => (
    command.kind === "line"
      ? { type: "Line", to: command.end }
      : {
        type: "Cubic",
        control1: command.control1,
        control2: command.control2,
        to: command.end,
      }
  ));
}

function unionBounds(
  current: { minX: number; minY: number; maxX: number; maxY: number } | undefined,
  next: { minX: number; minY: number; maxX: number; maxY: number },
): { minX: number; minY: number; maxX: number; maxY: number } {
  if (current === undefined) {
    return next;
  }
  return {
    minX: Math.min(current.minX, next.minX),
    minY: Math.min(current.minY, next.minY),
    maxX: Math.max(current.maxX, next.maxX),
    maxY: Math.max(current.maxY, next.maxY),
  };
}

function pieceBounds(bounds: { minX: number; minY: number; maxX: number; maxY: number }): PieceBounds {
  return {
    left: bounds.minX,
    top: bounds.minY,
    width: bounds.maxX - bounds.minX,
    height: bounds.maxY - bounds.minY,
  };
}

function edgeId(index: number, neighbor: number | null, direction: number): string {
  if (neighbor === null) {
    return `boundary:${index}:${direction}`;
  }
  return index < neighbor ? `edge:${index}:${neighbor}` : `edge:${neighbor}:${index}`;
}

function assertSolvedBoard(board: SolvedBoard): TileShape {
  if (board.shape !== "hex" && board.shape !== "square" && board.shape !== "rhombus") {
    throw new TypeError("A solved board must have an explicit valid shape");
  }
  if (!Number.isInteger(board.width)
    || !Number.isInteger(board.height)
    || board.width <= 0
    || board.height <= 0
    || !Array.isArray(board.cells)
    || board.cells.length !== board.width * board.height) {
    throw new RangeError("Solved board dimensions must be positive integers and match its cells");
  }
  const shape = resolveShape(board.shape);
  if (board.cells.some((placement) => !isPlacementForShape(placement, shape))) {
    throw new RangeError("A solved board must contain only valid non-null placements");
  }
  const validation = validateBoard(board, { requireComplete: true });
  if (!validation.valid || !validation.complete) {
    throw new RangeError("A solved board must be complete and have matching edges");
  }
  return shape;
}

export function piecesFromSolvedBoard(
  board: SolvedBoard,
  options: PieceGeometryOptions = {},
): PieceSet {
  const shape = assertSolvedBoard(board);
  const sideLength = options.sideLength ?? nativePathLength;
  if (!Number.isFinite(sideLength) || sideLength <= 0) {
    throw new RangeError("sideLength must be a positive finite number");
  }
  const rhombusAngleDegrees = boardRhombusAngleDegrees(board);
  const topology = boardTopology(shape, rhombusAngleDegrees);
  const layout = renderLayout(shape, rhombusAngleDegrees);
  const system = tileSystem(shape);
  const paths = resolveEdgePaths(options.redPathData, options.bluePathData);
  const centers = board.cells.map((_, index): Point => {
    const [q, r] = topology.coordinates(board.width, index);
    return layout.cellCenter(q, r, sideLength);
  });

  let setBounds: { minX: number; minY: number; maxX: number; maxY: number } | undefined;
  const pieces = board.cells.map((placement, index): Piece => {
    const center = centers[index];
    if (center === undefined) {
      throw new RangeError(`Missing center for piece ${index}`);
    }
    const tile = system.orientedTile(placement.tileType, placement.rotation);
    let localBounds: { minX: number; minY: number; maxX: number; maxY: number } | undefined;
    const edges = system.directions.map((direction): PieceEdge => {
      const label = tile.edges[direction];
      if (label === undefined) {
        throw new RangeError(`Missing ${shape} edge ${direction}`);
      }
      const [absoluteStart, absoluteEnd] = layout.edgeEndpoints(center, direction, sideLength);
      const exactStart = localPoint(absoluteStart, center);
      const exactEnd = localPoint(absoluteEnd, center);
      const placed = placeEdgePath(paths, label, absoluteStart, absoluteEnd);
      const path = localPath(placed.path, center, exactStart, exactEnd);
      localBounds = unionBounds(localBounds, tightOpenPathBounds(path));
      const neighborPiece = topology.neighborIndex(board.width, board.height, index, direction);
      return {
        edgeId: edgeId(index, neighborPiece, direction),
        direction,
        neighborPiece,
        color: label.color,
        sign: label.sign,
        start: path.start,
        commands: publicCommands(path),
      };
    });
    if (localBounds === undefined) {
      throw new RangeError(`Piece ${index} has no edges`);
    }
    const bounds = pieceBounds(localBounds);
    setBounds = unionBounds(setBounds, {
      minX: center.x + bounds.left,
      minY: center.y + bounds.top,
      maxX: center.x + bounds.left + bounds.width,
      maxY: center.y + bounds.top + bounds.height,
    });
    const neighbors = edges.flatMap((edge): readonly PieceNeighbor[] => {
      if (edge.neighborPiece === null) {
        return [];
      }
      const neighborCenter = centers[edge.neighborPiece];
      if (neighborCenter === undefined) {
        throw new RangeError(`Missing center for neighboring piece ${edge.neighborPiece}`);
      }
      return [{
        piece: edge.neighborPiece,
        offset: localPoint(neighborCenter, center),
      }];
    }).sort((left, right) => left.piece - right.piece);
    return {
      index,
      placement,
      center,
      bounds,
      edges,
      neighbors,
    };
  });
  if (setBounds === undefined) {
    throw new RangeError("A solved board must contain at least one piece");
  }
  return {
    shape,
    columns: board.width,
    rows: board.height,
    bounds: pieceBounds(setBounds),
    pieces,
  };
}
