import { generateBoard } from "../src/solver/generate.ts";
import { renderBoardSvg } from "../src/svg/render-board.ts";

const PREVIEW_SIZE = 10;

export function renderBoardPreview({
  shape,
  rhombusAngleDegrees,
  redPathData,
  bluePathData,
  seed,
}) {
  const result = generateBoard({
    shape,
    width: PREVIEW_SIZE,
    height: PREVIEW_SIZE,
    ...(shape === "rhombus" ? { rhombusAngleDegrees } : {}),
    ...(seed === undefined ? {} : { seed }),
  });
  if (result.board === undefined) {
    return {
      status: result.status,
      seed: result.seed,
    };
  }
  return {
    status: "solved",
    seed: result.seed,
    svg: renderBoardSvg(result.board, {
      pathData: redPathData,
      bluePathData,
      colorBorders: false,
    }),
  };
}
