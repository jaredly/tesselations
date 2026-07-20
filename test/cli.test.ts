import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { fundamentalPath } from "../src/svg/path.js";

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
  return mkdtemp(join(tmpdir(), "tessera-svg-test-"));
}

test("generate --svg writes SVG and preserves JSON stdout", async () => {
  const directory = await temporaryDirectory();
  try {
    const svgPath = join(directory, "generated.svg");
    const result = await runCli(["generate", "--width", "2", "--height", "1", "--seed", "svg-cli", "--svg", svgPath]);
    assert.equal(result.code, 0, result.stderr);
    const json = JSON.parse(result.stdout) as Record<string, unknown>;
    assert.equal(json["status"], "solved");
    assert.match(await readFile(svgPath, "utf8"), /^<svg /);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("generate --svg --path uses studio path data and preserves JSON stdout", async () => {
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
    const json = JSON.parse(result.stdout) as Record<string, unknown>;
    assert.equal(json["status"], "solved");
    const svg = await readFile(svgPath, "utf8");
    assert.match(svg, /<path id="tessera-edge-path"/);
    assert.ok(!svg.includes(`d="${fundamentalPath}"`));
    assert.match(svg, /data-tile-fill="true"/);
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
  assert.doesNotMatch(result.stdout, /enumerate .*--svg/);
  assert.doesNotMatch(result.stdout, /enumerate .*--path/);
  assert.match(result.stdout, /--path requires --svg/);
});
