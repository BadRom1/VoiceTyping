import type { LessonWordSourcePort } from "../../application";
import { LessonWordPicker, type Lesson, type LessonItem } from "../../domain";

export interface LessonWordSourceOptions {
  /** Numbers in [0, 1); `Math.random` by default. */
  readonly random?: () => number;
  /** Called with each drawn item that is dictated, so that its clip can be preloaded. */
  readonly onDrawn?: (word: string) => void;
}

/**
 * Draws what a lesson is practised on from a word list. What to draw is decided by the domain
 * (`LessonWordPicker`); this adapter only brings the randomness, remembers the previous draw so
 * that it is not repeated, and reports the words to preload.
 */
export class LessonWordSource implements LessonWordSourcePort {
  private readonly picker: LessonWordPicker;
  private readonly random: () => number;
  private readonly onDrawn: (word: string) => void;
  private last: string | undefined = undefined;

  constructor(words: readonly string[], { random = Math.random, onDrawn = () => {} }: LessonWordSourceOptions = {}) {
    this.picker = new LessonWordPicker(words);
    this.random = random;
    this.onDrawn = onDrawn;
  }

  next(lesson: Lesson): LessonItem {
    const item = this.picker.pick(lesson, this.random, this.last);
    this.last = item.text;
    if (item.spoken) {
      this.onDrawn(item.text);
    }
    return item;
  }
}
