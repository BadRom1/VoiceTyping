import type { WordSourcePort } from "../../application";

/** Draws words at random from a fixed list, never the same word twice in a row. */
export class RandomWordSource implements WordSourcePort {
  private readonly words: readonly string[];
  private readonly random: () => number;
  private lastIndex: number | undefined = undefined;

  constructor(words: readonly string[], random: () => number = Math.random) {
    if (words.length === 0) {
      throw new RangeError("The word list cannot be empty");
    }
    this.words = words;
    this.random = random;
  }

  next(): string {
    const index = this.draw();
    this.lastIndex = index;
    return this.words[index] as string;
  }

  private draw(): number {
    const count = this.words.length;
    if (this.lastIndex === undefined || count === 1) {
      return this.pick(count);
    }
    // Draw among the other words, then skip over the previous one.
    const index = this.pick(count - 1);
    return index >= this.lastIndex ? index + 1 : index;
  }

  private pick(count: number): number {
    return Math.min(Math.floor(this.random() * count), count - 1);
  }
}
