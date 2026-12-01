import type { LearningProgressSnapshot, Lesson, LessonItem, LetterStatsSnapshot } from "../domain";

export interface SpeechPort {
  /**
   * Must queue the word after any utterance in progress and never cancel it: two calls can be made
   * back to back while handling a single event.
   */
  speak(word: string): void;
}

/** Monotonic clock, in milliseconds. */
export interface ClockPort {
  now(): number;
}

export interface WordSourcePort {
  next(): string;
}

/**
 * Keeps the lifetime letter statistics between sessions. Neither method may throw: an unavailable
 * or corrupted storage loads as `undefined` and silently drops what is saved.
 */
export interface LetterStatsStorePort {
  /** Whatever was last saved, unchecked; anything else when nothing usable is stored. */
  load(): unknown;
  save(snapshot: LetterStatsSnapshot): void;
}

/** Words for a learning session. */
export interface LessonWordSourcePort {
  /**
   * A real word, which is dictated, or a sequence of letters, which is not: either is made only of
   * the letters the lesson unlocks. Like any word, its text is non-empty and without whitespace.
   */
  next(lesson: Lesson): LessonItem;
}

/**
 * Keeps the level reached on each layout between sessions. Neither method may throw: an
 * unavailable or corrupted storage loads as `undefined` and silently drops what is saved.
 */
export interface LearningProgressPort {
  /** Whatever was last saved, unchecked; anything else when nothing usable is stored. */
  load(): unknown;
  save(snapshot: LearningProgressSnapshot): void;
}
