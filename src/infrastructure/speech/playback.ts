/** Fastest playback used to catch up with a queue of words waiting to be spoken. */
export const MAX_CATCH_UP_RATE = 1.6;
const FULL_RATE_BACKLOG_MS = 600;

/**
 * Playback rate for a word that starts `backlogMs` late because the previous one is still playing:
 * 1 on time, then growing linearly up to `MAX_CATCH_UP_RATE` at 600 ms of backlog.
 */
export function catchUpRate(backlogMs: number): number {
  if (!(backlogMs > 0)) {
    return 1;
  }
  const progress = Math.min(backlogMs / FULL_RATE_BACKLOG_MS, 1);
  return 1 + (MAX_CATCH_UP_RATE - 1) * progress;
}

/** Same idea when only the number of utterances still waiting is known. */
export function catchUpRateForPending(pending: number): number {
  if (pending <= 0) {
    return 1;
  }
  return pending === 1 ? 1.3 : MAX_CATCH_UP_RATE;
}

export const SILENCE_THRESHOLD = 0.01;
const TRIM_MARGIN_SECONDS = 0.01;

export interface TrimBounds {
  /** Where to start playing, in seconds. */
  readonly offset: number;
  /** How long to play, in seconds. */
  readonly duration: number;
}

/**
 * Finds the useful part of a clip: from the first to the last sample louder than `threshold`,
 * with a 10 ms margin on each side. An entirely silent clip is kept whole.
 */
export function trimBounds(samples: ArrayLike<number>, sampleRate: number, threshold: number = SILENCE_THRESHOLD): TrimBounds {
  const isLoud = (index: number) => Math.abs(samples[index] as number) > threshold;
  let first = 0;
  while (first < samples.length && !isLoud(first)) {
    first += 1;
  }
  if (first === samples.length) {
    return { offset: 0, duration: samples.length / sampleRate };
  }
  let last = samples.length - 1;
  while (!isLoud(last)) {
    last -= 1;
  }
  const margin = Math.round(TRIM_MARGIN_SECONDS * sampleRate);
  const start = Math.max(0, first - margin);
  const end = Math.min(samples.length, last + 1 + margin);
  return { offset: start / sampleRate, duration: (end - start) / sampleRate };
}
