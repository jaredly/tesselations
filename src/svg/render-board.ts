import {
  boardRhombusAngleDegrees,
  boardShape,
  isPlacementForShape,
  type Board,
} from "../model/board.js";
import { boardTopology, type BoardTopology } from "../model/board-topology.js";
import { tileSystem } from "../model/tile.js";
import {
  renderLayout,
  transformBounds,
  unionBounds,
  type Bounds,
  type Matrix,
  type RenderLayout,
} from "./geometry.js";
import { placeEdgePath, resolveEdgePaths } from "./edge-path.js";
import { colors } from "./colors.js";
import {
  serializeClosedPath,
  type OpenPath,
} from "./path.js";

const PATH_ID = "tessellations-edge-path";
const RED_PATH_ID = "tessellations-edge-path-red";
const BLUE_PATH_ID = "tessellations-edge-path-blue";
const STROKE_WIDTH = 0.35;
const BORDER_COLOR = "#000000";
const COLORS = Object.freeze({ red: "#d32f2f", blue: "#1976d2" });

export interface RenderBoardSvgOptions {
  readonly pathData?: string;
  readonly bluePathData?: string;
  readonly colorBorders?: boolean;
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

function boardBounds(board: Board, layout: RenderLayout, topology: BoardTopology): Bounds {
  let bounds: Bounds | undefined;
  const vertices = layout.vertices();
  for (let index = 0; index < board.cells.length; index += 1) {
    const [q, r] = topology.coordinates(board.width, index);
    const center = layout.cellCenter(q, r);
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
  const shape = boardShape(board);
  const rhombusAngleDegrees = boardRhombusAngleDegrees(board);
  const system = tileSystem(shape);
  const topology = boardTopology(shape, rhombusAngleDegrees);
  const layout = renderLayout(shape, rhombusAngleDegrees);
  const edgePaths = resolveEdgePaths(options.pathData, options.bluePathData);

  const fills: string[] = [];
  const uses: string[] = [];
  let bounds: Bounds = boardBounds(board, layout, topology);
  for (let index = 0; index < board.cells.length; index += 1) {
    const placement = board.cells[index];
    if (!isPlacementForShape(placement, shape)) {
      continue;
    }
    const tile = system.orientedTile(placement.tileType, placement.rotation);
    const [q, r] = topology.coordinates(board.width, index);
    const center = layout.cellCenter(q, r);
    const sides: OpenPath[] = [];

    for (const direction of system.directions) {
      const label = tile.edges[direction];
      if (label === undefined) {
        throw new RangeError(`Missing ${shape} edge ${direction}`);
      }
      const [start, end] = layout.edgeEndpoints(center, direction);
      const placed = placeEdgePath(edgePaths, label, start, end);
      bounds = unionBounds(bounds, transformBounds(placed.definition.bounds, placed.matrix));
      sides.push(placed.path);

      const adjacentIndex = topology.neighborIndex(board.width, board.height, index, direction);
      const adjacent = adjacentIndex === null ? null : board.cells[adjacentIndex];
      if (isPlacementForShape(adjacent, shape) && adjacentIndex !== null && adjacentIndex < index) {
        continue;
      }
      const pathId = edgePaths.blue === undefined
        ? PATH_ID
        : (label.color === "blue" ? BLUE_PATH_ID : RED_PATH_ID);
      const stroke = options.colorBorders === true ? COLORS[label.color] : BORDER_COLOR;
      uses.push(
        `  <use href="#${pathId}" data-cell-index="${index}" data-edge="${direction}" data-color="${label.color}" data-sign="${label.sign}" stroke="${stroke}" transform="${matrixAttribute(placed.matrix)}"/>`,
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
    ...(edgePaths.blue === undefined
      ? [`    <path id="${PATH_ID}" d="${edgePaths.red.pathData}"/>`]
      : [
        `    <path id="${RED_PATH_ID}" d="${edgePaths.red.pathData}"/>`,
        `    <path id="${BLUE_PATH_ID}" d="${edgePaths.blue.pathData}"/>`,
      ]),
    "  </defs>",
    ...fills,
    ...uses,
    "</svg>",
  ].join("\n");
}
