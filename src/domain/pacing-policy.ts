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
  /**
   * Lead, in milliseconds, aimed for between the announcement of the next word and the expected end
   * of the current one, its validating space included.
   */
  readonly leadMs: number;
  /** A word typed slower than this is a long pause and is left out of the rolling WPM. */
  readonly pauseWpm: number;
}

export const DEFAULT_PACING_CONFIG: PacingConfig = Object.freeze({
  windowSize: 5,
  startWpm: 30,
  minWpm: 15,
  maxWpm: 150,
  leadMs: 450,
  pauseWpm: 7,
});

export interface PacingDecision {
  /**
   * Typed-character count of the current word from which the next word is announced: always before
   * the end of the word and never before its first keystroke, except for a one-letter word (0).
   */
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

  /**
   * Raw (accuracy-independent) WPM actually typed over the last `windowSize` non-pause words.
   * Not clamped; 0 when no word is usable.
   */
  measuredWpm(history: readonly WordResult[]): number {
    const { windowSize, pauseWpm } = this.config;
    const recent = history.filter((result) => isUsable(result, pauseWpm)).slice(-windowSize);
    const chars = recent.reduce((sum, result) => sum + rawChars(result), 0);
    const elapsedMs = recent.reduce((sum, result) => sum + durationMs(result), 0);
    return wpm(chars, elapsedMs);
  }

  /** Pace used to drive announcements: the measured WPM clamped to [minWpm, maxWpm], or startWpm without usable history. */
  rollingWpm(history: readonly WordResult[]): number {
    const { startWpm, minWpm, maxWpm } = this.config;
    const measured = this.measuredWpm(history);
    return measured === 0 ? startWpm : Math.min(maxWpm, Math.max(minWpm, measured));
  }

  /**
   * Places the announcement `leadMs` before the expected end of the current word, counted in
   * keystrokes at the rolling pace: a slow typist hears the next word late in the current one, a
   * fast typist earlier, but never before the first keystroke of a word of two letters or more.
   * Progress alone triggers it, never elapsed time.
   */
  decide(currentWord: Word, history: readonly WordResult[]): PacingDecision {
    const lastCount = Math.max(0, currentWord.length - 1);
    const msPerChar = MS_PER_MINUTE / (CHARS_PER_STANDARD_WORD * this.rollingWpm(history));
    // Keystrokes still to come, validating space included, when the announcement starts.
    const remaining = Math.ceil(this.config.leadMs / msPerChar - ROUNDING_TOLERANCE);
    const firstCount = Math.min(1, lastCount);
    const announceAtTypedCount = Math.min(lastCount, Math.max(firstCount, currentWord.length + 1 - remaining));
    return { announceAtTypedCount };
  }
}

/** Keeps a measured pace a rounding error away from a whole number of keystrokes from costing one more. */
const ROUNDING_TOLERANCE = 1e-9;

function isUsable(result: WordResult, pauseWpm: number): boolean {
  return durationMs(result) > 0 && rawWpm(result) >= pauseWpm;
}

function validate(config: PacingConfig): void {
  for (const [name, value] of Object.entries(config)) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new RangeError(`Pacing config "${name}" must be a finite number, got ${String(value)}`);
    }
  }
  const { windowSize, startWpm, minWpm, maxWpm, leadMs, pauseWpm } = config;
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
  if (leadMs < 0) {
    throw new RangeError(`leadMs must not be negative, got ${leadMs}`);
  }
  if (pauseWpm < 0) {
    throw new RangeError(`pauseWpm must not be negative, got ${pauseWpm}`);
  }
}
