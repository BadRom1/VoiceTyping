import type { Word } from "./word";

/** The outcome of one validated word. Instants are in milliseconds. */
export interface WordResult {
  readonly word: Word;
  readonly typed: string;
  readonly startedAt: number;
  readonly endedAt: number;
  readonly correct: boolean;
}

export const CHARS_PER_STANDARD_WORD = 5;
export const MS_PER_MINUTE = 60_000;

/** Standard WPM: (characters / 5) per minute. Returns 0 when no time has elapsed. */
export function wpm(chars: number, elapsedMs: number): number {
  if (elapsedMs <= 0) {
    return 0;
  }
  return chars / CHARS_PER_STANDARD_WORD / (elapsedMs / MS_PER_MINUTE);
}

export function durationMs(result: WordResult): number {
  return result.endedAt - result.startedAt;
}

/**
 * Keystrokes the word stands for when measuring a pace: the characters actually typed, capped at
 * the length of the word, plus the space that validates it. A long word validated after one
 * letter is two keystrokes, not a burst of speed.
 */
export function rawChars(result: WordResult): number {
  return Math.min(Array.from(result.typed).length, result.word.length) + 1;
}

/** The word plus the space that validates it, when it was typed correctly; nothing otherwise. */
export function netChars(result: WordResult): number {
  return result.correct ? result.word.length + 1 : 0;
}

export function rawWpm(result: WordResult): number {
  return wpm(rawChars(result), durationMs(result));
}

export function netWpm(result: WordResult): number {
  return wpm(netChars(result), durationMs(result));
}
