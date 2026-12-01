import { compareLetters, type LetterStats } from "../domain";

/** How a letter is doing, from its accuracy alone. */
export type LetterLevel = "good" | "fair" | "weak";

/** Plain figures of one letter, for the UI. */
export interface LetterStatView {
  readonly letter: string;
  readonly attempts: number;
  readonly errors: number;
  /** Ratio in [0, 1]. */
  readonly accuracy: number;
  readonly level: LetterLevel;
  /** Average time of a correct keystroke, in milliseconds; absent without any measure. */
  readonly averageMs?: number;
}

/** Letter statistics ready to display: nothing is left for the UI to sort, filter or rate. */
export interface LetterStatsView {
  /** Every known letter, in French alphabetical order. */
  readonly letters: LetterStatView[];
  /** The few letters worth practising, the weakest first; empty when none stands out. */
  readonly toWorkOn: LetterStatView[];
}

const GOOD_ACCURACY = 0.95;
const FAIR_ACCURACY = 0.85;
const TO_WORK_ON_COUNT = 5;
/** Below this, one slip weighs too much for the letter to be singled out. */
const TO_WORK_ON_MIN_ATTEMPTS = 5;

function levelOf(accuracy: number): LetterLevel {
  if (accuracy >= GOOD_ACCURACY) {
    return "good";
  }
  return accuracy >= FAIR_ACCURACY ? "fair" : "weak";
}

export function toLetterStatsView(stats: LetterStats): LetterStatsView {
  const letters = stats.letters().map((letter): LetterStatView => {
    const { attempts = 0, errors = 0 } = stats.get(letter) ?? {};
    const accuracy = stats.accuracy(letter);
    const averageMs = stats.averageMs(letter);
    return { letter, attempts, errors, accuracy, level: levelOf(accuracy), ...(averageMs !== undefined && { averageMs }) };
  });
  // A letter is worth practising once it has enough attempts and is not yet "good"; the least
  // accurate come first, then those that cost the most errors.
  const toWorkOn = letters
    .filter((stat) => stat.attempts >= TO_WORK_ON_MIN_ATTEMPTS && stat.level !== "good")
    .sort((a, b) => a.accuracy - b.accuracy || b.errors - a.errors || compareLetters(a.letter, b.letter))
    .slice(0, TO_WORK_ON_COUNT);
  return { letters, toWorkOn };
}
