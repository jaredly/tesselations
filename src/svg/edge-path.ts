import type { EdgeLabel } from "../model/edge.js";
import {
  edgePathPlacementTransform,
  edgePathTransform,
  transformOpenPath,
  type Bounds,
  type Matrix,
  type Point,
} from "./geometry.js";
import {
  fundamentalOpenPath,
  fundamentalPath,
  fundamentalPathBounds,
  normalizeOpenPath,
  openPathBounds,
  parseOpenPathData,
  reverseOpenPath,
  serializeOpenPath,
  type OpenPath,
} from "./path.js";

export interface ResolvedEdgePath {
  readonly path: OpenPath;
  readonly reversedPath: OpenPath;
  readonly pathData: string;
  readonly bounds: Bounds;
}

export interface ResolvedEdgePaths {
  readonly red: ResolvedEdgePath;
  readonly blue?: ResolvedEdgePath;
}

export interface PlacedEdgePath {
  readonly definition: ResolvedEdgePath;
  readonly matrix: Matrix;
  readonly path: OpenPath;
}

const DEFAULT_EDGE_PATH: ResolvedEdgePath = Object.freeze({
  path: fundamentalOpenPath,
  reversedPath: reverseOpenPath(fundamentalOpenPath),
  pathData: fundamentalPath,
  bounds: fundamentalPathBounds,
});

function resolveEdgePath(pathData: string | undefined): ResolvedEdgePath {
  if (pathData === undefined) {
    return DEFAULT_EDGE_PATH;
  }
  const path = normalizeOpenPath(parseOpenPathData(pathData));
  return {
    path,
    reversedPath: reverseOpenPath(path),
    pathData: serializeOpenPath(path),
    bounds: openPathBounds(path),
  };
}

export function resolveEdgePaths(
  redPathData?: string,
  bluePathData?: string,
): ResolvedEdgePaths {
  return {
    red: resolveEdgePath(redPathData),
    ...(bluePathData === undefined ? {} : { blue: resolveEdgePath(bluePathData) }),
  };
}

export function placeEdgePath(
  paths: ResolvedEdgePaths,
  label: EdgeLabel,
  start: Point,
  end: Point,
): PlacedEdgePath {
  const explicitBlue = label.color === "blue" ? paths.blue : undefined;
  const definition = explicitBlue ?? paths.red;
  const matrix = explicitBlue === undefined
    ? edgePathTransform(start, end, label.color, label.sign)
    : edgePathPlacementTransform(start, end, label.sign);
  const sourcePath = label.sign === -1 ? definition.reversedPath : definition.path;
  return {
    definition,
    matrix,
    path: transformOpenPath(sourcePath, matrix),
  };
}
