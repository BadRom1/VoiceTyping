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
  /** ffmpeg executable, built with libopus. */
  readonly ffmpeg: string;
  /** Voice name, written in the manifest. */
  readonly voice: string;
  readonly dataDir: string;
  /** The .onnx model of the voice. */
  readonly modelPath: string;
  /** True when PIPER_VOICE is a path to an .onnx file rather than a voice name to download. */
  readonly voiceIsPath: boolean;
}

type Env = Readonly<Record<string, string | undefined>>;

/** Reads PIPER_PYTHON, PIPER_VOICE, PIPER_DATA_DIR and FFMPEG, with their defaults. */
export function resolveSettings(env: Env, root: string, venvPythonExists: boolean): PiperSettings {
  const python = env.PIPER_PYTHON || (venvPythonExists ? join(root, ".venv", "bin", "python") : "python3");
  const dataDir = resolve(root, env.PIPER_DATA_DIR || DEFAULT_DATA_DIR);
  const voice = env.PIPER_VOICE || DEFAULT_VOICE;
  const ffmpeg = env.FFMPEG || "ffmpeg";
  if (voice.endsWith(".onnx")) {
    const modelPath = isAbsolute(voice) ? voice : resolve(root, voice);
    return { python, ffmpeg, voice: basename(voice, ".onnx"), dataDir, modelPath, voiceIsPath: true };
  }
  return { python, ffmpeg, voice, dataDir, modelPath: join(dataDir, `${voice}.onnx`), voiceIsPath: false };
}

const CLIP_EXTENSION = ".opus";
const WAV_EXTENSION = ".wav";

/**
 * ASCII file name of the clip of a word: the first 12 hex digits of the SHA-1 of the word.
 * It depends on the word alone, so a file can never end up holding another word.
 */
export function clipFileName(word: string): string {
  return `${createHash("sha1").update(word.normalize("NFC"), "utf8").digest("hex").slice(0, 12)}${CLIP_EXTENSION}`;
}

/** Name of the WAV Piper writes for a clip, deleted once it is encoded. */
export function wavFileName(clipFile: string): string {
  return `${basename(clipFile, CLIP_EXTENSION)}${WAV_EXTENSION}`;
}

/**
 * ffmpeg arguments encoding a WAV into mono Opus at 32 kb/s. The container is forced to Ogg:
 * ffmpeg would otherwise guess it from the extension of the output, a partial file.
 */
export function ffmpegArgs(input: string, output: string): string[] {
  return ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", input, "-c:a", "libopus", "-b:a", "32k", "-ac", "1", "-f", "ogg", output];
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
export function isValidWavSize(bytes: number): boolean {
  return bytes > WAV_HEADER_BYTES;
}

/**
 * ffmpeg turns an input without audio into the two Ogg header pages alone, about 140 bytes, and
 * still exits with 0. At 32 kb/s, 512 bytes hold those headers and less than 0.1 s of sound:
 * no word is that short (the shortest clip of the list is about 1500 bytes).
 */
const MIN_CLIP_BYTES = 512;

/** An Opus file this small holds no audio: the encoding failed, or the file is truncated. */
export function isValidClipSize(bytes: number): boolean {
  return bytes > MIN_CLIP_BYTES;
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
  /** Names of the valid clip files already in the clip folder. */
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

/**
 * Files of the clip folder to delete: clips the manifest does not list, leftover partial files,
 * and every WAV (clips of the former format, or intermediate files left by an interruption).
 */
export function staleFiles(fileNames: readonly string[], manifest: ClipManifest): string[] {
  const listed = new Set(Object.values(manifest.clips));
  return fileNames.filter(
    (name) => name.endsWith(".part") || name.endsWith(WAV_EXTENSION) || (name.endsWith(CLIP_EXTENSION) && !listed.has(name)),
  );
}

/** Whether a file of the clip folder is named like a clip. */
export function isClipFileName(name: string): boolean {
  return name.endsWith(CLIP_EXTENSION);
}
