import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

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

test("validate --svg renders a rule-invalid board and retains failure status", async () => {
  const directory = await temporaryDirectory();
  try {
    const boardPath = join(directory, "invalid.json");
    const svgPath = join(directory, "invalid.svg");
    await writeFile(boardPath, JSON.stringify({
      width: 2,
      height: 1,
      cells: [{ tileType: 0, rotation: 0 }, { tileType: 0, rotation: 0 }],
    }), "utf8");
    const result = await runCli(["validate", boardPath, "--svg", svgPath]);
    assert.equal(result.code, 1);
    const json = JSON.parse(result.stdout) as Record<string, unknown>;
    assert.equal(json["valid"], false);
    assert.match(await readFile(svgPath, "utf8"), /<use /);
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

test("help documents SVG output for single-board commands", async () => {
  const result = await runCli(["help"]);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /validate <board\.json> \[--svg <file>\]/);
  assert.match(result.stdout, /generate .*\[--svg <file>\]/);
  assert.doesNotMatch(result.stdout, /enumerate .*--svg/);
});
