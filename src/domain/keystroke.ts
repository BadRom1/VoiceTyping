/** One typed character of a session, as recorded by `TypingSession`. The validating space is not one. */
export interface Keystroke {
  /** The character the word wanted at that position (NFC); undefined beyond the end of the word. */
  readonly expected: string | undefined;
  /** The character actually entered (NFC). */
  readonly typed: string;
  readonly correct: boolean;
  /**
   * Whether every previous position of the buffer was correct when this character was typed. Once
   * a letter is skipped or an extra one slipped in, the following keystrokes are compared with
   * the wrong letters: they say nothing about those letters.
   */
  readonly aligned: boolean;
  /** Instant of the keystroke, in milliseconds. */
  readonly at: number;
  /**
   * Time since the previous key of the session, whatever it was: a character, a combining mark, a
   * Backspace that erased something or a validating space. Undefined for the very first keystroke.
   */
  readonly sincePreviousMs: number | undefined;
}
