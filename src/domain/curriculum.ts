import { KEYBOARD_LAYOUTS, isBaseLetter, type KeyboardLayout, type KeyboardRows, type LayoutId } from "./keyboard-layout";
import { compareLetters } from "./letter-stats";

/** Rows in the order they are learnt: where the fingers rest, then above, then below. */
const ROW_ORDER: readonly (keyof KeyboardRows)[] = ["home", "top", "bottom"];

/**
 * Pairs of columns (0 to 9, left to right) typed by the same finger of each hand, in the order
 * they are learnt: index fingers, middle fingers, ring fingers, little fingers, then the inner
 * columns the index fingers stretch to.
 */
const FINGER_COLUMNS: readonly (readonly [number, number])[] = [
  [3, 6],
  [2, 7],
  [1, 8],
  [0, 9],
  [4, 5],
];

/**
 * The letters of a layout in groups of one or two, in the order they are introduced. A pair of
 * columns without any letter gives no group.
 */
export function introductionGroups(layout: KeyboardLayout): string[][] {
  const groups: string[][] = [];
  for (const rowName of ROW_ORDER) {
    const row = layout.rows[rowName];
    for (const columns of FINGER_COLUMNS) {
      const letters = columns.map((column) => row[column]).filter((key) => key !== undefined && isBaseLetter(key)) as string[];
      if (letters.length > 0) {
        groups.push(letters);
      }
    }
  }
  return groups;
}

/**
 * Every character of the words that is not one of the 26 base letters, once each, in French
 * alphabetical order: what the last level has to unlock for every word to be allowed.
 */
export function accentedLettersOf(words: Iterable<string>): string[] {
  const found = new Set<string>();
  for (const word of words) {
    for (const char of word.normalize("NFC")) {
      if (!isBaseLetter(char)) {
        found.add(char);
      }
    }
  }
  return [...found].sort(compareLetters);
}

/** `keys`: letters found on the layout. `accents`: the final group of accented letters. */
export type LessonKind = "keys" | "accents";

/** What one level lets the typist practise. Immutable. */
export class Lesson {
  /** From 1 to `levelCount`. */
  readonly level: number;
  readonly levelCount: number;
  /** Every letter available at this level, in the order they were introduced. */
  readonly unlocked: readonly string[];
  /** The letters this level introduces. */
  readonly focus: readonly string[];
  readonly kind: LessonKind;
  private readonly unlockedSet: ReadonlySet<string>;
  private readonly focusSet: ReadonlySet<string>;

  constructor(level: number, levelCount: number, unlocked: readonly string[], focus: readonly string[], kind: LessonKind) {
    this.level = level;
    this.levelCount = levelCount;
    this.unlocked = Object.freeze([...unlocked]);
    this.focus = Object.freeze([...focus]);
    this.kind = kind;
    this.unlockedSet = new Set(unlocked);
    this.focusSet = new Set(focus);
    Object.freeze(this);
  }

  /** Whether every character of the word (NFC code points) is unlocked. An empty word is not allowed. */
  allows(word: string): boolean {
    const chars = Array.from(word.normalize("NFC"));
    return chars.length > 0 && chars.every((char) => this.unlockedSet.has(char));
  }

  /** Whether the word contains one of the letters this level introduces. */
  hasFocus(word: string): boolean {
    return Array.from(word.normalize("NFC")).some((char) => this.focusSet.has(char));
  }
}

/**
 * The progression of a layout: its letters are unlocked group after group, the accented letters
 * last. Level k unlocks the first k groups. Immutable.
 */
export class Curriculum {
  readonly layout: KeyboardLayout;
  readonly groups: readonly (readonly string[])[];
  private readonly lessons: readonly Lesson[];

  private constructor(layout: KeyboardLayout, keyGroups: readonly string[][], accents: readonly string[]) {
    this.layout = layout;
    const groups = accents.length > 0 ? [...keyGroups, accents] : keyGroups;
    this.groups = Object.freeze(groups.map((group) => Object.freeze([...group])));
    this.lessons = Object.freeze(
      this.groups.map(
        (focus, index) =>
          new Lesson(
            index + 1,
            groups.length,
            this.groups.slice(0, index + 1).flat(),
            focus,
            index >= keyGroups.length ? "accents" : "keys",
          ),
      ),
    );
    Object.freeze(this);
  }

  /**
   * `accentedLetters`: the letters of the word list that the grid does not hold; they make the last
   * group. Duplicates and letters already on the layout are ignored.
   */
  static of(layout: KeyboardLayout, accentedLetters: readonly string[]): Curriculum {
    const keyGroups = introductionGroups(layout);
    if (keyGroups.length === 0) {
      throw new RangeError(`The layout "${layout.name}" has no letter`);
    }
    const onLayout = new Set(keyGroups.flat());
    const accents = [...new Set(accentedLetters.map((letter) => letter.normalize("NFC")))].filter(
      (letter) => !onLayout.has(letter) && !isBaseLetter(letter),
    );
    return new Curriculum(layout, keyGroups, accents);
  }

  get levelCount(): number {
    return this.lessons.length;
  }

  /** The lesson of a level; a level out of bounds gives the nearest one. */
  lesson(level: number): Lesson {
    const wanted = Number.isNaN(level) ? 1 : Math.trunc(level);
    const bounded = Math.min(Math.max(wanted, 1), this.lessons.length);
    return this.lessons[bounded - 1] as Lesson;
  }
}

/** One curriculum per known layout, sharing the same accented letters. */
export function buildCurricula(accentedLetters: readonly string[]): Readonly<Record<LayoutId, Curriculum>> {
  return Object.freeze({
    qwerty: Curriculum.of(KEYBOARD_LAYOUTS.qwerty, accentedLetters),
    azerty: Curriculum.of(KEYBOARD_LAYOUTS.azerty, accentedLetters),
    ergol: Curriculum.of(KEYBOARD_LAYOUTS.ergol, accentedLetters),
  });
}
