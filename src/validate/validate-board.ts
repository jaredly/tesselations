import { isPlacement, type Board } from "../model/board.js";
import { FORWARD_DIRECTIONS, neighborIndex, opposite, type Direction } from "../model/hex-grid.js";
import { edgesMatch } from "../model/edge.js";
import { orientedTile } from "../model/tile.js";

export interface ValidationIssue {
  readonly kind: "invalid-dimensions" | "invalid-placement" | "edge-mismatch";
  readonly index: number;
  readonly neighborIndex?: number;
  readonly direction?: Direction;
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
    if (!isPlacement(placement)) {
      complete = false;
      issues.push({
        kind: "invalid-placement",
        index,
        message: "Placement must contain tileType 0..7 and rotation 0..5",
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
    const tile = orientedTile(placement.tileType, placement.rotation);
    for (const direction of FORWARD_DIRECTIONS) {
      const adjacentIndex = neighborIndex(board.width, board.height, index, direction);
      if (adjacentIndex === null || validPlacements[adjacentIndex] !== true) {
        continue;
      }
      const adjacent = board.cells[adjacentIndex];
      if (adjacent === null || adjacent === undefined) {
        continue;
      }
      const adjacentTile = orientedTile(adjacent.tileType, adjacent.rotation);
      if (!edgesMatch(tile.edges[direction], adjacentTile.edges[opposite(direction)])) {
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
