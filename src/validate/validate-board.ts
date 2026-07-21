import {
  boardRhombusAngleDegrees,
  boardShape,
  isPlacementForShape,
  type Board,
} from "../model/board.js";
import { boardTopology } from "../model/board-topology.js";
import { edgesMatch } from "../model/edge.js";
import { tileSystem } from "../model/tile.js";

export interface ValidationIssue {
  readonly kind: "invalid-dimensions" | "invalid-geometry" | "invalid-placement" | "edge-mismatch";
  readonly index: number;
  readonly neighborIndex?: number;
  readonly direction?: number;
  readonly message: string;
}

export interface ValidationResult {
  readonly valid: boolean;
  readonly complete: boolean;
  readonly issues: readonly ValidationIssue[];
}

export interface ValidationOptions {
  readonly requireComplete?: boolean;
}

export function validateBoard(board: Board, options: ValidationOptions = {}): ValidationResult {
  const issues: ValidationIssue[] = [];
  const dimensionsValid = Number.isInteger(board.width)
    && Number.isInteger(board.height)
    && board.width > 0
    && board.height > 0
    && board.cells.length === board.width * board.height;

  if (!dimensionsValid) {
    issues.push({
      kind: "invalid-dimensions",
      index: -1,
      message: "Width and height must be positive integers and match the cell count",
    });
    return { valid: false, complete: false, issues };
  }

  let shape;
  let topology;
  try {
    shape = boardShape(board);
    topology = boardTopology(shape, boardRhombusAngleDegrees(board));
  } catch (error) {
    issues.push({
      kind: "invalid-geometry",
      index: -1,
      message: error instanceof Error ? error.message : "Invalid board geometry",
    });
    return { valid: false, complete: false, issues };
  }
  const system = tileSystem(shape);

  let complete = true;
  const validPlacements = new Array<boolean>(board.cells.length).fill(false);
  for (let index = 0; index < board.cells.length; index += 1) {
    const placement = board.cells[index];
    if (placement === null || placement === undefined) {
      complete = false;
      if (options.requireComplete === true) {
        issues.push({
          kind: "invalid-placement",
          index,
          message: "A complete board cannot contain an empty cell",
        });
      }
      continue;
    }
    if (!isPlacementForShape(placement, system.shape)) {
      complete = false;
      issues.push({
        kind: "invalid-placement",
        index,
        message: `Placement must contain tileType 0..${system.tileTypes.length - 1} and rotation 0..${system.rotations.length - 1}`,
      });
      continue;
    }
    validPlacements[index] = true;
  }

  for (let index = 0; index < board.cells.length; index += 1) {
    if (validPlacements[index] !== true) {
      continue;
    }
    const placement = board.cells[index];
    if (placement === null || placement === undefined) {
      continue;
    }
    const tile = system.orientedTile(placement.tileType, placement.rotation);
    for (const direction of system.forwardDirections) {
      const adjacentIndex = topology.neighborIndex(board.width, board.height, index, direction);
      if (adjacentIndex === null || validPlacements[adjacentIndex] !== true) {
        continue;
      }
      const adjacent = board.cells[adjacentIndex];
      if (adjacent === null || adjacent === undefined) {
        continue;
      }
      const adjacentTile = system.orientedTile(adjacent.tileType, adjacent.rotation);
      const edge = tile.edges[direction];
      const adjacentEdge = adjacentTile.edges[system.opposite(direction)];
      if (edge !== undefined && adjacentEdge !== undefined && !edgesMatch(edge, adjacentEdge)) {
        issues.push({
          kind: "edge-mismatch",
          index,
          neighborIndex: adjacentIndex,
          direction,
          message: `Edge ${direction} does not match cell ${adjacentIndex}`,
        });
      }
    }
  }

  return { valid: issues.length === 0, complete, issues };
}
