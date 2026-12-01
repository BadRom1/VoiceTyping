import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clipFileName, wavFileName } from "./clip-plan.ts";
import { generateClips } from "./generate-clips.ts";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "generate-clips.ts");

/**
 * Stand-in for the Python interpreter: speaks the protocol of piper_batch.py and writes a fake
 * .wav holding the text after a 44-byte header, first as a .wav.part that it renames after
 * FAKE_DELAY_MS. Fails on « échec », writes a header without audio for « vide », and logs each
 * start in starts.log.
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
  const job = JSON.parse(line);
  chain = chain.then(() => {
    if (job.text !== "échec") {
      fs.writeFileSync(job.out + ".part", job.text === "vide" ? header : header + job.text);
    }
    return new Promise((done) => setTimeout(done, delay));
  }).then(() => {
    if (job.text === "échec") {
      console.log(JSON.stringify({ out: job.out, ok: false, error: "RuntimeError: boom" }));
      return;
    }
    fs.renameSync(job.out + ".part", job.out);
    console.log(JSON.stringify({ out: job.out, ok: true }));
  });
});
`;
const WAV_HEADER = "RIFF".padEnd(44, ".");

/**
 * Stand-in for ffmpeg: lists libopus among its encoders (unless FAKE_NO_LIBOPUS is set), and
 * « encodes » by writing the audio of the WAV after a 600-byte fake Ogg header. Fails on
 * « illisible », writes headers without audio for « muet », and logs each call in ffmpeg.log.
 * With FAKE_ENCODE_DELAY_MS, the output stays truncated for that long before it is completed.
 */
const FAKE_FFMPEG = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const args = process.argv.slice(2);
fs.appendFileSync(path.join(__dirname, "ffmpeg.log"), args.join(" ") + "\\n");
if (args.includes("-encoders")) {
  console.log(process.env.FAKE_NO_LIBOPUS ? " A....D opus  Opus" : " A....D libopus  libopus Opus (codec opus)");
  process.exit(0);
}
const text = fs.readFileSync(args[args.indexOf("-i") + 1], "utf8").slice(44);
if (text === "illisible") {
  console.error("fake ffmpeg: noise");
  console.error("Invalid data found when processing input");
  process.exit(183);
}
const write = () => fs.writeFileSync(args.at(-1), text === "muet" ? "OggS".padEnd(136, ".") : "OggS".padEnd(600, ".") + text);
const delay = Number(process.env.FAKE_ENCODE_DELAY_MS || 0);
if (delay > 0) {
  fs.writeFileSync(args.at(-1), "OggS");
  setTimeout(write, delay);
} else {
  write();
}
`;
const HEADER = "OggS".padEnd(600, ".");

describe("generate-clips (with a fake Python and a fake ffmpeg)", () => {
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
  /** The ffmpeg calls that encode a clip, without the probe of the encoders. */
  const encodings = () =>
    readFileSync(join(dir, "ffmpeg.log"), "utf8")
      .trim()
      .split("\n")
      .filter((line) => !line.includes("-encoders"));
  const voice = (name: string) => writeFileSync(join(dir, "voices", `${name}.onnx`), "model");

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "generate-clips-"));
    out = join(dir, "clips");
    mkdirSync(join(dir, "voices"));
    voice("fr_FR-siwis-medium");
    writeFileSync(join(dir, "python"), FAKE_PYTHON);
    chmodSync(join(dir, "python"), 0o755);
    writeFileSync(join(dir, "ffmpeg"), FAKE_FFMPEG);
    chmodSync(join(dir, "ffmpeg"), 0o755);
    env = {
      ...process.env,
      PIPER_PYTHON: join(dir, "python"),
      PIPER_DATA_DIR: join(dir, "voices"),
      PIPER_VOICE: "",
      FFMPEG: join(dir, "ffmpeg"),
      FAKE_DELAY_MS: "",
      FAKE_ENCODE_DELAY_MS: "",
      FAKE_NO_LIBOPUS: "",
    };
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

  it("encodes each WAV of Piper into a mono Opus clip at 32 kb/s, and keeps no WAV", async () => {
    expect(await run(["le", "été"], ["--concurrency", "1"])).toBe(0);
    expect(encodings()).toHaveLength(2);
    const wav = join(out, wavFileName(clipFileName("le")));
    expect(encodings()[0]).toContain(`-i ${wav} -c:a libopus -b:a 32k -ac 1 -f ogg ${clipPath("le")}.part`);
    expect(readdirSync(out).filter((name) => !name.endsWith(".opus"))).toEqual(["manifest.json"]);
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

    it("regenerates a clip too small to hold any audio", async () => {
      await run(["le"]);
      writeFileSync(clipPath("le"), "OggS".padEnd(136, "."));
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

    it("starts neither Python nor ffmpeg when there is nothing to do", async () => {
      await run(["le"]);
      rmSync(join(dir, "starts.log"));
      rmSync(join(dir, "ffmpeg.log"));
      env.FFMPEG = join(dir, "no-such-ffmpeg");
      expect(await run(["le"])).toBe(0);
      expect(existsSync(join(dir, "starts.log"))).toBe(false);
      expect(existsSync(join(dir, "ffmpeg.log"))).toBe(false);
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

  describe("migrating a folder of WAV clips", () => {
    const oldClip = (word: string) => join(out, wavFileName(clipFileName(word)));
    /** What the previous version of the script left: one .wav per word and a manifest listing them. */
    const oldFolder = (words: string[]) => {
      mkdirSync(out);
      for (const word of words) {
        writeFileSync(oldClip(word), `${WAV_HEADER}OLD ${word}`);
      }
      const clips = Object.fromEntries(words.map((word) => [word, wavFileName(clipFileName(word))]));
      writeFileSync(join(out, "manifest.json"), JSON.stringify({ version: 1, voice: "fr_FR-siwis-medium", clips }));
    };

    it("regenerates every clip in Opus, removes the WAV files and lists the Opus ones", async () => {
      oldFolder(["le", "été", "parti"]);
      expect(await run(["le", "été"])).toBe(0);
      expect(stdout[0]).toContain("0 clips déjà présents, 2 à générer");
      expect(readdirSync(out).sort()).toEqual([clipFileName("le"), clipFileName("été"), "manifest.json"].sort());
      expect(clip("le")).toBe(`${HEADER}le`);
      expect(manifest().clips).toEqual({ le: clipFileName("le"), été: clipFileName("été") });
    });

    it("leaves the old folder untouched when ffmpeg is missing", async () => {
      oldFolder(["le"]);
      env.FFMPEG = join(dir, "no-such-ffmpeg");
      expect(await run(["le"])).toBe(1);
      expect(readFileSync(oldClip("le"), "utf8")).toBe(`${WAV_HEADER}OLD le`);
      expect(manifest().clips).toEqual({ le: wavFileName(clipFileName("le")) });
    });
  });

  describe("overwriting", () => {
    /** Runs until Piper is started, then reads the manifest while every clip is still pending. */
    const manifestDuringRun = async (words: string[], argv: string[]) => {
      env.FAKE_DELAY_MS = "150";
      rmSync(join(dir, "starts.log"));
      const running = run(words, [...argv, "--concurrency", "1"]);
      while (!existsSync(join(dir, "starts.log"))) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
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
      writeFileSync(join(out, "0001.opus"), `${HEADER}clip of no word`);
      writeFileSync(join(out, wavFileName(clipFileName("été"))), `${WAV_HEADER}left by an interruption`);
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

    it("counts a WAV reduced to its header as a failure, without encoding it", async () => {
      expect(await run(["le", "vide"])).toBe(1);
      expect(stderr.join("\n")).toContain("vide — clip vide");
      expect(Object.keys(manifest().clips)).toEqual(["le"]);
      expect(encodings()).toHaveLength(1);
      expect(readdirSync(out).sort()).toEqual([clipFileName("le"), "manifest.json"].sort());
    });

    it("counts an Opus file without audio as a failure, and removes it", async () => {
      expect(await run(["le", "muet"])).toBe(1);
      expect(stderr.join("\n")).toContain("muet — clip vide");
      expect(Object.keys(manifest().clips)).toEqual(["le"]);
      expect(readdirSync(out).sort()).toEqual([clipFileName("le"), "manifest.json"].sort());
    });

    it("reports the last line of ffmpeg when an encoding fails, and leaves no file behind", async () => {
      expect(await run(["le", "illisible", "cœur"])).toBe(1);
      expect(stderr).toContain("1 mots en échec :");
      expect(stderr).toContain("  illisible — ffmpeg (code 183) : Invalid data found when processing input");
      expect(Object.keys(manifest().clips)).toEqual(["le", "cœur"]);
      expect(readdirSync(out).sort()).toEqual([clipFileName("le"), clipFileName("cœur"), "manifest.json"].sort());
    });

    it("says in one line how to install ffmpeg when it is missing, before any synthesis", async () => {
      env.FFMPEG = join(dir, "no-such-ffmpeg");
      expect(await run(["le"])).toBe(1);
      expect(stderr).toHaveLength(1);
      expect(stderr[0]).not.toContain("\n");
      expect(stderr[0]).toContain(`ffmpeg introuvable : « ${join(dir, "no-such-ffmpeg")} »`);
      expect(stderr[0]).toContain("FFMPEG");
      expect(stderr[0]).toContain("sudo apt install ffmpeg");
      expect(existsSync(join(dir, "starts.log"))).toBe(false);
      expect(existsSync(out)).toBe(false);
    });

    it("refuses an ffmpeg built without libopus, before any synthesis", async () => {
      env.FAKE_NO_LIBOPUS = "1";
      expect(await run(["le"])).toBe(1);
      expect(stderr).toHaveLength(1);
      expect(stderr[0]).not.toContain("\n");
      expect(stderr[0]).toContain("libopus");
      expect(existsSync(join(dir, "starts.log"))).toBe(false);
      expect(existsSync(out)).toBe(false);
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

    it("leaves neither partial file nor WAV, and keeps the valid clips, when Piper breaks once started", async () => {
      await run(["le"]);
      const wav = join(out, wavFileName(clipFileName("été")));
      writeFileSync(`${wav}.part`, WAV_HEADER);
      writeFileSync(wav, `${WAV_HEADER}été`);
      writeFileSync(`${clipPath("été")}.part`, "OggS");
      // The first process gets ready, the second one cannot load the voice.
      writeFileSync(
        join(dir, "python"),
        `#!/usr/bin/env node
const fs = require("node:fs");
const log = require("node:path").join(__dirname, "starts.log");
fs.appendFileSync(log, "start\\n");
if (fs.readFileSync(log, "utf8").trim().split("\\n").length > 1) process.exit(4);
console.log('{"ready":true}');
process.stdin.resume();
`,
      );
      rmSync(join(dir, "starts.log"));
      expect(await run(["le", "été", "cœur"], ["--concurrency", "2"])).toBe(1);
      expect(stderr.join("\n")).toContain("n'a pas pu charger la voix");
      expect(readdirSync(out).sort()).toEqual([clipFileName("le"), "manifest.json"].sort());
      expect(manifest().clips).toEqual({ le: clipFileName("le") });
      expect(clip("le")).toBe(`${HEADER}le`);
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

  describe("interrupted in the middle of a clip: only complete clips are left, all listed", () => {
    const WORDS = ["le", "été", "cœur"];
    const wavPath = (word: string) => join(out, wavFileName(clipFileName(word)));
    /** Starts a slowed down run that has « le » already, and interrupts it once every given file is there. */
    const interruptOnce = async (slow: "FAKE_DELAY_MS" | "FAKE_ENCODE_DELAY_MS", files: () => string[]) => {
      await run(["le"]);
      env[slow] = "5000";
      const signals = new EventEmitter();
      const exits: number[] = [];
      const running = run(WORDS, ["--concurrency", "2"], {
        signals: signals as unknown as NodeJS.Process,
        exit: (code) => exits.push(code),
      });
      while (!files().every((file) => existsSync(file))) {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      signals.emit("SIGINT");
      return { exits, running };
    };
    const expectOnlyTheClipOfLe = () => {
      expect(readdirSync(out).sort()).toEqual([clipFileName("le"), "manifest.json"].sort());
      expect(manifest().clips).toEqual({ le: clipFileName("le") });
      expect(clip("le")).toBe(`${HEADER}le`);
    };

    it("removes the partial WAV files of the syntheses under way, before exiting", async () => {
      const { exits, running } = await interruptOnce("FAKE_DELAY_MS", () => [`${wavPath("été")}.part`, `${wavPath("cœur")}.part`]);
      // Checked before anything asynchronous runs: the real process has exited by now.
      expect(exits).toEqual([130]);
      expectOnlyTheClipOfLe();
      expect(await running).toBe(1);
      expectOnlyTheClipOfLe();
    });

    it("removes the WAV files and the partial clips of the encodings under way, before exiting", async () => {
      const { exits, running } = await interruptOnce("FAKE_ENCODE_DELAY_MS", () => [
        wavPath("été"),
        wavPath("cœur"),
        `${clipPath("été")}.part`,
        `${clipPath("cœur")}.part`,
      ]);
      expect(exits).toEqual([130]);
      expectOnlyTheClipOfLe();
      expect(await running).toBe(1);
      expectOnlyTheClipOfLe();
    });

    it("resumes with the missing clips alone", async () => {
      const { running } = await interruptOnce("FAKE_ENCODE_DELAY_MS", () => [`${clipPath("été")}.part`, `${clipPath("cœur")}.part`]);
      await running;
      env.FAKE_ENCODE_DELAY_MS = "";
      expect(await run(WORDS)).toBe(0);
      expect(stdout[0]).toContain("1 clips déjà présents, 2 à générer");
      expect(readdirSync(out).sort()).toEqual([...WORDS.map(clipFileName), "manifest.json"].sort());
    });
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
      expect(result.stdout).toContain("FFMPEG");
    });
  });
});
