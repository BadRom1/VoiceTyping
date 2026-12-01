import type { Keystroke } from "./keystroke";

/** Counters of one expected letter. */
export interface LetterStat {
  /** Keystrokes made where this letter was expected. */
  readonly attempts: number;
  /** Those of them that were wrong. */
  readonly errors: number;
  /** Correct keystrokes whose time since the previous key was short enough to measure the speed. */
  readonly timedHits: number;
  /** Sum of those times, in milliseconds. */
  readonly totalMs: number;
}

export const LETTER_STATS_VERSION = 1;

/** A correct keystroke slower than this followed a pause: it says nothing of the speed on that letter. */
export const MAX_TIMED_GAP_MS = 2000;

/** From this accuracy on, a letter is doing well. */
export const GOOD_LETTER_ACCURACY = 0.95;
/** Below this, one slip weighs too much for a letter to be singled out. */
export const WEAK_LETTER_MIN_ATTEMPTS = 5;

/** Plain JSON form of the stats, for storage. */
export interface LetterStatsSnapshot {
  readonly version: typeof LETTER_STATS_VERSION;
  readonly letters: Readonly<Record<string, LetterStat>>;
}

const NO_STAT: LetterStat = Object.freeze({ attempts: 0, errors: 0, timedHits: 0, totalMs: 0 });

/**
 * Accuracy and speed per expected letter. A letter is one NFC character: « é » and « e » are two
 * letters. Immutable value object.
 */
export class LetterStats {
  private readonly entries: ReadonlyMap<string, LetterStat>;

  private constructor(entries: ReadonlyMap<string, LetterStat>) {
    this.entries = entries;
  }

  static empty(): LetterStats {
    return new LetterStats(new Map());
  }

  /**
   * Ignored altogether: keystrokes without an expected letter (typed beyond the end of the word),
   * and misaligned ones, which were compared with a letter the typist was not aiming at.
   */
  static fromKeystrokes(keystrokes: readonly Keystroke[]): LetterStats {
    const entries = new Map<string, LetterStat>();
    for (const { expected: letter, correct, aligned, sincePreviousMs } of keystrokes) {
      if (letter === undefined || !aligned) {
        continue;
      }
      const timed = correct && sincePreviousMs !== undefined && sincePreviousMs <= MAX_TIMED_GAP_MS;
      entries.set(
        letter,
        add(entries.get(letter) ?? NO_STAT, {
          attempts: 1,
          errors: correct ? 0 : 1,
          timedHits: timed ? 1 : 0,
          totalMs: timed ? sincePreviousMs : 0,
        }),
      );
    }
    return new LetterStats(entries);
  }

  /**
   * Rebuilds stats from stored data, never throwing. Data of an unknown shape or version gives
   * empty stats; an invalid entry is dropped alone, the others are kept.
   */
  static fromSnapshot(data: unknown): LetterStats {
    try {
      return new LetterStats(parseSnapshot(data) ?? new Map());
    } catch {
      return LetterStats.empty();
    }
  }

  merge(other: LetterStats): LetterStats {
    const entries = new Map(this.entries);
    for (const [letter, stat] of other.entries) {
      entries.set(letter, add(entries.get(letter) ?? NO_STAT, stat));
    }
    return new LetterStats(entries);
  }

  get(letter: string): LetterStat | undefined {
    return this.entries.get(letter);
  }

  /** Attempts on every letter together: it changes whenever keystrokes are added, and on a reset. */
  totalAttempts(): number {
    let total = 0;
    for (const stat of this.entries.values()) {
      total += stat.attempts;
    }
    return total;
  }

  /** The known letters, in French alphabetical order. */
  letters(): string[] {
    return [...this.entries.keys()].sort(compareLetters);
  }

  /** Ratio of correct keystrokes in [0, 1]; 1 for a letter never attempted. */
  accuracy(letter: string): number {
    const stat = this.get(letter);
    return stat === undefined ? 1 : (stat.attempts - stat.errors) / stat.attempts;
  }

  /** Average time of a correct keystroke on this letter, in milliseconds; undefined without any measure. */
  averageMs(letter: string): number | undefined {
    const stat = this.get(letter);
    return stat === undefined || stat.timedHits === 0 ? undefined : stat.totalMs / stat.timedHits;
  }

  toSnapshot(): LetterStatsSnapshot {
    const letters: Record<string, LetterStat> = {};
    for (const letter of this.letters()) {
      const stat = this.entries.get(letter);
      if (stat !== undefined) {
        letters[letter] = { ...stat };
      }
    }
    return { version: LETTER_STATS_VERSION, letters };
  }
}

/** A letter worth practising: typed often enough to be judged, and not yet at a good accuracy. */
export function isWeakLetter(stats: LetterStats, letter: string): boolean {
  const attempts = stats.get(letter)?.attempts ?? 0;
  return attempts >= WEAK_LETTER_MIN_ATTEMPTS && stats.accuracy(letter) < GOOD_LETTER_ACCURACY;
}

/** French alphabetical order, with the code points as a deterministic tie-break. */
export function compareLetters(a: string, b: string): number {
  return a.localeCompare(b, "fr") || (a < b ? -1 : a > b ? 1 : 0);
}

function add(a: LetterStat, b: LetterStat): LetterStat {
  return Object.freeze({
    attempts: a.attempts + b.attempts,
    errors: a.errors + b.errors,
    timedHits: a.timedHits + b.timedHits,
    totalMs: a.totalMs + b.totalMs,
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function parseSnapshot(data: unknown): Map<string, LetterStat> | undefined {
  if (!isRecord(data) || data.version !== LETTER_STATS_VERSION || !isRecord(data.letters)) {
    return undefined;
  }
  const entries = new Map<string, LetterStat>();
  for (const [letter, value] of Object.entries(data.letters)) {
    const stat = parseStat(value);
    if (stat !== undefined && Array.from(letter).length === 1 && letter === letter.normalize("NFC")) {
      entries.set(letter, stat);
    }
  }
  return entries;
}

function parseStat(value: unknown): LetterStat | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const { attempts, errors, timedHits, totalMs } = value;
  const valid =
    isCount(attempts) &&
    attempts > 0 &&
    isCount(errors) &&
    errors <= attempts &&
    isCount(timedHits) &&
    timedHits <= attempts - errors &&
    typeof totalMs === "number" &&
    Number.isFinite(totalMs) &&
    totalMs >= 0;
  return valid ? Object.freeze({ attempts, errors, timedHits, totalMs }) : undefined;
}
