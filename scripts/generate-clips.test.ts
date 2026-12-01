import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clipFileName } from "./clip-plan.ts";
import { generateClips } from "./generate-clips.ts";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "generate-clips.ts");

/**
 * Stand-in for the Python interpreter: speaks the protocol of piper_batch.py and writes a fake
 * .wav holding the text after a 44-byte header. Fails on « échec », writes a header without audio
 * for « vide », waits FAKE_DELAY_MS before each clip, and logs each start in starts.log.
 */
const FAKE_PYTHON = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
fs.appendFileSync(path.join(__dirname, "starts.log"), process.argv.slice(2).join(" ") + "\\n");
const header = "RIFF".padEnd(44, ".");
const delay = Number(process.env.FAKE_DELAY_MS || 0);
let chain = Promise.resolve();
console.log("noise that is not JSON");
console.log(JSON.stringify({ ready: true }));
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  chain = chain.then(() => new Promise((done) => setTimeout(done, delay))).then(() => {
    const job = JSON.parse(line);
    if (job.text === "échec") {
      console.log(JSON.stringify({ out: job.out, ok: false, error: "RuntimeError: boom" }));
      return;
    }
    fs.writeFileSync(job.out, job.text === "vide" ? header : header + job.text);
    console.log(JSON.stringify({ out: job.out, ok: true }));
  });
});
`;
const HEADER = "RIFF".padEnd(44, ".");

describe("generate-clips (with a fake Python)", () => {
  let dir: string;
  let out: string;
  let env: Record<string, string | undefined>;
  let stdout: string[];
  let stderr: string[];

  const run = (words: string[], argv: string[] = [], extra: Partial<Parameters<typeof generateClips>[0]> = {}) => {
    writeFileSync(join(dir, "mots.json"), JSON.stringify(words));
    stdout = [];
    stderr = [];
    return generateClips({
      argv,
      env,
      outDir: out,
      wordsFile: join(dir, "mots.json"),
      log: (line) => stdout.push(line),
      logError: (line) => stderr.push(line),
      ...extra,
    });
  };
  const manifest = () => JSON.parse(readFileSync(join(out, "manifest.json"), "utf8")) as { voice: string; clips: Record<string, string> };
  const clipPath = (word: string) => join(out, clipFileName(word));
  const clip = (word: string) => readFileSync(clipPath(word), "utf8");
  const starts = () => readFileSync(join(dir, "starts.log"), "utf8").trim().split("\n");
  const voice = (name: string) => writeFileSync(join(dir, "voices", `${name}.onnx`), "model");

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "generate-clips-"));
    out = join(dir, "clips");
    mkdirSync(join(dir, "voices"));
    voice("fr_FR-siwis-medium");
    writeFileSync(join(dir, "python"), FAKE_PYTHON);
    chmodSync(join(dir, "python"), 0o755);
    env = { ...process.env, PIPER_PYTHON: join(dir, "python"), PIPER_DATA_DIR: join(dir, "voices"), PIPER_VOICE: "", FAKE_DELAY_MS: "" };
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("generates one clip per word, named after the word, and the manifest", async () => {
    expect(await run(["le", "été", "cœur"], ["--concurrency", "2"])).toBe(0);
    expect(stderr).toEqual([]);
    expect(readdirSync(out).sort()).toEqual([clipFileName("le"), clipFileName("été"), clipFileName("cœur"), "manifest.json"].sort());
    expect(clip("été")).toBe(`${HEADER}été`);
    expect(manifest()).toEqual({
      version: 1,
      voice: "fr_FR-siwis-medium",
      clips: { le: clipFileName("le"), été: clipFileName("été"), cœur: clipFileName("cœur") },
    });
    expect(stdout).toContain("3/3");
  });

  it("starts as many Python processes as asked, each given the batch script and the model", async () => {
    await run(["le", "été", "cœur"], ["--concurrency", "2"]);
    expect(starts()).toHaveLength(2);
    expect(starts()[0]).toMatch(/piper_batch\.py --model .*fr_FR-siwis-medium\.onnx$/);
  });

  it("starts a single process with --concurrency 1, and never more than there are clips", async () => {
    await run(["le", "été", "cœur"], ["--concurrency", "1"]);
    expect(starts()).toHaveLength(1);
    rmSync(join(dir, "starts.log"));
    await run(["le", "été", "cœur", "noël"], ["--concurrency", "8"]);
    expect(starts()).toHaveLength(1);
  });

  describe("resuming", () => {
    it("does not generate again a clip listed in the manifest", async () => {
      await run(["le", "été"]);
      writeFileSync(clipPath("le"), `${HEADER}KEPT`);
      rmSync(clipPath("été"));
      expect(await run(["le", "été"])).toBe(0);
      expect(clip("le")).toBe(`${HEADER}KEPT`);
      expect(clip("été")).toBe(`${HEADER}été`);
      expect(stdout[0]).toContain("1 clips déjà présents, 1 à générer");
    });

    it("regenerates a clip reduced to its WAV header", async () => {
      await run(["le"]);
      writeFileSync(clipPath("le"), HEADER);
      await run(["le"]);
      expect(clip("le")).toBe(`${HEADER}le`);
    });

    it("does not trust the existing clips without a manifest", async () => {
      await run(["le", "été"]);
      writeFileSync(clipPath("le"), `${HEADER}UNKNOWN ORIGIN`);
      rmSync(join(out, "manifest.json"));
      await run(["le", "été"]);
      expect(clip("le")).toBe(`${HEADER}le`);
      expect(stdout[0]).toContain("0 clips déjà présents, 2 à générer");
    });

    it("does not start Python when there is nothing to do", async () => {
      await run(["le"]);
      rmSync(join(dir, "starts.log"));
      expect(await run(["le"])).toBe(0);
      expect(existsSync(join(dir, "starts.log"))).toBe(false);
    });

    it("only generates the new word when the list is edited, the other clips keeping their name", async () => {
      await run(["le", "cœur"]);
      writeFileSync(clipPath("cœur"), `${HEADER}KEPT`);
      expect(await run(["le", "été", "cœur"])).toBe(0);
      expect(clip("cœur")).toBe(`${HEADER}KEPT`);
      expect(clip("été")).toBe(`${HEADER}été`);
      expect(stdout[0]).toContain("2 clips déjà présents, 1 à générer");
    });
  });

  describe("overwriting", () => {
    /** Runs until the first clip is written, then reads the manifest while the others are pending. */
    const manifestDuringRun = async (words: string[], argv: string[]) => {
      env.FAKE_DELAY_MS = "150";
      const running = run(words, [...argv, "--concurrency", "1"]);
      await new Promise((resolve) => setTimeout(resolve, 60));
      const during = manifest();
      env.FAKE_DELAY_MS = "";
      await running;
      return during;
    };

    it("regenerates everything with --force, after taking the clips out of the manifest", async () => {
      await run(["le", "été"]);
      writeFileSync(clipPath("le"), `${HEADER}OLD`);
      const during = await manifestDuringRun(["le", "été"], ["--force"]);
      expect(during.clips).toEqual({});
      expect(clip("le")).toBe(`${HEADER}le`);
      expect(Object.keys(manifest().clips)).toEqual(["le", "été"]);
    });

    it("regenerates everything for another voice, after emptying the manifest", async () => {
      await run(["le", "été"]);
      voice("fr_FR-tom-medium");
      env.PIPER_VOICE = "fr_FR-tom-medium";
      const during = await manifestDuringRun(["le", "été"], []);
      expect(during).toMatchObject({ voice: "fr_FR-tom-medium", clips: {} });
      expect(manifest()).toMatchObject({ voice: "fr_FR-tom-medium", clips: { le: clipFileName("le") } });
      expect(stdout[0]).toContain("0 clips déjà présents, 2 à générer");
    });
  });

  describe("cleaning up", () => {
    it("removes the clips of words that left the list, and leftover partial files", async () => {
      await run(["le", "été"]);
      writeFileSync(join(out, "0001.wav"), `${HEADER}old index-based clip`);
      writeFileSync(join(out, `${clipFileName("le")}.part`), "partial");
      writeFileSync(join(out, ".gitkeep"), "");
      expect(await run(["le"])).toBe(0);
      expect(readdirSync(out).sort()).toEqual([".gitkeep", clipFileName("le"), "manifest.json"].sort());
    });

    it("leaves no temporary manifest behind", async () => {
      await run(["le"]);
      expect(readdirSync(out).filter((name) => name.endsWith(".tmp"))).toEqual([]);
    });
  });

  describe("failures", () => {
    it("returns 1 listing the words that failed, and leaves them out of the manifest", async () => {
      expect(await run(["le", "échec", "cœur"])).toBe(1);
      expect(stderr).toContain("1 mots en échec :");
      expect(stderr).toContain("  échec — RuntimeError: boom");
      expect(Object.keys(manifest().clips)).toEqual(["le", "cœur"]);
    });

    it("counts a clip reduced to its WAV header as a failure, and removes it", async () => {
      expect(await run(["le", "vide"])).toBe(1);
      expect(stderr.join("\n")).toContain("vide — clip vide");
      expect(Object.keys(manifest().clips)).toEqual(["le"]);
      expect(existsSync(clipPath("vide"))).toBe(false);
    });

    it("explains how to get the voice when its model is missing", async () => {
      rmSync(join(dir, "voices", "fr_FR-siwis-medium.onnx"));
      expect(await run(["le"])).toBe(1);
      const message = stderr.join("\n");
      expect(message).toContain("Voix Piper introuvable");
      expect(message).toContain(`piper.download_voices fr_FR-siwis-medium --data-dir ${join(dir, "voices")}`);
      expect(message).toContain("README");
      expect(existsSync(out)).toBe(false);
    });

    it("suggests no download when the voice is given as a path to a missing file", async () => {
      env.PIPER_VOICE = join(dir, "ailleurs", "ma-voix.onnx");
      expect(await run(["le"])).toBe(1);
      const message = stderr.join("\n");
      expect(message).toContain(`Fichier de voix introuvable : ${join(dir, "ailleurs", "ma-voix.onnx")}`);
      expect(message).not.toContain("download_voices");
    });

    it("uses a voice given as a path, named after its file", async () => {
      mkdirSync(join(dir, "ailleurs"));
      writeFileSync(join(dir, "ailleurs", "ma-voix.onnx"), "model");
      env.PIPER_VOICE = join(dir, "ailleurs", "ma-voix.onnx");
      expect(await run(["le"])).toBe(0);
      expect(manifest().voice).toBe("ma-voix");
      expect(starts()[0]).toContain(join(dir, "ailleurs", "ma-voix.onnx"));
    });

    it("explains how to install Piper when the module cannot be imported", async () => {
      writeFileSync(join(dir, "python"), "#!/usr/bin/env node\nprocess.exit(3);\n");
      expect(await run(["le"])).toBe(1);
      expect(stderr.join("\n")).toContain("pip install piper-tts");
      expect(stderr.join("\n")).toContain("README");
    });

    it("reports a Python interpreter that does not exist", async () => {
      env.PIPER_PYTHON = join(dir, "no-such-python");
      expect(await run(["le"])).toBe(1);
      expect(stderr.join("\n")).toContain("Interpréteur Python introuvable");
    });

    it("fails the remaining words when Piper dies in the middle", async () => {
      writeFileSync(
        join(dir, "python"),
        `#!/usr/bin/env node\nconsole.log('{"ready":true}');\nprocess.stdin.once("data", () => process.exit(9));\n`,
      );
      expect(await run(["le", "été"], ["--concurrency", "1"])).toBe(1);
      expect(stderr).toContain("2 mots en échec :");
    });
  });

  describe("usage errors: one clear line, exit code 2", () => {
    it("rejects an unknown option", async () => {
      expect(await run(["le"], ["--nope"])).toBe(2);
      expect(stderr).toEqual(["Erreur : Option inconnue : --nope (voir --help)"]);
    });

    it("rejects a word list that is not valid JSON", async () => {
      writeFileSync(join(dir, "cassé.json"), "[not json");
      expect(await run(["le"], [], { wordsFile: join(dir, "cassé.json") })).toBe(2);
      expect(stderr).toHaveLength(1);
      expect(stderr[0]).toContain("Liste de mots illisible");
    });

    it("rejects a word list that is not an array of words", async () => {
      writeFileSync(join(dir, "objet.json"), `{"le": 1}`);
      expect(await run(["le"], [], { wordsFile: join(dir, "objet.json") })).toBe(2);
      expect(stderr).toHaveLength(1);
    });

    it("prints the help", async () => {
      expect(await run(["le"], ["--help"])).toBe(0);
      expect(stdout.join("\n")).toContain("--force");
    });
  });

  it.each(["SIGINT", "SIGTERM", "SIGHUP"] as const)("on %s, keeps the clips done so far in the manifest and exits", async (signal) => {
    const signals = new EventEmitter();
    const exits: number[] = [];
    env.FAKE_DELAY_MS = "100";
    const running = run(["le", "été", "cœur", "noir", "blanc"], ["--concurrency", "1"], {
      signals: signals as unknown as NodeJS.Process,
      exit: (code) => exits.push(code),
    });
    while (!existsSync(clipPath("le"))) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    await new Promise((resolve) => setTimeout(resolve, 30));
    signals.emit(signal);
    expect(exits).toEqual([{ SIGINT: 130, SIGTERM: 143, SIGHUP: 129 }[signal]]);
    expect(Object.keys(manifest().clips)).toEqual(["le"]);
    expect(stderr.join("\n")).toContain(`Interrompu (${signal})`);
    await running;
    expect(signals.listenerCount(signal)).toBe(0);

    env.FAKE_DELAY_MS = "";
    expect(await run(["le", "été", "cœur", "noir", "blanc"])).toBe(0);
    expect(stdout[0]).toContain("1 clips déjà présents, 4 à générer");
  });

  describe("command line", () => {
    const cli = (...args: string[]) => spawnSync(process.execPath, [SCRIPT, ...args], { env: env as NodeJS.ProcessEnv, encoding: "utf8" });

    it("exits with code 2 and a single line, without a stack trace, on an unknown option", () => {
      const result = cli("--nope");
      expect(result.status).toBe(2);
      expect(result.stderr).toBe("Erreur : Option inconnue : --nope (voir --help)\n");
    });

    it("no longer accepts the test-only options", () => {
      expect(cli("--out", "x").status).toBe(2);
      expect(cli("--words", "x").status).toBe(2);
    });

    it("prints the help", () => {
      const result = cli("--help");
      expect(result.status).toBe(0);
      expect(result.stdout).toContain("--concurrency N");
    });
  });
});
