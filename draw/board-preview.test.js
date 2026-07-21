import { describe, expect, test } from "bun:test";

import { colors } from "../src/svg/colors.ts";
import { renderBoardPreview } from "./board-preview.js";

const RED_PATH = "M 0 0 C .2 -.35 .8 -.35 1 0";
const BLUE_PATH = "M 0 0 C .25 .65 .75 .65 1 0";

function solvedPreview(options = {}) {
  const result = renderBoardPreview({
    shape: "hex",
    redPathData: RED_PATH,
    bluePathData: BLUE_PATH,
    seed: "preview-test",
    ...options,
  });
  expect(result.status).toBe("solved");
  expect(result.svg).toBeString();
  return result;
}

function fillCount(svg) {
  return svg.match(/data-tile-fill="true"/g)?.length ?? 0;
}

describe("Studio board preview", () => {
  test.each([
    ["hex", undefined],
    ["square", undefined],
    ["rhombus", 37.5],
  ])("renders a 10 by 10 %s board", (shape, rhombusAngleDegrees) => {
    const result = solvedPreview({
      shape,
      seed: `preview-${shape}`,
      ...(rhombusAngleDegrees === undefined ? {} : { rhombusAngleDegrees }),
    });
    expect(result.svg).toStartWith("<svg ");
    expect(fillCount(result.svg)).toBe(100);
    expect(result.svg).toContain('stroke-width="0.35"');
    expect(result.svg).toContain('stroke="#000000"');
    expect(result.svg).not.toMatch(/stroke="#(?:d32f2f|1976d2)"/);
    const emittedFills = [...result.svg.matchAll(/data-tile-fill="true"[^>]+ fill="#([0-9a-f]{6})"/g)]
      .map((match) => match[1]);
    expect(emittedFills).toHaveLength(100);
    expect(emittedFills.every((fill) => colors.includes(fill))).toBe(true);
  });

  test("uses distinct authored red and blue definitions", () => {
    const result = solvedPreview();
    expect(result.svg).toContain('id="tessera-edge-path-red"');
    expect(result.svg).toContain('id="tessera-edge-path-blue"');
    expect(result.svg).toMatch(/href="#tessera-edge-path-red"[^>]+data-color="red"/);
    expect(result.svg).toMatch(/href="#tessera-edge-path-blue"[^>]+data-color="blue"/);

    const blueDefinition = result.svg.match(/id="tessera-edge-path-blue" d="([^"]+)"/)?.[1];
    const blueControlY = Number(blueDefinition?.match(/C [^,]+,([^ ]+)/)?.[1]);
    expect(blueControlY).toBeGreaterThan(-7.888353);
  });

  test("is deterministic for a visible fixed seed", () => {
    const first = solvedPreview({ seed: "stable-preview" });
    const second = solvedPreview({ seed: "stable-preview" });
    expect(second.seed).toBe("stable-preview");
    expect(second.svg).toBe(first.svg);
  });

  test("returns a generated seed when none is supplied", () => {
    const result = renderBoardPreview({
      shape: "square",
      redPathData: RED_PATH,
      bluePathData: BLUE_PATH,
    });
    expect(result.status).toBe("solved");
    expect(result.seed.length).toBeGreaterThan(0);
  });
});
