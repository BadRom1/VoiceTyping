import { withoutLetters } from "../../domain";

export interface WordSelection {
  /** The words every source draws from: never empty for a list that is not. */
  readonly words: readonly string[];
  /** True when the excluded letters would have left no word: the whole list is then kept. */
  readonly exclusionIgnored: boolean;
}

export const EXCLUSION_IGNORED_NOTICE = "Les lettres exclues ne laissent aucun mot : l'exclusion est ignorée.";

/** The words of the list without those holding an excluded letter. */
export function selectWords(all: readonly string[], excluded: readonly string[]): WordSelection {
  const words = withoutLetters(all, excluded);
  return words.length === 0 && all.length > 0 ? { words: all, exclusionIgnored: true } : { words, exclusionIgnored: false };
}
