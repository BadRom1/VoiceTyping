import type { Word } from "./word";
import {
  CHARS_PER_STANDARD_WORD,
  MS_PER_MINUTE,
  durationMs,
  rawChars,
  rawWpm,
  wpm,
  type WordResult,
} from "./word-result";

export interface PacingConfig {
  /** Number of recent non-pause words the rolling WPM is computed on. */
  readonly windowSize: number;
  /** Pace assumed while there is no usable history. */
  readonly startWpm: number;
  readonly minWpm: number;
  readonly maxWpm: number;
  /** Fraction of the current word's expected duration after which the next word is announced. */
  readonly announceRatio: number;
  /** A word typed slower than this is a long pause and is left out of the rolling WPM. */
  readonly pauseWpm: number;
}

export const DEFAULT_PACING_CONFIG: PacingConfig = Object.freeze({
  windowSize: 5,
  startWpm: 30,
  minWpm: 15,
  maxWpm: 150,
  announceRatio: 0.4,
  pauseWpm: 7,
});

export interface PacingDecision {
  /** Delay, counted from the start of the current word, after which the next word is announced. */
  readonly announceAfterMs: number;
  /** Typed-character count of the current word at which the announcement must fire regardless of the delay. */
  readonly announceAtTypedCount: number;
}

/** Decides when the upcoming word is announced, from the typist's recent pace. */
export class PacingPolicy {
  readonly config: PacingConfig;

  constructor(overrides: Partial<PacingConfig> = {}) {
    const defined = Object.fromEntries(Object.entries(overrides).filter(([, value]) => value !== undefined));
    const config: PacingConfig = { ...DEFAULT_PACING_CONFIG, ...defined };
    validate(config);
    this.config = Object.freeze(config);
  }

  /** Raw (accuracy-independent) WPM over the last non-pause words, clamped to [minWpm, maxWpm]. */
  rollingWpm(history: readonly WordResult[]): number {
    const { windowSize, startWpm, minWpm, maxWpm, pauseWpm } = this.config;
    const window = history.filter((result) => isUsable(result, pauseWpm)).slice(-windowSize);
    if (window.length === 0) {
      return startWpm;
    }
    const chars = window.reduce((sum, result) => sum + rawChars(result), 0);
    const elapsedMs = window.reduce((sum, result) => sum + durationMs(result), 0);
    return Math.min(maxWpm, Math.max(minWpm, wpm(chars, elapsedMs)));
  }

  decide(currentWord: Word, history: readonly WordResult[]): PacingDecision {
    const announceAtTypedCount = Math.max(0, currentWord.length - 1);
    if (announceAtTypedCount === 0) {
      return { announceAfterMs: 0, announceAtTypedCount };
    }
    const standardWords = (currentWord.length + 1) / CHARS_PER_STANDARD_WORD;
    const expectedMs = (standardWords / this.rollingWpm(history)) * MS_PER_MINUTE;
    return { announceAfterMs: expectedMs * this.config.announceRatio, announceAtTypedCount };
  }
}

function isUsable(result: WordResult, pauseWpm: number): boolean {
  return durationMs(result) > 0 && rawWpm(result) >= pauseWpm;
}

function validate(config: PacingConfig): void {
  for (const [name, value] of Object.entries(config)) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new RangeError(`Pacing config "${name}" must be a finite number, got ${String(value)}`);
    }
  }
  const { windowSize, startWpm, minWpm, maxWpm, announceRatio, pauseWpm } = config;
  if (!Number.isInteger(windowSize) || windowSize < 1) {
    throw new RangeError(`windowSize must be a positive integer, got ${windowSize}`);
  }
  if (minWpm <= 0) {
    throw new RangeError(`minWpm must be positive, got ${minWpm}`);
  }
  if (minWpm > maxWpm) {
    throw new RangeError(`minWpm (${minWpm}) cannot exceed maxWpm (${maxWpm})`);
  }
  if (startWpm < minWpm || startWpm > maxWpm) {
    throw new RangeError(`startWpm (${startWpm}) must be within [${minWpm}, ${maxWpm}]`);
  }
  if (announceRatio < 0 || announceRatio >= 1) {
    throw new RangeError(`announceRatio must be within [0, 1), got ${announceRatio}`);
  }
  if (pauseWpm < 0) {
    throw new RangeError(`pauseWpm must not be negative, got ${pauseWpm}`);
  }
}
