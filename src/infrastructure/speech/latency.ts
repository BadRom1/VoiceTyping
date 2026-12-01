import type { SpeechPort } from "../../application";

export interface LatencyMeasure {
  /** From the `speak()` call to the estimated moment the word becomes audible. */
  readonly totalMs: number;
  /** Part of `totalMs` spent waiting behind the previous clip or utterance. */
  readonly queueMs: number;
  readonly word: string;
}

export type LatencyListener = (measure: LatencyMeasure) => void;

/** Reports, for each spoken word, the delay between the announce request and the start of the sound. */
export interface LatencyReporter {
  onLatency(listener: LatencyListener): void;
}

/** What the composition root needs from a speech adapter, beyond the application port. */
export interface SpeechAdapter extends SpeechPort, LatencyReporter {
  /** Short label shown in the debug panel. */
  readonly name: string;
  /** To be called from a user gesture, so that the browser lets the audio play. */
  unlock(): void;
  /** Silences the word being spoken and drops the ones waiting. `speak` itself never does. */
  cancel(): void;
}

/** Calls every listener; one that throws is reported and does not affect the others or the caller. */
export function notifyLatency(
  listeners: readonly LatencyListener[],
  measure: LatencyMeasure,
  onError: (error: unknown) => void = (error) => console.error(error),
): void {
  for (const listener of listeners) {
    try {
      listener(measure);
    } catch (error) {
      onError(error);
    }
  }
}

export interface LatencySnapshot {
  readonly count: number;
  /** Total latency of the last measure; undefined until the first one. */
  readonly last: number | undefined;
  readonly average: number | undefined;
  readonly max: number | undefined;
  /** Average time spent waiting in the queue. */
  readonly averageQueue: number | undefined;
}

/** Running aggregate of the latency measures, in milliseconds. */
export class LatencyStats {
  private count = 0;
  private sum = 0;
  private queueSum = 0;
  private last: number | undefined = undefined;
  private max: number | undefined = undefined;

  /** Ignores measures whose total is not a finite, non-negative number. */
  record({ totalMs, queueMs }: Pick<LatencyMeasure, "totalMs" | "queueMs">): void {
    if (!Number.isFinite(totalMs) || totalMs < 0) {
      return;
    }
    this.count += 1;
    this.sum += totalMs;
    this.queueSum += Number.isFinite(queueMs) && queueMs > 0 ? queueMs : 0;
    this.last = totalMs;
    this.max = this.max === undefined ? totalMs : Math.max(this.max, totalMs);
  }

  snapshot(): LatencySnapshot {
    const some = this.count > 0;
    return {
      count: this.count,
      last: this.last,
      average: some ? this.sum / this.count : undefined,
      max: this.max,
      averageQueue: some ? this.queueSum / this.count : undefined,
    };
  }
}
