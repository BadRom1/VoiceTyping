import { WEAK_LETTER_MIN_ATTEMPTS, compareLetters, type LetterStats } from "./letter-stats";
import { alphabetOf, lettersOf } from "./word-list";

/** A letter typed fewer times than this is aimed at, until it has been. */
export const COVERAGE_TARGET = 2;
/** Weight of a letter for each time it still has to be typed to reach the coverage target. */
export const COVERAGE_WEIGHT = 1;
/**
 * Weight of a letter for an error rate of 100 % above the median one. With 20, a letter 10 points
 * above the median weighs 2, like a letter never typed.
 */
export const WEAK_WEIGHT = 20;
/** Attempts added to those of a letter when its error rate is computed: a few attempts prove little. */
export const WEAK_SMOOTHING = 10;
/**
 * Share of the draws aimed at a letter, when there is one to aim at; the others are uniform, so
 * that at least `1 − FOCUS_SHARE` of the words stay ordinary whatever the profile. Calibrated on
 * the real list (see the tests of `AdaptiveWordSource`): at 0.5, an empty profile meets every
 * letter within two sessions a little less than 95 % of the time.
 */
export const FOCUS_SHARE = 0.55;

/** `unseen`: not typed `COVERAGE_TARGET` times yet. `weak`: more faults than on the other letters. */
export type TargetReason = "unseen" | "weak";

/** A letter whose words are favoured. */
export interface LetterTarget {
  readonly letter: string;
  /** Above 0: its share of the aimed draws, relative to the other targets. */
  readonly weight: number;
  readonly reason: TargetReason;
}

function median(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[middle] as number) : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
}

/**
 * The letters of the alphabet worth favouring, the heaviest first.
 *
 * - A letter typed fewer than `COVERAGE_TARGET` times weighs `COVERAGE_WEIGHT` for each time it
 *   lacks. `pending` are words drawn that the profile does not know of yet: their letters count
 *   as typed.
 * - A letter typed at least `WEAK_LETTER_MIN_ATTEMPTS` times weighs `WEAK_WEIGHT` × how far its
 *   smoothed error rate, errors / (attempts + `WEAK_SMOOTHING`), is above the median one of such
 *   letters. The measure is relative: a typist making as many faults everywhere has no weak
 *   letter, and for one making none, any letter with faults stands out.
 *
 * A letter outside the alphabet is never aimed at, nor does it move the median.
 */
export function letterTargets(profile: LetterStats, pending: readonly string[], alphabet: readonly string[]): LetterTarget[] {
  const drawn = new Map<string, number>();
  for (const letter of pending.flatMap(lettersOf)) {
    drawn.set(letter, (drawn.get(letter) ?? 0) + 1);
  }
  const errorRates = new Map<string, number>();
  for (const letter of alphabet) {
    const { attempts = 0, errors = 0 } = profile.get(letter) ?? {};
    if (attempts >= WEAK_LETTER_MIN_ATTEMPTS) {
      errorRates.set(letter, errors / (attempts + WEAK_SMOOTHING));
    }
  }
  const usual = median([...errorRates.values()]);

  const targets: LetterTarget[] = [];
  for (const letter of alphabet) {
    const count = (profile.get(letter)?.attempts ?? 0) + (drawn.get(letter) ?? 0);
    const errorRate = errorRates.get(letter);
    if (count < COVERAGE_TARGET) {
      targets.push({ letter, weight: COVERAGE_WEIGHT * (COVERAGE_TARGET - count), reason: "unseen" });
    } else if (errorRate !== undefined && errorRate > usual) {
      targets.push({ letter, weight: WEAK_WEIGHT * (errorRate - usual), reason: "weak" });
    }
  }
  return targets.sort((a, b) => b.weight - a.weight || compareLetters(a.letter, b.letter));
}

interface Entry {
  /** The word as the list writes it. */
  readonly word: string;
  readonly normalized: string;
}

/** An index in `[0, count)` from a number in [0, 1), tolerating a generator that returns 1. */
function index(count: number, random: () => number): number {
  return Math.min(Math.floor(random() * count), count - 1);
}

/**
 * Picks the next word of a dictation from a fixed list, in two steps. With the probability
 * `FOCUS_SHARE`, and when `letterTargets` names any: a target is picked in proportion to the
 * weights, then a word uniformly among those holding it. Otherwise the word is picked uniformly.
 * How much the targets are insisted on is thus bounded, whatever they are and however rare.
 *
 * Stateless: the caller keeps `pending` (words drawn that the profile does not know of yet) and
 * `recent` (words not to give again — on a list too small for that, only the very last one is
 * excluded). The randomness is a parameter: numbers in [0, 1).
 */
export class AdaptiveWordPicker {
  private readonly entries: readonly Entry[];
  private readonly alphabet: readonly string[];
  private readonly holders = new Map<string, Entry[]>();

  constructor(words: readonly string[]) {
    if (words.length === 0) {
      throw new RangeError("The word list cannot be empty");
    }
    this.entries = words.map((word) => ({ word, normalized: word.normalize("NFC") }));
    this.alphabet = alphabetOf(words);
    for (const entry of this.entries) {
      for (const letter of new Set(lettersOf(entry.normalized))) {
        const holding = this.holders.get(letter) ?? [];
        holding.push(entry);
        this.holders.set(letter, holding);
      }
    }
  }

  pick(profile: LetterStats, pending: readonly string[], recent: readonly string[], random: () => number): string {
    const allowed = this.allowed(recent);
    const targets = letterTargets(profile, pending, this.alphabet);
    if (targets.length > 0 && random() < FOCUS_SHARE) {
      // A target whose words are all excluded is dropped: the loop ends with the targets.
      while (targets.length > 0) {
        const at = pickTarget(targets, random);
        const holding = (this.holders.get(targets[at]?.letter ?? "") ?? []).filter(allowed);
        if (holding.length > 0) {
          return (holding[index(holding.length, random)] as Entry).word;
        }
        targets.splice(at, 1);
      }
    }
    const candidates = this.entries.filter(allowed);
    return (candidates[index(candidates.length, random)] as Entry).word;
  }

  /** Which words may be given now: never empty. */
  private allowed(recent: readonly string[]): (entry: Entry) => boolean {
    const excluded = new Set(recent.map((word) => word.normalize("NFC")));
    if (this.entries.some((entry) => !excluded.has(entry.normalized))) {
      return (entry) => !excluded.has(entry.normalized);
    }
    const last = recent.at(-1)?.normalize("NFC");
    if (this.entries.some((entry) => entry.normalized !== last)) {
      return (entry) => entry.normalized !== last;
    }
    return () => true;
  }
}

/** Roulette wheel: the index of the first target whose cumulated weight goes beyond the drawn number. */
function pickTarget(targets: readonly LetterTarget[], random: () => number): number {
  const total = targets.reduce((sum, target) => sum + target.weight, 0);
  let remaining = random() * total;
  for (const [at, target] of targets.entries()) {
    remaining -= target.weight;
    if (remaining < 0) {
      return at;
    }
  }
  // Reached by a generator returning 1, or by rounding.
  return targets.length - 1;
}
