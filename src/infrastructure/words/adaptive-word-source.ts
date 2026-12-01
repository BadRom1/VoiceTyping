import type { LetterStatsStorePort, WordSourcePort } from "../../application";
import { AdaptiveWordPicker, LetterStats } from "../../domain";

/** A word is not drawn again while it is among this many last draws: a session of the default length. */
export const RECENT_MEMORY = 30;
/** At most this many drawn words are remembered as not yet known of the statistics. */
export const PENDING_MEMORY = 200;

function remember(memory: string[], word: string, size: number): void {
  memory.push(word);
  if (memory.length > size) {
    memory.shift();
  }
}

/**
 * Draws the words of a dictation, aiming part of the draws at the letters with more faults and at
 * those not typed yet. Which word to draw is decided by the domain (`AdaptiveWordPicker`); this
 * adapter brings the list, the randomness, the lifetime letter statistics — read again at every
 * draw, so that a finished session or a reset is taken into account at once — and two memories:
 *
 * - `recent`, its last draws, which are not given again;
 * - `pending`, the words drawn since the statistics last changed, whose letters these do not know
 *   of yet. When the total of attempts changes, the statistics have caught up: it is emptied.
 */
export class AdaptiveWordSource implements WordSourcePort {
  private readonly picker: AdaptiveWordPicker;
  private readonly letterStats: LetterStatsStorePort;
  private readonly random: () => number;
  private readonly recent: string[] = [];
  private readonly pending: string[] = [];
  private knownAttempts: number | undefined = undefined;

  constructor(words: readonly string[], letterStats: LetterStatsStorePort, random: () => number = Math.random) {
    this.picker = new AdaptiveWordPicker(words);
    this.letterStats = letterStats;
    this.random = random;
  }

  next(): string {
    const profile = this.profile();
    const attempts = profile.totalAttempts();
    if (attempts !== this.knownAttempts) {
      this.knownAttempts = attempts;
      this.pending.length = 0;
    }
    const word = this.picker.pick(profile, this.pending, this.recent, this.random);
    remember(this.recent, word, RECENT_MEMORY);
    remember(this.pending, word, PENDING_MEMORY);
    return word;
  }

  /** The lifetime statistics; empty when they cannot be read. */
  private profile(): LetterStats {
    try {
      return LetterStats.fromSnapshot(this.letterStats.load());
    } catch {
      return LetterStats.empty();
    }
  }
}
