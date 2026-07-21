#!/usr/bin/env node

import { readFile, writeFile } from "node:fs/promises";
import { realpathSync } from "node:fs";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { boardDocument, parseBoard, type Board } from "../model/board.js";
import { resolveRhombusAngleDegrees, resolveShape, type TileShape } from "../model/shape.js";
import { enumerateBoards } from "../solver/enumerate.js";
import { generateBoard } from "../solver/generate.js";
import { DEFAULT_MAX_CELL_COUNT, type GenerateOptions } from "../solver/constraints.js";
import { renderBoardSvg, type RenderBoardSvgOptions } from "../svg/render-board.js";
import { parseOpenPathData } from "../svg/path.js";
import { validateBoard } from "../validate/validate-board.js";
import { calculateVarietyMetrics } from "../variety/metrics.js";
import { generateVariedBoard } from "../variety/scoring.js";

interface ParsedArguments {
  readonly positional: readonly string[];
  readonly flags: ReadonlyMap<string, string | true>;
}

function parseArguments(args: readonly string[]): ParsedArguments {
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === undefined) {
      continue;
    }
    if (!argument.startsWith("--")) {
      positional.push(argument);
      continue;
    }
    const name = argument.slice(2);
    const next = args[index + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags.set(name, next);
      index += 1;
    } else {
      flags.set(name, true);
    }
  }
  return { positional, flags };
}

function numericFlag(flags: ParsedArguments["flags"], name: string, fallback?: number): number {
  const value = flags.get(name);
  if (value === undefined) {
    if (fallback !== undefined) {
      return fallback;
    }
    throw new Error(`Missing required --${name}`);
  }
  if (value === true || value.trim() === "") {
    throw new Error(`--${name} requires a number`);
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error(`--${name} must be a number`);
  }
  return parsed;
}

function fileFlag(flags: ParsedArguments["flags"], name: string): string | undefined {
  const value = flags.get(name);
  if (value === undefined) {
    return undefined;
  }
  if (value === true || value.trim() === "") {
    throw new Error(`--${name} requires a file path`);
  }
  return value;
}

function shapeFlag(
  flags: ParsedArguments["flags"],
  configValue: unknown,
): TileShape {
  const value = flags.get("shape");
  if (value === true) {
    throw new Error("--shape requires hex, square, or rhombus");
  }
  return resolveShape(value ?? configValue);
}

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, "utf8")) as unknown;
}

async function generationOptions(parsed: ParsedArguments): Promise<GenerateOptions> {
  const configPath = parsed.flags.get("config");
  const rawConfig = typeof configPath === "string" ? await readJson(configPath) : {};
  if (typeof rawConfig !== "object" || rawConfig === null || Array.isArray(rawConfig)) {
    throw new Error("Generation config must be a JSON object");
  }
  const config = rawConfig as Record<string, unknown>;
  const width = parsed.flags.has("width")
    ? numericFlag(parsed.flags, "width")
    : Number(config["width"]);
  const height = parsed.flags.has("height")
    ? numericFlag(parsed.flags, "height")
    : Number(config["height"]);
  const seedFlag = parsed.flags.get("seed");
  const timeoutFlag = parsed.flags.get("timeout-ms");
  const maxCellsFlag = parsed.flags.get("max-cells");
  const partialFlag = parsed.flags.get("partial");
  const partialBoard = typeof partialFlag === "string"
    ? parseBoard(await readJson(partialFlag))
    : (config["partialBoard"] === undefined ? undefined : parseBoard(config["partialBoard"]));
  const shape = shapeFlag(parsed.flags, config["shape"]);
  const rhombusAngleDegrees = parsed.flags.has("rhombus-angle")
    ? numericFlag(parsed.flags, "rhombus-angle")
    : config["rhombusAngleDegrees"];

  return {
    ...(config as unknown as GenerateOptions),
    shape,
    ...(rhombusAngleDegrees === undefined
      ? {}
      : { rhombusAngleDegrees: rhombusAngleDegrees as number }),
    width,
    height,
    ...(seedFlag === undefined ? {} : { seed: String(seedFlag) }),
    ...(timeoutFlag === undefined ? {} : { timeoutMs: numericFlag(parsed.flags, "timeout-ms") }),
    ...(maxCellsFlag === undefined ? {} : { maxCellCount: numericFlag(parsed.flags, "max-cells") }),
    ...(partialBoard === undefined ? {} : { partialBoard }),
  };
}

function printJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value)}\n`);
}

function usage(): string {
  return [
    "Usage:",
    "  tessellations validate <board.json> [--svg <file>] [--path <file>] [--blue-path <file>] [--color-borders]",
    "  tessellations generate [--shape <hex|square|rhombus>] [--rhombus-angle <degrees>] --width <n> --height <n> [--max-cells <n>] [--seed <seed>] [--partial <board.json>] [--svg <file>] [--path <file>] [--blue-path <file>] [--color-borders]",
    "  tessellations enumerate [--shape <hex|square|rhombus>] [--rhombus-angle <degrees>] --width <n> --height <n> [--max-cells <n>] [--max-solutions <n>] [--seed <seed>]",
    "",
    "  --path, --blue-path, and --color-borders require --svg; borders are black unless --color-borders is set",
  ].join("\n");
}

interface SvgOutputOptions {
  readonly outputPath?: string;
  readonly renderOptions: RenderBoardSvgOptions;
}

async function svgOutputOptions(parsed: ParsedArguments): Promise<SvgOutputOptions> {
  const outputPath = fileFlag(parsed.flags, "svg");
  const customPath = fileFlag(parsed.flags, "path");
  const customBluePath = fileFlag(parsed.flags, "blue-path");
  const colorBorders = parsed.flags.has("color-borders");
  if (customPath === undefined && customBluePath === undefined && !colorBorders) {
    return { ...(outputPath === undefined ? {} : { outputPath }), renderOptions: {} };
  }
  if (outputPath === undefined) {
    if (customPath !== undefined) {
      throw new Error("--path requires --svg");
    }
    if (customBluePath !== undefined) {
      throw new Error("--blue-path requires --svg");
    }
    throw new Error("--color-borders requires --svg");
  }
  const pathData = customPath === undefined ? undefined : await readFile(customPath, "utf8");
  const bluePathData = customBluePath === undefined
    ? undefined
    : await readFile(customBluePath, "utf8");
  if (pathData !== undefined) {
    parseOpenPathData(pathData);
  }
  if (bluePathData !== undefined) {
    parseOpenPathData(bluePathData);
  }
  return {
    outputPath,
    renderOptions: {
      ...(pathData === undefined ? {} : { pathData }),
      ...(bluePathData === undefined ? {} : { bluePathData }),
      ...(colorBorders ? { colorBorders: true } : {}),
    },
  };
}

async function runValidate(parsed: ParsedArguments): Promise<number> {
  const svg = await svgOutputOptions(parsed);
  const path = parsed.positional[0];
  if (path === undefined) {
    throw new Error("validate requires a board JSON path");
  }
  const board = parseBoard(await readJson(path));
  const result = validateBoard(board, { requireComplete: parsed.flags.has("require-complete") });
  if (svg.outputPath !== undefined) {
    await writeFile(svg.outputPath, renderBoardSvg(board, svg.renderOptions), "utf8");
  }
  printJson(result);
  return result.valid ? 0 : 1;
}

async function runGenerate(parsed: ParsedArguments): Promise<number> {
  const svg = await svgOutputOptions(parsed);
  const options = await generationOptions(parsed);
  const candidates = parsed.flags.has("candidates")
    ? numericFlag(parsed.flags, "candidates")
    : 1;
  const variedResult = candidates === 1
    ? undefined
    : generateVariedBoard({ ...options, candidateCount: candidates });
  const result = variedResult ?? generateBoard(options);
  const metrics = result.board === undefined ? undefined : calculateVarietyMetrics(result.board);
  const rhombusAngleDegrees = options.shape === "rhombus"
    ? resolveRhombusAngleDegrees(options.rhombusAngleDegrees)
    : undefined;
  if (svg.outputPath !== undefined && result.board !== undefined) {
    await writeFile(svg.outputPath, renderBoardSvg(result.board, svg.renderOptions), "utf8");
    return result.status === "solved" ? 0 : 1;
  }
  printJson({
    schemaVersion: 1,
    command: "generate",
    status: result.status,
    seed: result.seed,
    settings: {
      shape: options.shape,
      ...(rhombusAngleDegrees === undefined ? {} : { rhombusAngleDegrees }),
      width: options.width,
      height: options.height,
      maxCellCount: options.maxCellCount ?? DEFAULT_MAX_CELL_COUNT,
    },
    stats: result.stats,
    ...(metrics === undefined ? {} : { metrics }),
    ...(variedResult === undefined
      ? {}
      : { candidates: {
        requested: variedResult.candidateCount,
        solved: variedResult.solvedCandidateCount,
        score: variedResult.score,
        baseSeed: variedResult.candidateBaseSeed,
        selectedSeed: variedResult.selectedSeed,
      } }),
    ...(result.board === undefined ? {} : { board: boardDocument(result.board) }),
  });
  return result.status === "solved" ? 0 : 1;
}

async function runEnumerate(parsed: ParsedArguments): Promise<number> {
  const options = await generationOptions(parsed);
  const maxSolutions = parsed.flags.has("max-solutions")
    ? numericFlag(parsed.flags, "max-solutions")
    : undefined;
  let sequence = 0;
  const summary = enumerateBoards({
    ...options,
    ...(maxSolutions === undefined ? {} : { maxSolutions }),
  }, (board: Board) => {
    printJson({ schemaVersion: 1, kind: "solution", sequence, board: boardDocument(board) });
    sequence += 1;
  });
  printJson({ schemaVersion: 1, kind: "summary", ...summary });
  return summary.status === "timeout" || summary.status === "cancelled" ? 1 : 0;
}

export async function main(args: readonly string[] = process.argv.slice(2)): Promise<number> {
  const parsed = parseArguments(args);
  const command = parsed.positional[0];
  const commandArguments: ParsedArguments = command === undefined
    ? parsed
    : { positional: parsed.positional.slice(1), flags: parsed.flags };
  switch (command) {
    case "validate":
      return runValidate(commandArguments);
    case "generate":
      return runGenerate(commandArguments);
    case "enumerate":
      return runEnumerate(commandArguments);
    case "help":
    case undefined:
      process.stdout.write(`${usage()}\n`);
      return command === undefined ? 1 : 0;
    default:
      throw new Error(`Unknown command: ${command}\n${usage()}`);
  }
}

const isMain = process.argv[1] !== undefined
  && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));

if (isMain) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = 1;
    },
  );
}
