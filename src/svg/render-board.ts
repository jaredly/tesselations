import { isPlacement, type Board } from "../model/board.js";
import { DIRECTIONS, coordinates, neighborIndex } from "../model/hex-grid.js";
import { orientedTile } from "../model/tile.js";
import {
  cellCenter,
  edgeEndpoints,
  edgePathTransform,
  hexVertices,
  transformBounds,
  transformOpenPath,
  unionBounds,
  type Bounds,
  type Matrix,
} from "./geometry.js";
import { colors } from "./colors.js";
import {
  fundamentalOpenPath,
  fundamentalPath,
  fundamentalPathBounds,
  normalizeOpenPath,
  openPathBounds,
  parseOpenPathData,
  reverseOpenPath,
  serializeClosedPath,
  serializeOpenPath,
  type OpenPath,
} from "./path.js";

const PATH_ID = "tessera-edge-path";
const STROKE_WIDTH = 1.25;
const COLORS = Object.freeze({ red: "#d32f2f", blue: "#1976d2" });

interface EdgePathGeometry {
  readonly path: OpenPath;
  readonly reversedPath: OpenPath;
  readonly pathData: string;
  readonly bounds: Bounds;
}

export interface RenderBoardSvgOptions {
  readonly pathData?: string;
}

const DEFAULT_EDGE_PATH: EdgePathGeometry = Object.freeze({
  path: fundamentalOpenPath,
  reversedPath: reverseOpenPath(fundamentalOpenPath),
  pathData: fundamentalPath,
  bounds: fundamentalPathBounds,
});

function resolveEdgePath(options: RenderBoardSvgOptions): EdgePathGeometry {
  if (options.pathData === undefined) {
    return DEFAULT_EDGE_PATH;
  }
  const path = normalizeOpenPath(parseOpenPathData(options.pathData));
  return {
    path,
    reversedPath: reverseOpenPath(path),
    pathData: serializeOpenPath(path),
    bounds: openPathBounds(path),
  };
}

function formatNumber(value: number): string {
  const rounded = Math.abs(value) < 1e-12 ? 0 : Number(value.toFixed(12));
  return String(rounded);
}

function matrixAttribute(matrix: Matrix): string {
  return `matrix(${[
    matrix.a,
    matrix.b,
    matrix.c,
    matrix.d,
    matrix.e,
    matrix.f,
  ].map(formatNumber).join(" ")})`;
}

function boardBounds(board: Board): Bounds {
  let bounds: Bounds | undefined;
  const vertices = hexVertices();
  for (let index = 0; index < board.cells.length; index += 1) {
    const [q, r] = coordinates(board.width, index);
    const center = cellCenter(q, r);
    for (const vertex of vertices) {
      bounds = unionBounds(bounds, {
        minX: center.x + vertex.x,
        minY: center.y + vertex.y,
        maxX: center.x + vertex.x,
        maxY: center.y + vertex.y,
      });
    }
  }
  if (bounds === undefined) {
    throw new RangeError("A board must contain at least one cell");
  }
  return bounds;
}

function assertRenderableDimensions(board: Board): void {
  if (!Number.isInteger(board.width)
    || !Number.isInteger(board.height)
    || board.width <= 0
    || board.height <= 0
    || !Array.isArray(board.cells)
    || board.cells.length !== board.width * board.height) {
    throw new RangeError("Board width and height must be positive integers and match the cell count");
  }
}

export function renderBoardSvg(board: Board, options: RenderBoardSvgOptions = {}): string {
  assertRenderableDimensions(board);
  const edgePath = resolveEdgePath(options);

  const fills: string[] = [];
  const uses: string[] = [];
  let bounds: Bounds = boardBounds(board);
  for (let index = 0; index < board.cells.length; index += 1) {
    const placement = board.cells[index];
    if (!isPlacement(placement)) {
      continue;
    }
    const tile = orientedTile(placement.tileType, placement.rotation);
    const [q, r] = coordinates(board.width, index);
    const center = cellCenter(q, r);
    const sides: OpenPath[] = [];

    for (const direction of DIRECTIONS) {
      const label = tile.edges[direction];
      const [start, end] = edgeEndpoints(center, direction);
      const matrix = edgePathTransform(start, end, label.color, label.sign);
      bounds = unionBounds(bounds, transformBounds(edgePath.bounds, matrix));
      const sourcePath = label.sign === -1 ? edgePath.reversedPath : edgePath.path;
      sides.push(transformOpenPath(sourcePath, matrix));

      const adjacentIndex = neighborIndex(board.width, board.height, index, direction);
      const adjacent = adjacentIndex === null ? null : board.cells[adjacentIndex];
      if (isPlacement(adjacent) && adjacentIndex !== null && adjacentIndex < index) {
        continue;
      }
      uses.push(
        `  <use href="#${PATH_ID}" data-cell-index="${index}" data-edge="${direction}" data-color="${label.color}" data-sign="${label.sign}" stroke="${COLORS[label.color]}" transform="${matrixAttribute(matrix)}"/>`,
      );
    }

    const fillColor = colors[placement.tileType];
    if (fillColor === undefined) {
      throw new RangeError(`Missing fill color for tile type ${placement.tileType}`);
    }
    fills.push(
      `  <path data-tile-fill="true" data-cell-index="${index}" data-tile-type="${placement.tileType}" data-rotation="${placement.rotation}" d="${serializeClosedPath(sides)}" fill="#${fillColor}" fill-rule="nonzero"/>`,
    );
  }

  const padding = STROKE_WIDTH;
  const viewBox = [
    bounds.minX - padding,
    bounds.minY - padding,
    bounds.maxX - bounds.minX + 2 * padding,
    bounds.maxY - bounds.minY + 2 * padding,
  ].map(formatNumber).join(" ");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" fill="none" stroke-width="${formatNumber(STROKE_WIDTH)}" stroke-linecap="round" stroke-linejoin="round">`,
    "  <defs>",
    `    <path id="${PATH_ID}" d="${edgePath.pathData}"/>`,
    "  </defs>",
    ...fills,
    ...uses,
    "</svg>",
  ].join("\n");
}
