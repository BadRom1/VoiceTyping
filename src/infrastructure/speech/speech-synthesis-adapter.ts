import type { ClockPort } from "../../application";
import { notifyLatency, type LatencyListener, type SpeechAdapter } from "./latency";
import { catchUpRateForPending } from "./playback";

export interface VoiceLike {
  readonly lang: string;
}

export type UtteranceEvent = "start" | "end" | "error";

/** The part of `SpeechSynthesisUtterance` the adapter uses. */
export interface UtteranceLike {
  lang: string;
  rate: number;
  voice: VoiceLike | null;
  addEventListener(type: UtteranceEvent, listener: () => void): void;
}

/** The part of `window.speechSynthesis` the adapter uses. */
export interface SpeechSynthesisLike {
  speak(utterance: UtteranceLike): void;
  cancel(): void;
  getVoices(): VoiceLike[];
  addEventListener?(type: "voiceschanged", listener: () => void): void;
}

export interface SpeechSynthesisAdapterDeps {
  readonly synthesis: SpeechSynthesisLike;
  readonly createUtterance: (text: string) => UtteranceLike;
  readonly clock: ClockPort;
  /** Receives what a latency listener throws; `console.error` by default. */
  readonly onError?: (error: unknown) => void;
}

const LANGUAGE = "fr-FR";

/** Speaks through the browser's speech synthesis, which queues the utterances natively. */
export class SpeechSynthesisAdapter implements SpeechAdapter {
  readonly name = "synth";
  private readonly deps: SpeechSynthesisAdapterDeps;
  private readonly listeners: LatencyListener[] = [];
  /** Utterances handed to the browser that have not ended yet. */
  private pending = 0;
  /** Incremented by `cancel()`, so that the events of cancelled utterances are ignored. */
  private generation = 0;
  private lastEndAt = 0;
  private voice: VoiceLike | undefined = undefined;
  private voiceResolved = false;

  constructor(deps: SpeechSynthesisAdapterDeps) {
    this.deps = deps;
    deps.synthesis.addEventListener?.("voiceschanged", () => {
      this.voiceResolved = false;
    });
  }

  speak(word: string): void {
    const { synthesis, createUtterance, clock, onError } = this.deps;
    const utterance = createUtterance(word);
    utterance.lang = LANGUAGE;
    utterance.rate = catchUpRateForPending(this.pending);
    const voice = this.frenchVoice();
    if (voice !== undefined) {
      utterance.voice = voice;
    }

    const generation = this.generation;
    const requestedAt = clock.now();
    const queued = this.pending > 0;
    let over = false;
    const finish = () => {
      if (!over && generation === this.generation) {
        over = true;
        this.pending -= 1;
        this.lastEndAt = clock.now();
      }
    };
    utterance.addEventListener("start", () => {
      if (generation !== this.generation) {
        return;
      }
      const queueMs = queued ? Math.max(0, this.lastEndAt - requestedAt) : 0;
      notifyLatency(this.listeners, { totalMs: clock.now() - requestedAt, queueMs, word }, onError);
    });
    utterance.addEventListener("end", finish);
    utterance.addEventListener("error", finish);

    this.pending += 1;
    synthesis.speak(utterance);
  }

  onLatency(listener: LatencyListener): void {
    this.listeners.push(listener);
  }

  /** Nothing to unlock: speech synthesis only needs `speak` to follow a user gesture. */
  unlock(): void {}

  cancel(): void {
    this.generation += 1;
    this.pending = 0;
    this.deps.synthesis.cancel();
  }

  /** Resolved once; again when the browser reports new voices, or while it has none loaded yet. */
  private frenchVoice(): VoiceLike | undefined {
    if (!this.voiceResolved) {
      const voices = this.deps.synthesis.getVoices();
      this.voice = pickFrenchVoice(voices);
      this.voiceResolved = voices.length > 0;
    }
    return this.voice;
  }
}

function pickFrenchVoice(voices: readonly VoiceLike[]): VoiceLike | undefined {
  const tagOf = (voice: VoiceLike) => voice.lang.replace("_", "-").toLowerCase();
  return (
    voices.find((voice) => tagOf(voice) === "fr-fr") ??
    voices.find((voice) => tagOf(voice) === "fr" || tagOf(voice).startsWith("fr-"))
  );
}
