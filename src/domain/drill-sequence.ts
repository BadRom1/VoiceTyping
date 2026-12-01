import type { Lesson } from "./curriculum";

export const DRILL_MIN_LENGTH = 2;
export const DRILL_MAX_LENGTH = 5;

/** Share of the free positions of a sequence given to the new letters rather than to any unlocked one. */
const FOCUS_SHARE = 0.5;

function pick<T>(items: readonly T[], random: () => number): T {
  return items[Math.min(Math.floor(random() * items.length), items.length - 1)] as T;
}

/**
 * A sequence of letters to type when the unlocked letters make too few real words: 2 to 5
 * unlocked letters, at least one of them new, never the same letter three times in a row.
 * `random` returns numbers in [0, 1); nothing else decides the result.
 */
export function drillSequence(lesson: Lesson, random: () => number): string {
  const { unlocked, focus } = lesson;
  const span = DRILL_MAX_LENGTH - DRILL_MIN_LENGTH + 1;
  // A single letter cannot fill more than two positions without a triple.
  const length = unlocked.length < 2 ? DRILL_MIN_LENGTH : DRILL_MIN_LENGTH + Math.min(Math.floor(random() * span), span - 1);
  // One position is reserved for a new letter, so that the sequence always has one.
  const focusPosition = Math.min(Math.floor(random() * length), length - 1);
  const letters: string[] = [];
  for (let position = 0; position < length; position += 1) {
    const previous = letters[position - 1];
    const tripled = position >= 2 && previous === letters[position - 2] ? previous : undefined;
    const wantsFocus = position === focusPosition || random() < FOCUS_SHARE;
    const fromFocus = focus.filter((letter) => letter !== tripled);
    // When the only new letter was just typed twice, the sequence already has it: any other will do.
    const candidates = wantsFocus && fromFocus.length > 0 ? fromFocus : unlocked.filter((letter) => letter !== tripled);
    letters.push(pick(candidates.length > 0 ? candidates : unlocked, random));
  }
  return letters.join("");
}
