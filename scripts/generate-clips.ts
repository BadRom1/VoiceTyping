// Generates one Opus clip per word of the list (synthesized by Piper as WAV, encoded by ffmpeg),
// plus the manifest the app reads.
// Usage: pnpm generate-clips [--force] [--concurrency N]
import { spawn, type ChildProcess, type ChildProcessByStdio } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { CLIP_MANIFEST_FILE, parseClipManifest, type ClipManifest } from "../src/infrastructure/speech/clip-manifest.ts";
import {
  UsageError,
  buildClipManifest,
  defaultConcurrency,
  failedWords,
  ffmpegArgs,
  isClipFileName,
  isValidClipSize,
  isValidWavSize,
  parseArgs,
  planClips,
  resolveSettings,
  staleFiles,
  wavFileName,
  type ClipJob,
} from "./clip-plan.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BATCH_SCRIPT = join(ROOT, "scripts", "piper_batch.py");
const README_HINT = "Voir la section « Installer Piper » du README.md.";
const EMPTY_CLIP = "clip vide (aucun son)";
const MANIFEST_EVERY = 50;
const SIGNALS = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 } as const;

const HELP = `Usage : pnpm generate-clips [options]

  --force            régénère aussi les clips déjà présents
  --concurrency N    nombre de processus Piper (défaut : nombre de CPU / 2)
  --help             affiche cette aide

Variables d'environnement : PIPER_PYTHON, PIPER_VOICE, PIPER_DATA_DIR, FFMPEG (voir le README).`;

/** A failure explained to the user in plain words: exit code 1, no stack trace. */
class FatalError extends Error {}

export interface GenerateOptions {
  readonly argv: readonly string[];
  readonly env: Readonly<Record<string, string | undefined>>;
  /** Clip folder; `public/clips` by default. */
  readonly outDir?: string;
  /** Word list; `src/infrastructure/words/mots.json` by default. */
  readonly wordsFile?: string;
  readonly log?: (line: string) => void;
  readonly logError?: (line: string) => void;
  /** Where the termination signals are listened to; the process by default. */
  readonly signals?: Pick<NodeJS.Process, "once" | "removeListener">;
  readonly exit?: (code: number) => void;
}

function readWords(file: string): string[] {
  let words: unknown;
  try {
    words = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new UsageError(`Liste de mots illisible (${file}) : ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!Array.isArray(words) || !words.every((word) => typeof word === "string" && word !== "")) {
    throw new UsageError(`${file} doit contenir un tableau JSON de mots.`);
  }
  return words as string[];
}

function hasValidSize(file: string, isValid: (bytes: number) => boolean): boolean {
  try {
    return isValid(statSync(file).size);
  } catch {
    return false;
  }
}

const isValidClip = (file: string): boolean => hasValidSize(file, isValidClipSize);
const isValidWav = (file: string): boolean => hasValidSize(file, isValidWavSize);

/** Fails, in one line, unless `ffmpeg` can be run and has the libopus encoder. */
function checkFfmpeg(ffmpeg: string, env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolveCheck, rejectCheck) => {
    const child = spawn(ffmpeg, ["-hide_banner", "-encoders"], { env, stdio: ["ignore", "pipe", "ignore"] });
    let encoders = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => (encoders += chunk));
    child.on("error", (error: NodeJS.ErrnoException) => {
      rejectCheck(
        new FatalError(
          error.code === "ENOENT"
            ? `ffmpeg introuvable : « ${ffmpeg} » (variable FFMPEG) ; installe-le avec sudo apt install ffmpeg. ${README_HINT}`
            : `Impossible de lancer « ${ffmpeg} » : ${error.message}`,
        ),
      );
    });
    child.on("close", () => {
      if (/\blibopus\b/.test(encoders)) {
        resolveCheck();
      } else {
        rejectCheck(new FatalError(`« ${ffmpeg} » ne sait pas encoder en Opus : il faut un ffmpeg compilé avec libopus. ${README_HINT}`));
      }
    });
  });
}

/** Encodes the WAV files into Opus clips, one ffmpeg process per clip. */
class OpusEncoder {
  private readonly ffmpeg: string;
  private readonly env: NodeJS.ProcessEnv;
  private readonly running = new Set<ChildProcess>();

  constructor(ffmpeg: string, env: NodeJS.ProcessEnv) {
    this.ffmpeg = ffmpeg;
    this.env = env;
  }

  /**
   * Written next to its destination then renamed: no truncated clip is left behind.
   * Resolves to the reason of the failure, or to undefined once the clip is in place.
   */
  encode(wav: string, out: string): Promise<string | undefined> {
    const partial = `${out}.part`;
    return new Promise((resolveJob) => {
      const child = spawn(this.ffmpeg, ffmpegArgs(wav, partial), { env: this.env, stdio: ["ignore", "ignore", "pipe"] });
      this.running.add(child);
      let stderr = "";
      child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
      const fail = (reason: string) => {
        rmSync(partial, { force: true });
        resolveJob(reason);
      };
      child.on("error", (error) => {
        this.running.delete(child);
        fail(`ffmpeg : ${error.message}`);
      });
      child.on("close", (code) => {
        this.running.delete(child);
        if (code !== 0) {
          const lastLine = stderr.trim().split("\n").at(-1) ?? "";
          fail(`ffmpeg (code ${code})${lastLine === "" ? "" : ` : ${lastLine}`}`);
        } else if (!isValidClip(partial)) {
          fail(EMPTY_CLIP);
        } else {
          renameSync(partial, out);
          resolveJob(undefined);
        }
      });
    });
  }

  stop(): void {
    this.running.forEach((child) => child.kill());
  }
}

function readManifest(file: string): ClipManifest | undefined {
  try {
    return parseClipManifest(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    return undefined;
  }
}

/** Written next to its destination then renamed: the app never reads a half-written manifest. */
function writeManifest(file: string, manifest: ClipManifest): void {
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(manifest, null, 2)}\n`);
  renameSync(temporary, file);
}

/** One Python process: loads the model once, then synthesizes the jobs it is given, one at a time. */
class PiperWorker {
  private readonly child: ChildProcessByStdio<Writable, Readable, null>;
  private readonly ready: Promise<void>;
  private pending: ((ok: boolean, error?: string) => void) | undefined = undefined;
  private exited: string | undefined = undefined;

  constructor(python: string, modelPath: string, env: NodeJS.ProcessEnv) {
    this.child = spawn(python, [BATCH_SCRIPT, "--model", modelPath], { env, stdio: ["pipe", "pipe", "inherit"] });
    this.child.stdin.on("error", () => {});
    this.ready = new Promise((resolveReady, rejectReady) => {
      this.child.on("error", (error: NodeJS.ErrnoException) => {
        this.exited = error.message;
        rejectReady(
          new FatalError(
            error.code === "ENOENT"
              ? `Interpréteur Python introuvable : « ${python} » (variable PIPER_PYTHON). ${README_HINT}`
              : `Impossible de lancer « ${python} » : ${error.message}`,
          ),
        );
        this.settle(false, error.message);
      });
      this.child.on("close", (code) => {
        this.exited = `le processus Piper s'est arrêté (code ${code})`;
        const reason =
          code === 3
            ? `Le module Python « piper » est introuvable avec « ${python} » : installe-le avec pip install piper-tts. ${README_HINT}`
            : code === 4
              ? `Piper n'a pas pu charger la voix ${modelPath}. ${README_HINT}`
              : `Le processus Piper s'est arrêté avant d'être prêt (code ${code}). ${README_HINT}`;
        rejectReady(new FatalError(reason));
        this.settle(false, this.exited);
      });
      createInterface({ input: this.child.stdout }).on("line", (line) => {
        let message: { ready?: boolean; ok?: boolean; error?: string };
        try {
          message = JSON.parse(line);
        } catch {
          return;
        }
        if (message.ready === true) {
          resolveReady();
        } else if (typeof message.ok === "boolean") {
          this.settle(message.ok, message.error);
        }
      });
    });
    // Reported by whoever awaits `whenReady`; avoids an unhandled rejection on a late exit.
    this.ready.catch(() => {});
  }

  whenReady(): Promise<void> {
    return this.ready;
  }

  synthesize(text: string, out: string): Promise<{ ok: boolean; error?: string }> {
    if (this.exited !== undefined) {
      return Promise.resolve({ ok: false, error: this.exited });
    }
    return new Promise((resolveJob) => {
      this.pending = (ok, error) => resolveJob({ ok, error });
      this.child.stdin.write(`${JSON.stringify({ text, out })}\n`);
    });
  }

  stop(): void {
    this.child.stdin.end();
    if (this.exited === undefined) {
      this.exited = "arrêté";
      this.child.kill();
    }
    this.settle(false, "interrompu");
  }

  private settle(ok: boolean, error?: string): void {
    const pending = this.pending;
    this.pending = undefined;
    pending?.(ok, error);
  }
}

async function run(options: GenerateOptions): Promise<number> {
  const log = options.log ?? ((line) => console.log(line));
  const logError = options.logError ?? ((line) => console.error(line));
  const args = parseArgs(options.argv);
  if (args.help) {
    log(HELP);
    return 0;
  }
  const settings = resolveSettings(options.env, ROOT, existsSync(join(ROOT, ".venv", "bin", "python")));
  const wordsFile = resolve(options.wordsFile ?? join(ROOT, "src", "infrastructure", "words", "mots.json"));
  const outDir = resolve(options.outDir ?? join(ROOT, "public", "clips"));
  const manifestFile = join(outDir, CLIP_MANIFEST_FILE);
  const words = readWords(wordsFile);

  if (!existsSync(settings.modelPath)) {
    throw new FatalError(
      settings.voiceIsPath
        ? `Fichier de voix introuvable : ${settings.modelPath} (variable PIPER_VOICE). ${README_HINT}`
        : `Voix Piper introuvable : ${settings.modelPath}\n` +
            `Télécharge-la avec : ${settings.python} -m piper.download_voices ${settings.voice} --data-dir ${settings.dataDir}\n` +
            README_HINT,
    );
  }

  // The folder is only created once ffmpeg is known to work, or when there is nothing to generate.
  const present = existsSync(outDir) ? readdirSync(outDir) : [];
  const validFiles = new Set(present.filter((name) => isClipFileName(name) && isValidClip(join(outDir, name))));
  const { jobs, reused } = planClips({
    words,
    voice: settings.voice,
    validFiles,
    previous: readManifest(manifestFile),
    force: args.force,
  });
  const succeeded = new Set(reused);
  const errors = new Map<string, string>();
  const saveManifest = (): ClipManifest => {
    const manifest = buildClipManifest(words, settings.voice, succeeded);
    writeManifest(manifestFile, manifest);
    return manifest;
  };
  /**
   * Ends a run, done or cut short: manifest of the clips made so far, then removal of the clips it
   * does not list, of the partial files and of the WAV files. Synchronous: it runs on a signal too.
   */
  const finish = (): void => {
    const manifest = saveManifest();
    for (const name of staleFiles(readdirSync(outDir), manifest)) {
      rmSync(join(outDir, name), { force: true });
    }
  };

  log(`${words.length} mots, ${reused.length} clips déjà présents, ${jobs.length} à générer (voix ${settings.voice}).`);
  if (jobs.length === 0) {
    mkdirSync(outDir, { recursive: true });
    finish();
    log(`Rien à faire. Manifest : ${manifestFile}`);
    return 0;
  }
  // Checked before anything is written or synthesized: without ffmpeg the folder is left as it is.
  await checkFfmpeg(settings.ffmpeg, options.env);
  mkdirSync(outDir, { recursive: true });
  // Written before any file is overwritten: the manifest never lists a clip being regenerated.
  saveManifest();

  const workerCount = Math.min(args.concurrency ?? defaultConcurrency(availableParallelism()), jobs.length);
  const workers = Array.from({ length: workerCount }, () => new PiperWorker(settings.python, settings.modelPath, options.env));
  const encoder = new OpusEncoder(settings.ffmpeg, options.env);
  const signals = options.signals ?? process;
  const exit = options.exit ?? ((code) => process.exit(code));
  let interrupted = false;
  const stop = (): void => {
    workers.forEach((worker) => worker.stop());
    encoder.stop();
  };
  // Keeps the clips generated so far usable, and the next run able to resume. Nothing can be left
  // to a callback: the process exits before any of them runs.
  const handlers = (Object.keys(SIGNALS) as (keyof typeof SIGNALS)[]).map((signal) => {
    const handler = () => {
      interrupted = true;
      stop();
      finish();
      logError(`\nInterrompu (${signal}) : ${succeeded.size} clips conservés, relance la commande pour reprendre.`);
      exit(SIGNALS[signal]);
    };
    signals.once(signal, handler);
    return [signal, handler] as const;
  });

  try {
    await Promise.all(workers.map((worker) => worker.whenReady()));
    const queue: ClipJob[] = [...jobs];
    let done = 0;
    const report = () => {
      if (process.stdout.isTTY && options.log === undefined) {
        process.stdout.write(`\r${done}/${jobs.length}`);
      } else if (done % MANIFEST_EVERY === 0 || done === jobs.length) {
        log(`${done}/${jobs.length}`);
      }
    };
    await Promise.all(
      workers.map(async (worker) => {
        for (let job = queue.shift(); job !== undefined && !interrupted; job = queue.shift()) {
          const wav = join(outDir, wavFileName(job.file));
          const result = await worker.synthesize(job.word, wav);
          const error = !result.ok
            ? (result.error ?? "synthèse impossible")
            : isValidWav(wav)
              ? await encoder.encode(wav, join(outDir, job.file))
              : EMPTY_CLIP;
          rmSync(wav, { force: true });
          if (error === undefined) {
            succeeded.add(job.word);
          } else {
            errors.set(job.word, error);
          }
          done += 1;
          if (done % MANIFEST_EVERY === 0 && !interrupted) {
            saveManifest();
          }
          report();
        }
      }),
    );
    if (process.stdout.isTTY && options.log === undefined) {
      process.stdout.write("\n");
    }
  } catch (error) {
    stop();
    if (!interrupted) {
      try {
        finish();
      } catch {
        // The error that stopped the run is the one to report.
      }
    }
    throw error;
  } finally {
    stop();
    handlers.forEach(([signal, handler]) => signals.removeListener(signal, handler));
  }
  if (interrupted) {
    return 1;
  }

  finish();
  const failed = failedWords(jobs, succeeded);
  log(`${jobs.length - failed.length} clips Opus générés dans ${outDir} (${workerCount} processus Piper).`);
  if (failed.length > 0) {
    logError(`${failed.length} mots en échec :`);
    failed.forEach((word) => logError(`  ${word} — ${errors.get(word) ?? "erreur inconnue"}`));
    return 1;
  }
  return 0;
}

/** Runs the generation and returns the exit code: 0 done, 1 failure, 2 wrong usage. */
export async function generateClips(options: GenerateOptions): Promise<number> {
  const logError = options.logError ?? ((line) => console.error(line));
  try {
    return await run(options);
  } catch (error) {
    if (error instanceof UsageError) {
      logError(`Erreur : ${error.message}`);
      return 2;
    }
    if (error instanceof FatalError) {
      logError(`Erreur : ${error.message}`);
      return 1;
    }
    throw error;
  }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await generateClips({ argv: process.argv.slice(2), env: process.env });
}
