import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { fundamentalPath, nativePathLength } from "../src/svg/path.js";

interface CliResult {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

const cliPath = fileURLToPath(new URL("../src/cli/tessera.js", import.meta.url));

async function runCli(args: readonly string[]): Promise<CliResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, ...args], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => { stdout += chunk; });
    child.stderr.on("data", (chunk: string) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

async function temporaryDirectory(): Promise<string> {
  return mkdtemp(join(tmpdir(), "tessellations-svg-test-"));
}

function fillStart(svg: string, index: number): readonly [number, number] {
  const match = svg.match(new RegExp(`data-cell-index="${index}"[^>]+ d="M ([^, ]+),([^ ]+)`));
  assert.notEqual(match, null);
  return [Number(match?.[1]), Number(match?.[2])];
}

test("generate --svg writes SVG without JSON stdout", async () => {
  const directory = await temporaryDirectory();
  try {
    const svgPath = join(directory, "generated.svg");
    const result = await runCli(["generate", "--width", "2", "--height", "1", "--seed", "svg-cli", "--svg", svgPath]);
    assert.equal(result.code, 0, result.stderr);
    assert.equal(result.stdout, "");
    const svg = await readFile(svgPath, "utf8");
    assert.match(svg, /^<svg /);
    assert.match(svg, /stroke-width="0\.35"/);
    assert.match(svg, /stroke="#000000"/);
    assert.doesNotMatch(svg, /stroke="#(?:d32f2f|1976d2)"/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("generate --svg uses the staggered rectangular hex footprint", async () => {
  const directory = await temporaryDirectory();
  try {
    const svgPath = join(directory, "staggered.svg");
    const result = await runCli([
      "generate", "--width", "3", "--height", "3", "--seed", "staggered-cli", "--svg", svgPath,
    ]);
    assert.equal(result.code, 0, result.stderr);
    const svg = await readFile(svgPath, "utf8");
    const first = fillStart(svg, 0);
    const second = fillStart(svg, 1);
    const third = fillStart(svg, 2);
    assert.ok(Math.abs(first[1] - third[1]) < 1e-9);
    assert.ok(Math.abs(second[1] - first[1] - Math.sqrt(3) * nativePathLength / 2) < 1e-9);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("generate --color-borders opts into red and blue SVG borders", async () => {
  const directory = await temporaryDirectory();
  try {
    const svgPath = join(directory, "colored.svg");
    const result = await runCli([
      "generate", "--width", "1", "--height", "1", "--seed", "colored-borders",
      "--svg", svgPath, "--color-borders",
    ]);
    assert.equal(result.code, 0, result.stderr);
    const svg = await readFile(svgPath, "utf8");
    assert.match(svg, /stroke="#d32f2f"/);
    assert.match(svg, /stroke="#1976d2"/);
    assert.doesNotMatch(svg, /stroke="#000000"/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("generate --svg --path uses studio path data without JSON stdout", async () => {
  const directory = await temporaryDirectory();
  try {
    const pathPath = join(directory, "edge.path");
    const svgPath = join(directory, "generated.svg");
    await writeFile(pathPath, "M 0 0 C .2 -.4 .8 -.4 1 0", "utf8");
    const result = await runCli([
      "generate", "--width", "2", "--height", "1", "--seed", "custom-svg-cli",
      "--svg", svgPath, "--path", pathPath,
    ]);
    assert.equal(result.code, 0, result.stderr);
    assert.equal(result.stdout, "");
    const svg = await readFile(svgPath, "utf8");
    assert.match(svg, /<path id="tessellations-edge-path"/);
    assert.ok(!svg.includes(`d="${fundamentalPath}"`));
    assert.match(svg, /data-tile-fill="true"/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("generate --svg --path --blue-path emits independent edge definitions", async () => {
  const directory = await temporaryDirectory();
  try {
    const redPath = join(directory, "red.path");
    const bluePath = join(directory, "blue.path");
    const svgPath = join(directory, "generated.svg");
    await writeFile(redPath, "M 0 0 C .2 -.4 .8 -.4 1 0", "utf8");
    await writeFile(bluePath, "M 0 0 C .2 .7 .8 .7 1 0", "utf8");
    const result = await runCli([
      "generate", "--width", "2", "--height", "1", "--seed", "blue-svg-cli",
      "--svg", svgPath, "--path", redPath, "--blue-path", bluePath,
    ]);
    assert.equal(result.code, 0, result.stderr);
    assert.equal(result.stdout, "");
    const svg = await readFile(svgPath, "utf8");
    assert.match(svg, /id="tessellations-edge-path-red"/);
    assert.match(svg, /id="tessellations-edge-path-blue"/);
    assert.match(svg, /href="#tessellations-edge-path-blue"[^>]+data-color="blue"/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("validate accepts --blue-path without --path and retains validation status", async () => {
  const directory = await temporaryDirectory();
  try {
    const boardPath = join(directory, "invalid.json");
    const bluePath = join(directory, "blue.path");
    const svgPath = join(directory, "invalid.svg");
    await writeFile(boardPath, JSON.stringify({
      width: 2,
      height: 1,
      cells: [{ tileType: 0, rotation: 0 }, { tileType: 0, rotation: 0 }],
    }), "utf8");
    await writeFile(bluePath, "M 0 0 Q .5 .8 1 0", "utf8");
    const result = await runCli([
      "validate", boardPath, "--svg", svgPath, "--blue-path", bluePath,
    ]);
    assert.equal(result.code, 1);
    assert.equal((JSON.parse(result.stdout) as Record<string, unknown>)["valid"], false);
    const svg = await readFile(svgPath, "utf8");
    assert.match(svg, new RegExp(`<path id="tessellations-edge-path-red" d="${fundamentalPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"/>`));
    assert.match(svg, /id="tessellations-edge-path-blue"/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("validate --svg renders a rule-invalid board and retains failure status", async () => {
  const directory = await temporaryDirectory();
  try {
    const boardPath = join(directory, "invalid.json");
    const svgPath = join(directory, "invalid.svg");
    const pathPath = join(directory, "edge.path");
    await writeFile(boardPath, JSON.stringify({
      width: 2,
      height: 1,
      cells: [{ tileType: 0, rotation: 0 }, { tileType: 0, rotation: 0 }],
    }), "utf8");
    await writeFile(pathPath, "M 0 0 Q .5 -.5 1 0", "utf8");
    const result = await runCli(["validate", boardPath, "--svg", svgPath, "--path", pathPath]);
    assert.equal(result.code, 1);
    const json = JSON.parse(result.stdout) as Record<string, unknown>;
    assert.equal(json["valid"], false);
    const svg = await readFile(svgPath, "utf8");
    assert.match(svg, /<use /);
    assert.ok(!svg.includes(`d="${fundamentalPath}"`));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("unsolved generation does not create an SVG", async () => {
  const directory = await temporaryDirectory();
  try {
    const svgPath = join(directory, "missing.svg");
    const result = await runCli(["generate", "--width", "2", "--height", "2", "--timeout-ms", "0", "--svg", svgPath]);
    assert.equal(result.code, 1);
    const json = JSON.parse(result.stdout) as Record<string, unknown>;
    assert.equal(json["status"], "timeout");
    await assert.rejects(access(svgPath));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("bare --svg and filesystem failures are reported", async () => {
  const bare = await runCli(["generate", "--width", "1", "--height", "1", "--svg"]);
  assert.equal(bare.code, 1);
  assert.match(bare.stderr, /--svg requires a file path/);

  const directory = await temporaryDirectory();
  try {
    const result = await runCli([
      "generate", "--width", "1", "--height", "1", "--seed", "write-failure",
      "--svg", join(directory, "missing", "board.svg"),
    ]);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /ENOENT/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("custom path option errors are early and do not create SVG output", async () => {
  const bare = await runCli(["generate", "--width", "1", "--height", "1", "--path"]);
  assert.equal(bare.code, 1);
  assert.match(bare.stderr, /--path requires a file path/);

  const withoutSvg = await runCli([
    "generate", "--width", "1", "--height", "1", "--path", "edge.path",
  ]);
  assert.equal(withoutSvg.code, 1);
  assert.match(withoutSvg.stderr, /--path requires --svg/);

  const directory = await temporaryDirectory();
  try {
    const svgPath = join(directory, "invalid.svg");
    const missingPath = join(directory, "missing.path");
    const missing = await runCli([
      "generate", "--width", "1", "--height", "1",
      "--svg", svgPath, "--path", missingPath,
    ]);
    assert.equal(missing.code, 1);
    assert.match(missing.stderr, /ENOENT/);
    await assert.rejects(access(svgPath));

    const malformedPath = join(directory, "malformed.path");
    await writeFile(malformedPath, "M 0 0 Z", "utf8");
    const malformed = await runCli([
      "generate", "--width", "2", "--height", "2", "--timeout-ms", "0",
      "--svg", svgPath, "--path", malformedPath,
    ]);
    assert.equal(malformed.code, 1);
    assert.match(malformed.stderr, /SVG command Z is not supported/);
    assert.equal(malformed.stdout, "");
    await assert.rejects(access(svgPath));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("blue path option errors are early and do not create SVG output", async () => {
  const bare = await runCli(["generate", "--width", "1", "--height", "1", "--blue-path"]);
  assert.equal(bare.code, 1);
  assert.match(bare.stderr, /--blue-path requires a file path/);

  const withoutSvg = await runCli([
    "generate", "--width", "1", "--height", "1", "--blue-path", "blue.path",
  ]);
  assert.equal(withoutSvg.code, 1);
  assert.match(withoutSvg.stderr, /--blue-path requires --svg/);

  const directory = await temporaryDirectory();
  try {
    const svgPath = join(directory, "invalid.svg");
    const missing = await runCli([
      "generate", "--width", "1", "--height", "1",
      "--svg", svgPath, "--blue-path", join(directory, "missing.path"),
    ]);
    assert.equal(missing.code, 1);
    assert.match(missing.stderr, /ENOENT/);
    await assert.rejects(access(svgPath));

    const malformedPath = join(directory, "malformed-blue.path");
    await writeFile(malformedPath, "M 0 0 Z", "utf8");
    const malformed = await runCli([
      "generate", "--width", "2", "--height", "2", "--timeout-ms", "0",
      "--svg", svgPath, "--blue-path", malformedPath,
    ]);
    assert.equal(malformed.code, 1);
    assert.match(malformed.stderr, /SVG command Z is not supported/);
    assert.equal(malformed.stdout, "");
    await assert.rejects(access(svgPath));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("--color-borders requires SVG output", async () => {
  const result = await runCli([
    "generate", "--width", "1", "--height", "1", "--color-borders",
  ]);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /--color-borders requires --svg/);
});

test("unsolved generation with a valid custom path still does not create an SVG", async () => {
  const directory = await temporaryDirectory();
  try {
    const pathPath = join(directory, "edge.path");
    const svgPath = join(directory, "missing.svg");
    await writeFile(pathPath, "M 0 0 L 1 0", "utf8");
    const result = await runCli([
      "generate", "--width", "2", "--height", "2", "--timeout-ms", "0",
      "--svg", svgPath, "--path", pathPath,
    ]);
    assert.equal(result.code, 1);
    assert.equal((JSON.parse(result.stdout) as Record<string, unknown>)["status"], "timeout");
    await assert.rejects(access(svgPath));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("help documents SVG output for single-board commands", async () => {
  const result = await runCli(["help"]);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /validate <board\.json> \[--svg <file>\] \[--path <file>\]/);
  assert.match(result.stdout, /generate .*\[--svg <file>\] \[--path <file>\]/);
  assert.match(result.stdout, /validate .*\[--blue-path <file>\]/);
  assert.match(result.stdout, /generate .*\[--blue-path <file>\]/);
  assert.match(result.stdout, /validate .*\[--color-borders\]/);
  assert.match(result.stdout, /generate .*\[--color-borders\]/);
  assert.doesNotMatch(result.stdout, /enumerate .*--svg/);
  assert.doesNotMatch(result.stdout, /enumerate .*--path/);
  assert.doesNotMatch(result.stdout, /enumerate .*--color-borders/);
  assert.match(result.stdout, /--path, --blue-path, and --color-borders require --svg/);
  assert.match(result.stdout, /--shape <hex\|square\|rhombus>/);
  assert.match(result.stdout, /--rhombus-angle <degrees>/);
  assert.match(result.stdout, /--max-cells <n>/);
});

test("CLI entrypoint executes through a package-manager-style symlink", async () => {
  const directory = await temporaryDirectory();
  try {
    const linkedCli = join(directory, "tessellations.js");
    await symlink(cliPath, linkedCli);
    const result = await new Promise<CliResult>((resolve, reject) => {
      const child = spawn(process.execPath, [linkedCli, "help"], { stdio: ["ignore", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", (chunk: string) => { stdout += chunk; });
      child.stderr.on("data", (chunk: string) => { stderr += chunk; });
      child.on("error", reject);
      child.on("close", (code) => resolve({ code, stdout, stderr }));
    });
    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stdout, /^Usage:/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("CLI defaults to hex and emits explicit resolved shape", async () => {
  const result = await runCli(["generate", "--width", "1", "--height", "1", "--seed", "shape-default"]);
  assert.equal(result.code, 0, result.stderr);
  const json = JSON.parse(result.stdout) as {
    settings: { shape: string; maxCellCount: number };
    board: { shape: string };
  };
  assert.equal(json.settings.shape, "hex");
  assert.equal(json.settings.maxCellCount, 2_000);
  assert.equal(json.board.shape, "hex");
});

test("--max-cells overrides config and is reported in generation settings", async () => {
  const directory = await temporaryDirectory();
  try {
    const configPath = join(directory, "config.json");
    await writeFile(configPath, JSON.stringify({
      shape: "rhombus",
      width: 2,
      height: 1,
      maxCellCount: 1,
      seed: "max-cells-config",
    }), "utf8");

    const limited = await runCli(["generate", "--config", configPath]);
    assert.equal(limited.code, 1);
    assert.match(limited.stderr, /1-cell limit \(2 x 1\)/);

    const overridden = await runCli([
      "generate", "--config", configPath, "--max-cells", "2",
    ]);
    assert.equal(overridden.code, 0, overridden.stderr);
    const output = JSON.parse(overridden.stdout) as {
      settings: { maxCellCount: number };
      board: { cells: unknown[] };
    };
    assert.equal(output.settings.maxCellCount, 2);
    assert.equal(output.board.cells.length, 2);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("square generation composes with SVG and custom paths", async () => {
  const directory = await temporaryDirectory();
  try {
    const svgPath = join(directory, "square.svg");
    const pathPath = join(directory, "edge.path");
    await writeFile(pathPath, "M 0 0 C .2 -.4 .8 -.4 1 0", "utf8");
    const result = await runCli([
      "generate", "--shape", "square", "--width", "2", "--height", "1",
      "--seed", "square-cli", "--svg", svgPath, "--path", pathPath,
    ]);
    assert.equal(result.code, 0, result.stderr);
    assert.equal(result.stdout, "");
    assert.equal((await readFile(svgPath, "utf8")).match(/<use /g)?.length, 7);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("shape config is supported and explicit CLI shape wins", async () => {
  const directory = await temporaryDirectory();
  try {
    const configPath = join(directory, "config.json");
    await writeFile(configPath, JSON.stringify({ shape: "square", width: 1, height: 1, seed: "config-shape" }), "utf8");
    const configured = await runCli(["generate", "--config", configPath]);
    assert.equal(configured.code, 0, configured.stderr);
    assert.equal((JSON.parse(configured.stdout) as { board: { shape: string } }).board.shape, "square");

    const overridden = await runCli(["generate", "--config", configPath, "--shape", "hex"]);
    assert.equal(overridden.code, 0, overridden.stderr);
    assert.equal((JSON.parse(overridden.stdout) as { board: { shape: string } }).board.shape, "hex");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("square enumeration emits square boards and shape errors are clear", async () => {
  const enumerated = await runCli([
    "enumerate", "--shape", "square", "--width", "1", "--height", "1",
    "--max-solutions", "2", "--seed", "square-enumerate",
  ]);
  assert.equal(enumerated.code, 0, enumerated.stderr);
  const lines = enumerated.stdout.trim().split("\n").map((line) => JSON.parse(line) as Record<string, unknown>);
  assert.equal((lines[0]?.["board"] as { shape: string }).shape, "square");
  assert.equal(lines.at(-1)?.["solutionCount"], 2);

  const bare = await runCli(["generate", "--shape", "--width", "1", "--height", "1"]);
  assert.equal(bare.code, 1);
  assert.match(bare.stderr, /--shape requires hex, square, or rhombus/);

  const invalid = await runCli(["generate", "--shape", "triangle", "--width", "1", "--height", "1"]);
  assert.equal(invalid.code, 1);
  assert.match(invalid.stderr, /Shape must be "hex", "square", or "rhombus"/);
});

test("validate reads square shape from JSON and legacy JSON remains hex", async () => {
  const directory = await temporaryDirectory();
  try {
    const squarePath = join(directory, "square.json");
    await writeFile(squarePath, JSON.stringify({
      shape: "square",
      width: 1,
      height: 1,
      cells: [{ tileType: 3, rotation: 3 }],
    }), "utf8");
    const square = await runCli(["validate", squarePath, "--require-complete"]);
    assert.equal(square.code, 0, square.stderr);

    const legacyPath = join(directory, "legacy.json");
    await writeFile(legacyPath, JSON.stringify({
      width: 1,
      height: 1,
      cells: [{ tileType: 7, rotation: 5 }],
    }), "utf8");
    const legacy = await runCli(["validate", legacyPath, "--require-complete"]);
    assert.equal(legacy.code, 0, legacy.stderr);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("rhombus generation emits resolved angle, metrics, SVG, and custom paths", async () => {
  const directory = await temporaryDirectory();
  try {
    const svgPath = join(directory, "rhombus.svg");
    const pathPath = join(directory, "edge.path");
    await writeFile(pathPath, "M 0 0 C .2 -.5 .8 -.5 1 0", "utf8");
    const result = await runCli([
      "generate", "--shape", "rhombus", "--rhombus-angle", "72.5",
      "--width", "2", "--height", "1", "--seed", "rhombus-cli",
      "--svg", svgPath, "--path", pathPath,
    ]);
    assert.equal(result.code, 0, result.stderr);
    assert.equal(result.stdout, "");
    const svg = await readFile(svgPath, "utf8");
    assert.equal(svg.match(/<use /g)?.length, 7);
    assert.ok(!svg.includes(`d="${fundamentalPath}"`));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("rhombus angle config precedence, defaults, and shape errors are explicit", async () => {
  const directory = await temporaryDirectory();
  try {
    const configPath = join(directory, "rhombus-config.json");
    await writeFile(configPath, JSON.stringify({
      shape: "rhombus",
      rhombusAngleDegrees: 81,
      width: 1,
      height: 1,
      seed: "rhombus-config",
    }), "utf8");
    const configured = await runCli(["generate", "--config", configPath]);
    assert.equal(configured.code, 0, configured.stderr);
    assert.equal(
      (JSON.parse(configured.stdout) as { board: { rhombusAngleDegrees: number } }).board.rhombusAngleDegrees,
      81,
    );

    const overridden = await runCli([
      "generate", "--config", configPath, "--rhombus-angle", "43.25",
    ]);
    assert.equal(overridden.code, 0, overridden.stderr);
    assert.equal(
      (JSON.parse(overridden.stdout) as { board: { rhombusAngleDegrees: number } }).board.rhombusAngleDegrees,
      43.25,
    );

    const defaulted = await runCli([
      "generate", "--shape", "rhombus", "--width", "1", "--height", "1",
    ]);
    assert.equal(defaulted.code, 0, defaulted.stderr);
    assert.equal(
      (JSON.parse(defaulted.stdout) as { board: { rhombusAngleDegrees: number } }).board.rhombusAngleDegrees,
      60,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }

  const bare = await runCli([
    "generate", "--shape", "rhombus", "--rhombus-angle", "--width", "1", "--height", "1",
  ]);
  assert.equal(bare.code, 1);
  assert.match(bare.stderr, /--rhombus-angle requires a number/);

  const degenerate = await runCli([
    "generate", "--shape", "rhombus", "--rhombus-angle", "180", "--width", "1", "--height", "1",
  ]);
  assert.equal(degenerate.code, 1);
  assert.match(degenerate.stderr, /strictly between 0 and 180/);

  const wrongShape = await runCli([
    "generate", "--shape", "square", "--rhombus-angle", "60", "--width", "1", "--height", "1",
  ]);
  assert.equal(wrongShape.code, 1);
  assert.match(wrongShape.stderr, /only valid for rhombus/);
});

test("rhombus enumeration and validation retain serialized geometry", async () => {
  const enumerated = await runCli([
    "enumerate", "--shape", "rhombus", "--rhombus-angle", "104",
    "--width", "2", "--height", "2", "--seed", "rhombus-enumerate",
  ]);
  assert.equal(enumerated.code, 0, enumerated.stderr);
  const lines = enumerated.stdout.trim().split("\n").map((line) => JSON.parse(line) as Record<string, unknown>);
  assert.equal(lines.at(-1)?.["solutionCount"], 4);
  assert.ok(lines.slice(0, -1).every((line) => (
    (line["board"] as { shape: string; rhombusAngleDegrees: number }).shape === "rhombus"
    && (line["board"] as { rhombusAngleDegrees: number }).rhombusAngleDegrees === 104
  )));

  const directory = await temporaryDirectory();
  try {
    const boardPath = join(directory, "rhombus.json");
    await writeFile(boardPath, JSON.stringify((lines[0]?.["board"])), "utf8");
    const validated = await runCli(["validate", boardPath, "--require-complete"]);
    assert.equal(validated.code, 0, validated.stderr);
    assert.equal((JSON.parse(validated.stdout) as { valid: boolean }).valid, true);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
