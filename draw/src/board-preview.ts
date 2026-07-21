import {generateBoard, renderBoardSvg, type TileShape} from 'tessera';

const PREVIEW_SIZE = 10;

export interface BoardPreviewOptions {
  shape: TileShape;
  rhombusAngleDegrees?: number;
  redPathData: string;
  bluePathData?: string;
  seed?: string;
}

export interface BoardPreviewResult {
  status: ReturnType<typeof generateBoard>['status'];
  seed: string;
  svg?: string;
}

export function renderBoardPreview({
  shape,
  rhombusAngleDegrees,
  redPathData,
  bluePathData,
  seed,
}: BoardPreviewOptions): BoardPreviewResult {
  const result = generateBoard({
    shape,
    width: PREVIEW_SIZE,
    height: PREVIEW_SIZE,
    ...(shape === 'rhombus' && rhombusAngleDegrees !== undefined ? {rhombusAngleDegrees} : {}),
    ...(seed === undefined ? {} : {seed}),
  });
  if (result.board === undefined) {
    return {
      status: result.status,
      seed: result.seed,
    };
  }
  return {
    status: 'solved',
    seed: result.seed,
    svg: renderBoardSvg(result.board, {
      pathData: redPathData,
      ...(bluePathData === undefined ? {} : {bluePathData}),
      colorBorders: false,
    }),
  };
}
