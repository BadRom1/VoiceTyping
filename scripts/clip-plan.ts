// Pure logic of generate-clips.ts. Run by Node without a build: erasable TypeScript syntax only,
// and relative imports with their .ts extension.
import { createHash } from "node:crypto";
import { basename, isAbsolute, join, resolve } from "node:path";
import { CLIP_MANIFEST_VERSION, type ClipManifest } from "../src/infrastructure/speech/clip-manifest.ts";

export const DEFAULT_VOICE = "fr_FR-siwis-medium";
export const DEFAULT_DATA_DIR = ".piper-voices";

/** A mistake in how the command was called: reported in one line, exit code 2. */
export class UsageError extends Error {}

export interface CliArgs {
  readonly force: boolean;
  readonly help: boolean;
  readonly concurrency?: number;
}

export function parseArgs(argv: readonly string[]): CliArgs {
  const args: { force: boolean; help: boolean; concurrency?: number } = { force: false, help: false };
  const queue = argv.flatMap((arg) => {
    const match = /^(--[a-z-]+)=(.*)$/.exec(arg);
    return match === null ? [arg] : [match[1] as string, match[2] as string];
  });
  for (let arg = queue.shift(); arg !== undefined; arg = queue.shift()) {
    if (arg === "--force") {
      args.force = true;
    } else if (arg === "--help" || arg === "-h") {
      args.help = true;
    } else if (arg === "--concurrency") {
      const value = queue.shift() ?? "";
      if (!/^[1-9]\d*$/.test(value)) {
        throw new UsageError(`--concurrency attend un entier ≥ 1, reçu « ${value} »`);
      }
      args.concurrency = Number(value);
    } else {
      throw new UsageError(`Option inconnue : ${arg} (voir --help)`);
    }
  }
  return args;
}

/** Half the CPUs, at least one worker. */
export function defaultConcurrency(cpuCount: number): number {
  return Math.max(1, Math.floor(cpuCount / 2));
}

export interface PiperSettings {
  /** Python interpreter that has the `piper` module. */
  readonly python: string;
  /** Voice name, written in the manifest. */
  readonly voice: string;
  readonly dataDir: string;
  /** The .onnx model of the voice. */
  readonly modelPath: string;
  /** True when PIPER_VOICE is a path to an .onnx file rather than a voice name to download. */
  readonly voiceIsPath: boolean;
}

type Env = Readonly<Record<string, string | undefined>>;

/** Reads PIPER_PYTHON, PIPER_VOICE and PIPER_DATA_DIR, with their defaults. */
export function resolveSettings(env: Env, root: string, venvPythonExists: boolean): PiperSettings {
  const python = env.PIPER_PYTHON || (venvPythonExists ? join(root, ".venv", "bin", "python") : "python3");
  const dataDir = resolve(root, env.PIPER_DATA_DIR || DEFAULT_DATA_DIR);
  const voice = env.PIPER_VOICE || DEFAULT_VOICE;
  if (voice.endsWith(".onnx")) {
    const modelPath = isAbsolute(voice) ? voice : resolve(root, voice);
    return { python, voice: basename(voice, ".onnx"), dataDir, modelPath, voiceIsPath: true };
  }
  return { python, voice, dataDir, modelPath: join(dataDir, `${voice}.onnx`), voiceIsPath: false };
}

/**
 * ASCII file name of the clip of a word: the first 12 hex digits of the SHA-1 of the word.
 * It depends on the word alone, so a file can never end up holding another word.
 */
export function clipFileName(word: string): string {
  return `${createHash("sha1").update(word.normalize("NFC"), "utf8").digest("hex").slice(0, 12)}.wav`;
}

/** Builds the manifest of a word list, optionally limited to the words that do have a clip. */
export function buildClipManifest(words: readonly string[], voice: string, only?: ReadonlySet<string>): ClipManifest {
  const clips = new Map<string, string>();
  const owners = new Map<string, string>();
  for (const word of words) {
    if (only !== undefined && !only.has(word)) {
      continue;
    }
    const file = clipFileName(word);
    const owner = owners.get(file);
    if (owner !== undefined && owner !== word) {
      throw new Error(`Les mots « ${owner} » et « ${word} » ont le même nom de fichier ${file}`);
    }
    owners.set(file, word);
    clips.set(word, file);
  }
  return { version: CLIP_MANIFEST_VERSION, voice, clips: Object.fromEntries(clips) };
}

const WAV_HEADER_BYTES = 44;

/** A WAV file no bigger than its header holds no audio: the synthesis failed. */
export function isValidClipSize(bytes: number): boolean {
  return bytes > WAV_HEADER_BYTES;
}

export interface ClipJob {
  readonly word: string;
  /** File name inside the clip folder. */
  readonly file: string;
}

export interface ClipPlan {
  readonly jobs: ClipJob[];
  /** Words whose existing clip is kept. */
  readonly reused: string[];
}

export interface PlanRequest {
  readonly words: readonly string[];
  readonly voice: string;
  /** Names of the valid .wav files already in the clip folder. */
  readonly validFiles: ReadonlySet<string>;
  /** Manifest of the previous run, when there is a valid one. */
  readonly previous?: ClipManifest;
  readonly force: boolean;
}

/**
 * Decides which clips to generate. An existing file is kept only when the previous manifest
 * vouches for it: same voice, same word, same file. Files alone are never trusted.
 */
export function planClips({ words, voice, validFiles, previous, force }: PlanRequest): ClipPlan {
  const jobs: ClipJob[] = [];
  const reused: string[] = [];
  const trusted = !force && previous !== undefined && previous.voice === voice ? previous.clips : {};
  for (const word of words) {
    const file = clipFileName(word);
    if (Object.hasOwn(trusted, word) && trusted[word] === file && validFiles.has(file)) {
      reused.push(word);
    } else {
      jobs.push({ word, file });
    }
  }
  return { jobs, reused };
}

/** The words of the jobs that did not succeed, in list order. */
export function failedWords(jobs: readonly ClipJob[], succeeded: ReadonlySet<string>): string[] {
  return jobs.filter((job) => !succeeded.has(job.word)).map((job) => job.word);
}

/** Files of the clip folder to delete: clips the manifest does not list, and leftover partial files. */
export function staleFiles(fileNames: readonly string[], manifest: ClipManifest): string[] {
  const listed = new Set(Object.values(manifest.clips));
  return fileNames.filter((name) => name.endsWith(".part") || (name.endsWith(".wav") && !listed.has(name)));
}
