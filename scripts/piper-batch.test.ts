import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const BATCH_SCRIPT = join(HERE, "piper_batch.py");
const FAKE_PIPER = join(HERE, "test-fixtures", "fake_piper");
const hasPython = spawnSync("python3", ["--version"]).status === 0;

/** Runs the real piper_batch.py with the real python3, against a fake `piper` module. */
describe.skipIf(!hasPython)("piper_batch.py (real python3, fake piper module)", () => {
  let dir: string;
  let model: string;

  const run = (jobs: { text: string; out: string }[], options: { pythonPath?: string; modelPath?: string } = {}) => {
    const result = spawnSync("python3", [BATCH_SCRIPT, "--model", options.modelPath ?? model], {
      input: jobs.map((job) => `${JSON.stringify(job)}\n`).join(""),
      encoding: "utf8",
      env: { ...process.env, PYTHONPATH: options.pythonPath ?? FAKE_PIPER, PYTHONDONTWRITEBYTECODE: "1" },
    });
    const messages = result.stdout
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    return { ...result, messages };
  };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "piper-batch-"));
    model = join(dir, "voix.onnx");
    writeFileSync(model, "model");
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("announces it is ready, then writes one valid WAV per job", () => {
    const first = join(dir, "a.wav");
    const second = join(dir, "b.wav");
    const result = run([
      { text: "été", out: first },
      { text: "cœur", out: second },
    ]);
    expect(result.status).toBe(0);
    expect(result.messages).toEqual([{ ready: true }, { out: first, ok: true }, { out: second, ok: true }]);
    expect(readFileSync(first).subarray(0, 4).toString()).toBe("RIFF");
    expect(statSync(first).size).toBe(44 + 400);
    expect(readdirSync(dir).sort()).toEqual(["a.wav", "b.wav", "voix.onnx"]);
  });

  it("keeps the protocol clean of what the library prints", () => {
    const result = run([{ text: "été", out: join(dir, "a.wav") }]);
    expect(result.stdout).not.toContain("fake piper");
    expect(result.stderr).toContain("fake piper: synthesized été");
  });

  it("reports the real error of a word that fails, leaves no partial file, and goes on", () => {
    const failed = join(dir, "a.wav");
    const next = join(dir, "b.wav");
    const result = run([
      { text: "échec", out: failed },
      { text: "été", out: next },
    ]);
    expect(result.status).toBe(0);
    expect(result.messages).toEqual([
      { ready: true },
      { out: failed, ok: false, error: "RuntimeError: synthèse impossible" },
      { out: next, ok: true },
    ]);
    expect(readdirSync(dir).sort()).toEqual(["b.wav", "voix.onnx"]);
  });

  it("does not replace an existing clip when its synthesis fails", () => {
    const out = join(dir, "a.wav");
    writeFileSync(out, "previous clip");
    run([{ text: "échec", out }]);
    expect(readFileSync(out, "utf8")).toBe("previous clip");
    expect(existsSync(`${out}.part`)).toBe(false);
  });

  it("reports a line that is not a job", () => {
    const result = spawnSync("python3", [BATCH_SCRIPT, "--model", model], {
      input: "not json\n",
      encoding: "utf8",
      env: { ...process.env, PYTHONPATH: FAKE_PIPER, PYTHONDONTWRITEBYTECODE: "1" },
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('"ok": false');
  });

  it("exits with code 3 when the piper module cannot be imported", () => {
    const broken = join(dir, "broken");
    mkdirSync(join(broken, "piper"), { recursive: true });
    writeFileSync(join(broken, "piper", "__init__.py"), 'raise ImportError("No module named piper (simulated)")\n');
    const result = run([{ text: "été", out: join(dir, "a.wav") }], { pythonPath: broken });
    expect(result.status).toBe(3);
    expect(result.messages).toEqual([]);
    expect(result.stderr).toContain("cannot import piper");
  });

  it("exits with code 4 when the model cannot be loaded", () => {
    const result = run([{ text: "été", out: join(dir, "a.wav") }], { modelPath: join(dir, "absent.onnx") });
    expect(result.status).toBe(4);
    expect(result.messages).toEqual([]);
    expect(result.stderr).toContain("cannot load the voice");
  });
});
