import {
  piecesFromSolvedBoard,
  solveBoard,
  type Piece,
  type PieceEdge,
  type PiecePathCommand,
  type Point,
  type TileShape,
} from 'tesselations';

const PREVIEW_SIZE = 10;
const STROKE_WIDTH = 0.35;
const COLORS = ['e8a186', '851631', 'f1ddd7', '820f59', 'b77799', '8b3b7d', '010001', 'b4223f'] as const;

export interface BoardPreviewOptions {
  shape: TileShape;
  rhombusAngleDegrees?: number;
  redPathData: string;
  bluePathData?: string;
  seed?: string;
}

export interface BoardPreviewResult {
  status: ReturnType<typeof solveBoard>['status'];
  seed: string;
  svg?: string;
}

function formatNumber(value: number): string {
  const rounded = Math.abs(value) < 1e-12 ? 0 : Number(value.toFixed(12));
  return String(rounded);
}

function pointData(point: Point, offset: Point): string {
  return `${formatNumber(point.x + offset.x)},${formatNumber(point.y + offset.y)}`;
}

function commandData(command: PiecePathCommand, offset: Point): string {
  if (command.type === 'Line') {
    return `L ${pointData(command.to, offset)}`;
  }
  return `C ${pointData(command.control1, offset)} ${pointData(command.control2, offset)} ${pointData(command.to, offset)}`;
}

function edgePathData(edge: PieceEdge, center: Point): string {
  return [
    `M ${pointData(edge.start, center)}`,
    ...edge.commands.map((command) => commandData(command, center)),
  ].join(' ');
}

function piecePathData(piece: Piece): string {
  const first = piece.edges[0];
  if (first === undefined) {
    throw new RangeError(`Piece ${piece.index} has no edges`);
  }
  return [
    `M ${pointData(first.start, piece.center)}`,
    ...piece.edges.flatMap((edge) => edge.commands.map((command) => commandData(command, piece.center))),
    'Z',
  ].join(' ');
}

function renderPieceSetSvg(pieceSet: ReturnType<typeof piecesFromSolvedBoard>): string {
  const fills = pieceSet.pieces.map((piece) => {
    const fill = COLORS[piece.placement.tileType];
    if (fill === undefined) {
      throw new RangeError(`Missing preview color for tile type ${piece.placement.tileType}`);
    }
    return `  <path data-tile-fill="true" data-cell-index="${piece.index}" data-tile-type="${piece.placement.tileType}" data-rotation="${piece.placement.rotation}" d="${piecePathData(piece)}" fill="#${fill}" fill-rule="nonzero"/>`;
  });
  const seen = new Set<string>();
  const outlines: string[] = [];
  for (const piece of pieceSet.pieces) {
    for (const edge of piece.edges) {
      if (seen.has(edge.edgeId)) {
        continue;
      }
      seen.add(edge.edgeId);
      outlines.push(
        `  <path data-cell-index="${piece.index}" data-edge="${edge.direction}" data-edge-id="${edge.edgeId}" data-color="${edge.color}" data-sign="${edge.sign}" d="${edgePathData(edge, piece.center)}" stroke="#000000"/>`,
      );
    }
  }
  const padding = STROKE_WIDTH;
  const viewBox = [
    pieceSet.bounds.left - padding,
    pieceSet.bounds.top - padding,
    pieceSet.bounds.width + 2 * padding,
    pieceSet.bounds.height + 2 * padding,
  ].map(formatNumber).join(' ');
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" fill="none" stroke-width="${formatNumber(STROKE_WIDTH)}" stroke-linecap="round" stroke-linejoin="round">`,
    ...fills,
    ...outlines,
    '</svg>',
  ].join('\n');
}

export function renderBoardPreview({
  shape,
  rhombusAngleDegrees,
  redPathData,
  bluePathData,
  seed,
}: BoardPreviewOptions): BoardPreviewResult {
  const result = solveBoard({
    shape,
    width: PREVIEW_SIZE,
    height: PREVIEW_SIZE,
    ...(shape === 'rhombus' && rhombusAngleDegrees !== undefined ? {rhombusAngleDegrees} : {}),
    ...(seed === undefined ? {} : {seed}),
  });
  if (result.status !== 'solved') {
    return {
      status: result.status,
      seed: result.seed,
    };
  }
  const pieceSet = piecesFromSolvedBoard(result.board, {
    redPathData,
    ...(bluePathData === undefined ? {} : {bluePathData}),
  });
  return {
    status: 'solved',
    seed: result.seed,
    svg: renderPieceSetSvg(pieceSet),
  };
}
