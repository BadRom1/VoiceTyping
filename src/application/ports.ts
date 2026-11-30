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
