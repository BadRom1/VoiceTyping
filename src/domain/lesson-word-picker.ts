import type { Lesson } from "./curriculum";
import { drillSequence } from "./drill-sequence";

/** From this many allowed words on, a lesson is practised on real words only. */
export const MIN_REAL_WORDS = 15;
/** Share of the picks aimed at a letter the lesson introduces. */
export const FOCUS_WORD_SHARE = 0.7;
/** Share of real words while a lesson allows too few of them: the rest are sequences of letters. */
export const REAL_WORD_SHARE = 0.5;
/** Attempts at a sequence that suits (other than the previous pick, holding the wanted letter) before giving up. */
const DRILL_RETRIES = 20;

/** What a lesson gives to type. */
export interface LessonItem {
  readonly text: string;
  /** True for a word of the list, which is dictated; false for a sequence of letters, which is only shown. */
  readonly spoken: boolean;
}

interface Pool {
  /** The words the lesson allows. */
  readonly eligible: readonly string[];
  /** Those of them holding a letter the lesson introduces. */
  readonly withFocus: readonly string[];
  /** For each letter the lesson introduces, in the same order, the allowed words holding it. */
  readonly byFocusLetter: readonly (readonly string[])[];
}

function index(count: number, random: () => number): number {
  return Math.min(Math.floor(random() * count), count - 1);
}

/** A word of the list other than `previous`; undefined when there is none. */
function pickOther(list: readonly string[], previous: string | undefined, random: () => number): string | undefined {
  if (list.length === 0) {
    return undefined;
  }
  const excluded = previous === undefined ? -1 : list.indexOf(previous);
  if (excluded === -1) {
    return list[index(list.length, random)];
  }
  if (list.length === 1) {
    return undefined;
  }
  // Pick among the other words, then skip over the previous one.
  const picked = index(list.length - 1, random);
  return list[picked >= excluded ? picked + 1 : picked];
}

/**
 * Decides what a lesson is practised on, from a fixed word list: real words once the unlocked
 * letters make enough of them, sequences of letters before that, and a mix in between. Told the
 * previous pick, it never gives the same one twice in a row. The randomness is a parameter:
 * numbers in [0, 1).
 *
 * Most picks are aimed at the letters the lesson introduces. On a level of keys, the letter is
 * picked first and then a word holding it, so that both letters of a pair get their share even
 * when one is much rarer; a letter no allowed word holds is practised on a sequence of letters,
 * whatever the number of allowed words — its lesson could not be passed otherwise. On the accents
 * level, where no letter is required, the pick is simply made among the accented words.
 *
 * Its only state is a cache of the list filtered per lesson.
 */
export class LessonWordPicker {
  private readonly words: readonly string[];
  private readonly dictionary: ReadonlySet<string>;
  private readonly pools = new Map<string, Pool>();

  constructor(words: readonly string[]) {
    if (words.length === 0) {
      throw new RangeError("The word list cannot be empty");
    }
    this.words = words;
    this.dictionary = new Set(words.map((word) => word.normalize("NFC")));
  }

  pick(lesson: Lesson, random: () => number, previous?: string): LessonItem {
    const pool = this.pool(lesson);
    const count = pool.eligible.length;
    const wantsRealWord = count >= MIN_REAL_WORDS || (count > 0 && random() < REAL_WORD_SHARE);
    return wantsRealWord ? this.aimed(lesson, pool, random, previous) : this.drill(lesson, random, previous);
  }

  /** Filtering a thousand words is cheap, but a session asks for the same lesson at every word. */
  private pool(lesson: Lesson): Pool {
    const key = `${lesson.unlocked.join("")}\u0000${lesson.focus.join("")}`;
    let pool = this.pools.get(key);
    if (pool === undefined) {
      const eligible = this.words.filter((word) => lesson.allows(word));
      const normalized = eligible.map((word) => word.normalize("NFC"));
      pool = {
        eligible,
        withFocus: eligible.filter((word) => lesson.hasFocus(word)),
        byFocusLetter: lesson.focus.map((letter) => eligible.filter((_word, at) => normalized[at]?.includes(letter))),
      };
      this.pools.set(key, pool);
    }
    return pool;
  }

  /** A real word, aimed at a new letter most of the time; a sequence of letters when no word will do. */
  private aimed(lesson: Lesson, pool: Pool, random: () => number, previous: string | undefined): LessonItem {
    let word: string | undefined;
    if (random() < FOCUS_WORD_SHARE) {
      if (lesson.kind === "accents") {
        word = pickOther(pool.withFocus, previous, random);
      } else {
        const target = index(lesson.focus.length, random);
        const holding = pool.byFocusLetter[target] ?? [];
        if (holding.length === 0) {
          return this.drill(lesson, random, previous, lesson.focus[target]);
        }
        word = pickOther(holding, previous, random);
      }
    }
    // Also reached when the only word aimed at is the previous pick.
    word ??= pickOther(pool.eligible, previous, random);
    return word === undefined ? this.drill(lesson, random, previous) : { text: word, spoken: true };
  }

  /**
   * A sequence of letters other than the previous pick, holding `letter` when one is asked for.
   * One that happens to be a word of the list is dictated like any word.
   */
  private drill(lesson: Lesson, random: () => number, previous: string | undefined, letter?: string): LessonItem {
    const unwanted = (sequence: string) => sequence === previous || (letter !== undefined && !sequence.includes(letter));
    let text = drillSequence(lesson, random);
    // Bounded: with a single unlocked letter there is only one sequence, which is then repeated.
    for (let attempt = 0; attempt < DRILL_RETRIES && unwanted(text); attempt += 1) {
      text = drillSequence(lesson, random);
    }
    return { text, spoken: this.dictionary.has(text) };
  }
}
