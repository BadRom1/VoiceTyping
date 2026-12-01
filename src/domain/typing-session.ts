import type { Keystroke } from "./keystroke";
import type { Word } from "./word";
import { netChars, netWpm, wpm, type WordResult } from "./word-result";

export const DEFAULT_WORD_COUNT = 30;

export function assertValidWordCount(wordCount: number): void {
  if (!Number.isInteger(wordCount) || wordCount < 1) {
    throw new RangeError(`wordCount must be a positive integer, got ${wordCount}`);
  }
}

/**
 * State of one dictation session of `wordCount` words. All instants are in milliseconds and
 * supplied by the caller.
 */
export class TypingSession {
  readonly wordCount: number;
  private current: Word | undefined;
  private currentStartedAt: number | undefined;
  private typed: string[] = [];
  /** Whether the keystroke that produced each buffer position was counted as correct. */
  private typedCorrect: boolean[] = [];
  /** Index, in the keystroke log, of the entry behind each buffer position. */
  private typedLogIndex: number[] = [];
  private readonly log: Keystroke[] = [];
  /** Instant of the latest key that had an effect: character, combining mark, Backspace or validation. */
  private lastKeyAt: number | undefined = undefined;
  private next: Word | undefined;
  private nextAnnounced = false;
  private readonly results: WordResult[] = [];
  private correctCount = 0;
  private totalCount = 0;

  private constructor(firstWord: Word, wordCount: number) {
    this.current = firstWord;
    this.wordCount = wordCount;
  }

  static start(firstWord: Word, wordCount: number = DEFAULT_WORD_COUNT): TypingSession {
    assertValidWordCount(wordCount);
    return new TypingSession(firstWord, wordCount);
  }

  /** The word being typed; undefined once the session is finished. */
  get currentWord(): Word | undefined {
    return this.current;
  }

  /** What has been typed so far for the current word (NFC). */
  get buffer(): string {
    return this.typed.join("");
  }

  /** Length of the buffer in code points. */
  get typedCount(): number {
    return this.typed.length;
  }

  get upcoming(): Word | undefined {
    return this.next;
  }

  get upcomingAnnounced(): boolean {
    return this.nextAnnounced;
  }

  /** True while the current word must be followed by another one. */
  get expectsUpcoming(): boolean {
    return !this.isFinished && this.results.length < this.wordCount - 1;
  }

  get completedCount(): number {
    return this.results.length;
  }

  get isFinished(): boolean {
    return this.current === undefined;
  }

  get history(): readonly WordResult[] {
    return this.results;
  }

  /**
   * Every typed character of the session, in order. Backspace erases nothing from it, and the
   * validating spaces are not part of it.
   */
  get keystrokes(): readonly Keystroke[] {
    return this.log;
  }

  get correctKeystrokes(): number {
    return this.correctCount;
  }

  get totalKeystrokes(): number {
    return this.totalCount;
  }

  /** Correct keystrokes over total keystrokes, in [0, 1]; 1 before any keystroke. */
  get accuracy(): number {
    return this.totalCount === 0 ? 1 : this.correctCount / this.totalCount;
  }

  /** Session net WPM, from the first keystroke to the latest validation; 0 before the first validation. */
  get netWpm(): number {
    const first = this.results[0];
    const last = this.results.at(-1);
    if (first === undefined || last === undefined) {
      return 0;
    }
    const chars = this.results.reduce((sum, result) => sum + netChars(result), 0);
    return wpm(chars, last.endedAt - first.startedAt);
  }

  /** Net WPM of each validated word, in order. */
  get netWpmSeries(): number[] {
    return this.results.map(netWpm);
  }

  setUpcoming(word: Word): void {
    if (!this.expectsUpcoming) {
      throw new Error("No upcoming word is expected after the last word of the session");
    }
    this.next = word;
    this.nextAnnounced = false;
  }

  markUpcomingAnnounced(): void {
    if (this.next === undefined) {
      throw new Error("There is no upcoming word to announce");
    }
    this.nextAnnounced = true;
  }

  /**
   * Registers typed input; each new code point in the buffer is one keystroke. Mistakes never block.
   * A combining mark that composes with the last character is not a keystroke of its own: it
   * re-evaluates the keystroke of that position, in the counters and in the log alike.
   */
  type(input: string, now: number): void {
    if (this.current === undefined) {
      return;
    }
    for (const char of input.normalize("NFC")) {
      this.currentStartedAt ??= now;
      const previousCount = this.typed.length;
      this.typed = Array.from((this.buffer + char).normalize("NFC"));
      const index = this.typed.length - 1;
      const typed = this.typed[index];
      if (typed === undefined) {
        continue;
      }
      const expected = this.current.charAt(index);
      const correct = typed === expected;
      if (this.typed.length > previousCount) {
        this.totalCount += 1;
        const sincePreviousMs = this.lastKeyAt === undefined ? undefined : now - this.lastKeyAt;
        const aligned = this.typedCorrect.slice(0, index).every(Boolean);
        this.typedLogIndex[index] = this.log.push({ expected, typed, correct, aligned, at: now, sincePreviousMs }) - 1;
      } else {
        if (this.typedCorrect[index] === true) {
          this.correctCount -= 1;
        }
        const logIndex = this.typedLogIndex[index];
        const entry = logIndex === undefined ? undefined : this.log[logIndex];
        if (logIndex !== undefined && entry !== undefined) {
          this.log[logIndex] = { ...entry, typed, correct };
        }
      }
      if (correct) {
        this.correctCount += 1;
      }
      this.typedCorrect[index] = correct;
      this.lastKeyAt = now;
    }
  }

  /** Removes the last typed character. Errors already counted stay counted. Ignored on an empty buffer. */
  backspace(now: number): void {
    if (this.typed.length === 0) {
      return;
    }
    this.lastKeyAt = now;
    this.typed.pop();
    this.typedCorrect.pop();
    this.typedLogIndex.pop();
  }

  /** Validates the current word (space key). Ignored on an empty buffer. */
  validate(now: number): void {
    if (this.current === undefined || this.currentStartedAt === undefined || this.typed.length === 0) {
      return;
    }
    if (this.expectsUpcoming && this.next === undefined) {
      throw new Error("The upcoming word must be set before validating a non-final word");
    }
    const typed = this.buffer;
    const correct = this.current.matches(typed);
    this.totalCount += 1;
    if (correct) {
      this.correctCount += 1;
    }
    this.results.push({ word: this.current, typed, startedAt: this.currentStartedAt, endedAt: now, correct });

    this.current = this.next;
    this.currentStartedAt = this.current === undefined ? undefined : now;
    this.typed = [];
    this.typedCorrect = [];
    this.typedLogIndex = [];
    this.lastKeyAt = now;
    this.next = undefined;
    this.nextAnnounced = false;
  }
}
