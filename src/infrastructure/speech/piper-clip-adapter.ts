import type { ClockPort } from "../../application";
import type { ClipManifest } from "./clip-manifest";
import { notifyLatency, type LatencyListener, type SpeechAdapter } from "./latency";
import { catchUpRate, trimBounds, type TrimBounds } from "./playback";

/** The part of `AudioBuffer` the adapter uses. */
export interface AudioBufferLike {
  /** In seconds. */
  readonly duration: number;
  readonly sampleRate: number;
  getChannelData(channel: number): ArrayLike<number>;
}

/** The part of `AudioBufferSourceNode` the adapter uses. */
export interface BufferSourceLike {
  buffer: AudioBufferLike | null;
  readonly playbackRate: { value: number };
  connect(destination: unknown): unknown;
  start(when?: number, offset?: number, duration?: number): void;
  stop(): void;
  addEventListener(type: "ended", listener: () => void): void;
}

/** The part of `AudioContext` the adapter uses. Times are in seconds. */
export interface AudioContextLike {
  readonly currentTime: number;
  readonly state: string;
  readonly destination: unknown;
  readonly baseLatency?: number;
  readonly outputLatency?: number;
  resume(): Promise<void>;
  decodeAudioData(data: ArrayBuffer): Promise<AudioBufferLike>;
  createBufferSource(): BufferSourceLike;
}

export interface ClipResponse {
  readonly ok: boolean;
  readonly status: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export type FetchLike = (url: string) => Promise<ClipResponse>;

export interface PiperClipAdapterDeps {
  readonly context: AudioContextLike;
  readonly fetch: FetchLike;
  readonly manifest: ClipManifest;
  /** URL of the clip folder, with its trailing slash. */
  readonly baseUrl: string;
  /** Wall clock, in milliseconds: the audio context's own clock is frozen while it is suspended. */
  readonly clock: ClockPort;
  /** Speaks the words that have no usable clip. */
  readonly fallback: SpeechAdapter;
  readonly warn?: (message: string) => void;
  /** Receives unexpected errors, such as a latency listener that throws; `console.error` by default. */
  readonly onError?: (error: unknown) => void;
}

/** A decoded clip and the part of it worth playing. */
interface Clip extends TrimBounds {
  readonly buffer: AudioBufferLike;
}

interface ClipEntry {
  /** Never rejects: resolves to undefined when the clip could not be loaded. */
  readonly loading: Promise<Clip | undefined>;
  /** Set once loaded. */
  clip?: Clip;
}

/**
 * Plays pre-generated Piper clips through Web Audio. Clips are preloaded ahead of time, so that
 * speaking a word only schedules an already decoded buffer. Clips queue up one after the other;
 * a late clip is played faster to catch up, and the silence around each clip is skipped.
 *
 * Decoded clips are kept for the life of the page: a thousand short clips fit in memory.
 */
export class PiperClipAdapter implements SpeechAdapter {
  readonly name: string;
  private readonly deps: PiperClipAdapterDeps;
  private readonly warn: (message: string) => void;
  private readonly onError: (error: unknown) => void;
  private readonly listeners: LatencyListener[] = [];
  private readonly clips = new Map<string, ClipEntry>();
  private readonly warned = new Set<string>();
  private readonly playing = new Set<BufferSourceLike>();
  /** Words waiting for a clip to load or for the context to resume, in speaking order. */
  private queue: Promise<void> = Promise.resolve();
  private queued = 0;
  /** Incremented by `cancel()`, so that the words queued before it are dropped. */
  private generation = 0;
  /** Context time at which the last scheduled clip ends. */
  private busyUntil = 0;

  constructor(deps: PiperClipAdapterDeps) {
    this.deps = deps;
    this.warn = deps.warn ?? ((message) => console.warn(message));
    this.onError = deps.onError ?? ((error) => console.error(error));
    this.name = `piper (${deps.manifest.voice})`;
  }

  /** Fetches and decodes the clip of a word, once. Resolves to whether the clip is usable. */
  preload(word: string): Promise<boolean> {
    const entry = this.entry(word);
    return entry === undefined ? Promise.resolve(false) : entry.loading.then((clip) => clip !== undefined);
  }

  speak(word: string): void {
    const { context, clock, fallback } = this.deps;
    const requestedAt = clock.now();
    const entry = this.entry(word);
    if (this.queued === 0) {
      if (entry === undefined) {
        fallback.speak(word);
        return;
      }
      if (entry.clip !== undefined && context.state === "running") {
        this.play(word, entry.clip, requestedAt);
        return;
      }
    }
    // This clip, an earlier one or the audio context is not ready: wait in line to keep the order.
    const generation = this.generation;
    const dropped = () => generation !== this.generation;
    this.queued += 1;
    this.queue = this.queue.then(async () => {
      try {
        const clip = await entry?.loading;
        if (dropped()) {
          return;
        }
        if (clip === undefined) {
          fallback.speak(word);
          return;
        }
        if (context.state !== "running") {
          await context.resume();
        }
        if (!dropped()) {
          this.play(word, clip, requestedAt);
        }
      } catch (error) {
        this.onError(error);
      } finally {
        if (!dropped()) {
          this.queued -= 1;
        }
      }
    });
  }

  onLatency(listener: LatencyListener): void {
    this.listeners.push(listener);
    this.deps.fallback.onLatency(listener);
  }

  unlock(): void {
    const { context, fallback } = this.deps;
    if (context.state !== "running") {
      context.resume().catch(() => {});
    }
    fallback.unlock();
  }

  cancel(): void {
    this.generation += 1;
    this.queued = 0;
    this.queue = Promise.resolve();
    this.busyUntil = 0;
    for (const source of this.playing) {
      try {
        source.stop();
      } catch {
        // Already stopped.
      }
    }
    this.playing.clear();
    this.deps.fallback.cancel();
  }

  /** The clip of a word, loading it if needed; undefined when the manifest has no clip for it. */
  private entry(word: string): ClipEntry | undefined {
    const known = this.clips.get(word);
    if (known !== undefined) {
      return known;
    }
    const { manifest, baseUrl } = this.deps;
    if (!Object.hasOwn(manifest.clips, word)) {
      this.warnOnce(word, "absent du manifest");
      return undefined;
    }
    const entry: ClipEntry = {
      loading: this.load(baseUrl + manifest.clips[word]).then(
        (clip) => {
          entry.clip = clip;
          return clip;
        },
        (error: unknown) => {
          // Not kept: the next preload or speak of this word tries again.
          this.clips.delete(word);
          this.warnOnce(word, error instanceof Error ? error.message : String(error));
          return undefined;
        },
      ),
    };
    this.clips.set(word, entry);
    return entry;
  }

  private async load(url: string): Promise<Clip> {
    const response = await this.deps.fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const buffer = await this.deps.context.decodeAudioData(await response.arrayBuffer());
    return { buffer, ...trimBounds(buffer.getChannelData(0), buffer.sampleRate) };
  }

  private warnOnce(word: string, reason: string): void {
    if (!this.warned.has(word)) {
      this.warned.add(word);
      this.warn(`Clip audio indisponible pour « ${word} » (${reason}) : synthèse du navigateur en repli`);
    }
  }

  private play(word: string, clip: Clip, requestedAt: number): void {
    const { context, clock, fallback } = this.deps;
    const now = context.currentTime;
    const startAt = Math.max(now, this.busyUntil);
    const queueMs = (startAt - now) * 1000;
    const rate = catchUpRate(queueMs);
    try {
      const source = context.createBufferSource();
      source.buffer = clip.buffer;
      source.playbackRate.value = rate;
      source.connect(context.destination);
      source.addEventListener("ended", () => this.playing.delete(source));
      source.start(startAt, clip.offset, clip.duration);
      this.playing.add(source);
    } catch (error) {
      this.onError(error);
      fallback.speak(word);
      return;
    }
    this.busyUntil = startAt + clip.duration / rate;
    const outputLatency = (context.outputLatency ?? 0) > 0 ? (context.outputLatency as number) : (context.baseLatency ?? 0);
    const totalMs = clock.now() - requestedAt + queueMs + outputLatency * 1000;
    notifyLatency(this.listeners, { totalMs, queueMs, word }, this.onError);
  }
}
