import {describe, expect, test} from 'vitest';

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
  expect(typeof result.svg).toBe('string');
  return result;
}

function fillCount(svg) {
  return svg.match(/data-tile-fill="true"/g)?.length ?? 0;
}

function fillStart(svg, index) {
  const match = svg.match(new RegExp(`data-cell-index="${index}"[^>]+ d="M ([^, ]+),([^ ]+)`));
  expect(match).not.toBeNull();
  return [Number(match?.[1]), Number(match?.[2])];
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
    expect(result.svg.startsWith('<svg ')).toBe(true);
    expect(fillCount(result.svg)).toBe(100);
    expect(result.svg).toContain('stroke-width="0.35"');
    expect(result.svg).toContain('stroke="#000000"');
    expect(result.svg).not.toMatch(/stroke="#(?:d32f2f|1976d2)"/);
    const emittedFills = [...result.svg.matchAll(/data-tile-fill="true"[^>]+ fill="#([0-9a-f]{6})"/g)]
      .map((match) => match[1]);
    expect(emittedFills).toHaveLength(100);
    expect(new Set(emittedFills).size).toBeGreaterThan(1);
  });

  test("uses distinct authored red and blue definitions", () => {
    const result = solvedPreview();
    expect(result.svg).toMatch(/data-color="red"[^>]+ d="M [^"]+ C /);
    expect(result.svg).toMatch(/data-color="blue"[^>]+ d="M [^"]+ C /);
    const redEdge = result.svg.match(/data-color="red"[^>]+ d="([^"]+)"/)?.[1];
    const blueEdge = result.svg.match(/data-color="blue"[^>]+ d="([^"]+)"/)?.[1];
    expect(redEdge).toBeTruthy();
    expect(blueEdge).toBeTruthy();
    expect(blueEdge).not.toBe(redEdge);
  });

  test("draws every shared edge once using piece-set edge IDs", () => {
    const result = solvedPreview({shape: 'square', seed: 'preview-edge-ids'});
    const ids = [...result.svg.matchAll(/data-edge-id="([^"]+)"/g)].map((match) => match[1]);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.some((id) => id.startsWith('edge:'))).toBe(true);
    expect(ids.some((id) => id.startsWith('boundary:'))).toBe(true);
  });

  test("is deterministic for a visible fixed seed", () => {
    const first = solvedPreview({ seed: "stable-preview" });
    const second = solvedPreview({ seed: "stable-preview" });
    expect(second.seed).toBe("stable-preview");
    expect(second.svg).toBe(first.svg);
  });

  test("uses staggered production footprints for hex and rhombus", () => {
    const hex = solvedPreview({ shape: "hex", seed: "preview-hex-stagger" });
    const first = fillStart(hex.svg, 0);
    const second = fillStart(hex.svg, 1);
    const third = fillStart(hex.svg, 2);
    const nextRow = fillStart(hex.svg, 10);
    expect(Math.abs(first[1] - third[1])).toBeLessThan(1e-9);
    expect(Math.abs(second[1] - first[1] - (nextRow[1] - first[1]) / 2)).toBeLessThan(1e-9);

    for (const angle of [35, 90, 145]) {
      const rhombus = solvedPreview({
        shape: "rhombus",
        rhombusAngleDegrees: angle,
        seed: `preview-rhombus-${angle}`,
      });
      const starts = Array.from({ length: 10 }, (_, row) => fillStart(rhombus.svg, row * 10)[0]);
      const sideLength = Math.abs(fillStart(rhombus.svg, 1)[0] - starts[0]);
      expect(Math.max(...starts) - Math.min(...starts)).toBeLessThanOrEqual(sideLength + 1e-9);
    }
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
