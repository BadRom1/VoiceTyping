import { readStored, writeStored, type StorageLike } from "./safe-storage";

const EXCLUDED_LETTERS_KEY = "voicetyping.excludedLetters";

/** « œ » is very rare and most keyboards have no key for it. */
export const DEFAULT_EXCLUDED_LETTERS: readonly string[] = ["œ"];

/**
 * The letters whose words are left out: the URL wins, then the stored choice, then the default.
 * Only the letters of `excludable` are kept, once each and in its order.
 */
export function loadExcludedLetters(
  storage: StorageLike | undefined,
  urlOverride: readonly string[] | undefined,
  excludable: readonly string[],
): string[] {
  const stored = urlOverride === undefined ? readStored(storage, EXCLUDED_LETTERS_KEY) : null;
  const wanted = new Set(urlOverride ?? (stored === null ? DEFAULT_EXCLUDED_LETTERS : Array.from(stored.normalize("NFC"))));
  return excludable.filter((letter) => wanted.has(letter));
}

export function saveExcludedLetters(storage: StorageLike | undefined, letters: readonly string[]): void {
  writeStored(storage, EXCLUDED_LETTERS_KEY, letters.join(""));
}

/** What the page needs of `window.location` to load itself again. */
export interface ReloadableLocation {
  search: string;
  reload(): void;
}

/**
 * Saves the choice and loads the page again, the simplest way to rebuild everything that depends
 * on the word list. An `exclude` parameter of the URL would win over the choice just made: it is
 * dropped, and assigning `search` is then what loads the page.
 */
export function saveExcludedLettersAndReload(storage: StorageLike | undefined, letters: readonly string[], location: ReloadableLocation): void {
  saveExcludedLetters(storage, letters);
  const params = new URLSearchParams(location.search);
  if (params.has("exclude")) {
    params.delete("exclude");
    location.search = params.toString();
  } else {
    location.reload();
  }
}
