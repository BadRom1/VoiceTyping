import type { LetterStatsStorePort } from "../../application";
import type { LetterStatsSnapshot } from "../../domain";

export type StatsStorage = Pick<Storage, "getItem" | "setItem">;

/** The suffix follows the snapshot format: an incompatible format takes a new key. */
export const LETTER_STATS_STORAGE_KEY = "voicetyping.letterStats.v1";

/**
 * Lifetime letter statistics in `localStorage` (injected). Never throws: without storage, in
 * private browsing, on a full quota or on corrupted content, nothing is loaded and saving is
 * silently dropped — the statistics then simply last for the session being shown.
 */
export class LocalStorageLetterStatsStore implements LetterStatsStorePort {
  private readonly storage: StatsStorage | undefined;

  constructor(storage: StatsStorage | undefined) {
    this.storage = storage;
  }

  load(): unknown {
    try {
      const content = this.storage?.getItem(LETTER_STATS_STORAGE_KEY);
      return content === null || content === undefined ? undefined : (JSON.parse(content) as unknown);
    } catch {
      return undefined;
    }
  }

  save(snapshot: LetterStatsSnapshot): void {
    try {
      this.storage?.setItem(LETTER_STATS_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Nothing to do: see the class comment.
    }
  }
}
