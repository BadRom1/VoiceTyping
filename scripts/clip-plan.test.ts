import { describe, expect, it } from "vitest";
import { parseClipManifest, type ClipManifest } from "../src/infrastructure/speech/clip-manifest.ts";
import {
  UsageError,
  buildClipManifest,
  clipFileName,
  defaultConcurrency,
  failedWords,
  isValidClipSize,
  parseArgs,
  planClips,
  resolveSettings,
  staleFiles,
} from "./clip-plan.ts";

describe("parseArgs", () => {
  it("has defaults", () => {
    expect(parseArgs([])).toEqual({ force: false, help: false });
  });

  it("reads every option", () => {
    expect(parseArgs(["--force", "--concurrency", "3"])).toEqual({ force: true, help: false, concurrency: 3 });
  });

  it("accepts the --option=value form", () => {
    expect(parseArgs(["--concurrency=2"])).toMatchObject({ concurrency: 2 });
  });

  it("reads --help", () => {
    expect(parseArgs(["-h"]).help).toBe(true);
    expect(parseArgs(["--help"]).help).toBe(true);
  });

  it.each([["--concurrency", "0"], ["--concurrency", "abc"], ["--concurrency", "1.5"], ["--concurrency"], ["--out", "x"], ["--nope"], ["extra"]])(
    "rejects %s %s as a usage error",
    (...argv) => {
      expect(() => parseArgs(argv.filter((arg) => arg !== undefined))).toThrow(UsageError);
    },
  );
});

describe("defaultConcurrency", () => {
  it("is half the CPU count, at least one", () => {
    expect(defaultConcurrency(16)).toBe(8);
    expect(defaultConcurrency(5)).toBe(2);
    expect(defaultConcurrency(1)).toBe(1);
    expect(defaultConcurrency(0)).toBe(1);
  });
});

describe("resolveSettings", () => {
  const root = "/repo";

  it("defaults to the venv Python when there is one", () => {
    expect(resolveSettings({}, root, true)).toEqual({
      python: "/repo/.venv/bin/python",
      voice: "fr_FR-siwis-medium",
      dataDir: "/repo/.piper-voices",
      modelPath: "/repo/.piper-voices/fr_FR-siwis-medium.onnx",
      voiceIsPath: false,
    });
  });

  it("defaults to python3 without a venv", () => {
    expect(resolveSettings({}, root, false).python).toBe("python3");
  });

  it("reads the environment", () => {
    const env = { PIPER_PYTHON: "/usr/bin/python3.12", PIPER_VOICE: "fr_FR-tom-medium", PIPER_DATA_DIR: "voices" };
    expect(resolveSettings(env, root, true)).toEqual({
      python: "/usr/bin/python3.12",
      voice: "fr_FR-tom-medium",
      dataDir: "/repo/voices",
      modelPath: "/repo/voices/fr_FR-tom-medium.onnx",
      voiceIsPath: false,
    });
  });

  it("ignores empty variables", () => {
    expect(resolveSettings({ PIPER_PYTHON: "", PIPER_VOICE: "", PIPER_DATA_DIR: "" }, root, false)).toEqual(
      resolveSettings({}, root, false),
    );
  });

  it("accepts a path to an .onnx file as the voice", () => {
    expect(resolveSettings({ PIPER_VOICE: "/models/ma-voix.onnx" }, root, false)).toMatchObject({
      modelPath: "/models/ma-voix.onnx",
      voice: "ma-voix",
      voiceIsPath: true,
    });
    expect(resolveSettings({ PIPER_VOICE: "models/ma-voix.onnx" }, root, false).modelPath).toBe("/repo/models/ma-voix.onnx");
  });
});

describe("clipFileName", () => {
  it("is the first 12 hex digits of the SHA-1 of the word, in plain ASCII", () => {
    expect(clipFileName("abc")).toBe("a9993e364706.wav");
    expect(clipFileName("été")).toMatch(/^[0-9a-f]{12}\.wav$/);
  });

  it("depends on the word only, so editing the list never shifts a clip to another word", () => {
    expect(clipFileName("été")).toBe(clipFileName("été"));
    expect(clipFileName("été")).not.toBe(clipFileName("ete"));
    expect(clipFileName("cœur")).not.toBe(clipFileName("coeur"));
  });

  it("names a word the same whatever its Unicode normalization", () => {
    expect(clipFileName("été")).toBe(clipFileName("été"));
  });
});

describe("buildClipManifest", () => {
  it("maps each word to the clip named after it", () => {
    expect(buildClipManifest(["le", "été"], "fr_FR-siwis-medium")).toEqual({
      version: 1,
      voice: "fr_FR-siwis-medium",
      clips: { le: clipFileName("le"), été: clipFileName("été") },
    });
  });

  it("leaves out the words that have no clip", () => {
    const manifest = buildClipManifest(["le", "été", "cœur"], "voix", new Set(["le", "cœur"]));
    expect(Object.keys(manifest.clips)).toEqual(["le", "cœur"]);
  });

  it("is not fooled by words named like object properties", () => {
    const manifest = buildClipManifest(["constructor", "valeur"], "voix");
    expect(Object.keys(manifest.clips)).toEqual(["constructor", "valeur"]);
  });

  it("produces a manifest the application accepts", () => {
    const manifest = buildClipManifest(["le", "été"], "voix");
    expect(parseClipManifest(JSON.parse(JSON.stringify(manifest)))).toEqual(manifest);
  });
});

describe("isValidClipSize", () => {
  it("rejects an empty file and a WAV header without audio", () => {
    expect(isValidClipSize(0)).toBe(false);
    expect(isValidClipSize(44)).toBe(false);
    expect(isValidClipSize(45)).toBe(true);
  });
});

describe("planClips", () => {
  const words = ["le", "été", "cœur"];
  const voice = "fr_FR-siwis-medium";
  const allFiles = new Set(words.map(clipFileName));
  const full: ClipManifest = buildClipManifest(words, voice);

  it("generates every clip on a first run", () => {
    expect(planClips({ words, voice, validFiles: new Set(), force: false })).toEqual({
      jobs: [
        { word: "le", file: clipFileName("le") },
        { word: "été", file: clipFileName("été") },
        { word: "cœur", file: clipFileName("cœur") },
      ],
      reused: [],
    });
  });

  it("keeps the clips the previous manifest vouches for", () => {
    const plan = planClips({ words, voice, validFiles: allFiles, previous: full, force: false });
    expect(plan).toEqual({ jobs: [], reused: words });
  });

  it("regenerates a clip whose file is missing or invalid", () => {
    const validFiles = new Set([clipFileName("le"), clipFileName("cœur")]);
    const plan = planClips({ words, voice, validFiles, previous: full, force: false });
    expect(plan.jobs.map((job) => job.word)).toEqual(["été"]);
    expect(plan.reused).toEqual(["le", "cœur"]);
  });

  it("does not trust files without a manifest", () => {
    const plan = planClips({ words, voice, validFiles: allFiles, force: false });
    expect(plan.jobs).toHaveLength(3);
    expect(plan.reused).toEqual([]);
  });

  it("does not trust a file the manifest does not list", () => {
    const previous = buildClipManifest(words, voice, new Set(["le"]));
    const plan = planClips({ words, voice, validFiles: allFiles, previous, force: false });
    expect(plan.reused).toEqual(["le"]);
  });

  it("only generates the new word when the list grows, without touching the others", () => {
    const previous = buildClipManifest(["le", "cœur"], voice);
    const plan = planClips({ words, voice, validFiles: allFiles, previous, force: false });
    expect(plan.jobs.map((job) => job.word)).toEqual(["été"]);
  });

  it("regenerates everything with --force", () => {
    const plan = planClips({ words, voice, validFiles: allFiles, previous: full, force: true });
    expect(plan.jobs).toHaveLength(3);
    expect(plan.reused).toEqual([]);
  });

  it("regenerates everything when the voice has changed", () => {
    const plan = planClips({ words, voice: "fr_FR-tom-medium", validFiles: allFiles, previous: full, force: false });
    expect(plan.jobs).toHaveLength(3);
  });
});

describe("failedWords", () => {
  it("lists the words whose clip could not be generated, in list order", () => {
    const jobs = ["le", "été", "cœur"].map((word) => ({ word, file: clipFileName(word) }));
    expect(failedWords(jobs, new Set(["été"]))).toEqual(["le", "cœur"]);
    expect(failedWords(jobs, new Set(["le", "été", "cœur"]))).toEqual([]);
  });
});

describe("staleFiles", () => {
  it("lists the clips no manifest entry points to, and the partial files", () => {
    const manifest = buildClipManifest(["le"], "voix");
    const files = [clipFileName("le"), "0001.wav", `${clipFileName("été")}.part`, "manifest.json", ".gitkeep", "notes.txt"];
    expect(staleFiles(files, manifest)).toEqual(["0001.wav", `${clipFileName("été")}.part`]);
  });
});
