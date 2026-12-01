import { isBaseLetter } from "./keyboard-layout";
import { compareLetters } from "./letter-stats";

/** The letters of a word: its NFC characters. */
export function lettersOf(word: string): string[] {
  return Array.from(word.normalize("NFC"));
}

/** The distinct letters of the words, in French alphabetical order. */
export function alphabetOf(words: readonly string[]): string[] {
  return [...new Set(words.flatMap(lettersOf))].sort(compareLetters);
}

/** The words holding none of the excluded letters, in the same order. */
export function withoutLetters(words: readonly string[], excluded: Iterable<string>): string[] {
  const banned = new Set(Array.from(excluded, (letter) => letter.normalize("NFC")));
  return banned.size === 0 ? [...words] : words.filter((word) => !lettersOf(word).some((letter) => banned.has(letter)));
}

/** A letter the typist may leave out of the word list. */
export interface ExcludableLetter {
  readonly letter: string;
  /** Words of the list holding it: what leaving it out costs. */
  readonly wordCount: number;
}

/**
 * The letters of the words that may be left out: those outside a–z, which not every keyboard has.
 * In French alphabetical order.
 */
export function excludableLetters(words: readonly string[]): ExcludableLetter[] {
  const counts = new Map<string, number>();
  for (const word of words) {
    for (const letter of new Set(lettersOf(word))) {
      if (!isBaseLetter(letter)) {
        counts.set(letter, (counts.get(letter) ?? 0) + 1);
      }
    }
  }
  return Array.from(counts, ([letter, wordCount]) => ({ letter, wordCount })).sort((a, b) => compareLetters(a.letter, b.letter));
}
