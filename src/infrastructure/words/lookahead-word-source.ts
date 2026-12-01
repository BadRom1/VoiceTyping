import type { WordSourcePort } from "../../application";

export const DEFAULT_LOOKAHEAD = 3;

/**
 * Keeps a few words drawn ahead from the inner source and reports each of them as it enters the
 * buffer, so that its audio clip can be preloaded before the word is announced.
 */
export class LookaheadWordSource implements WordSourcePort {
  private readonly inner: WordSourcePort;
  private readonly onBuffered: (word: string) => void;
  private readonly size: number;
  private readonly buffer: string[] = [];

  constructor(inner: WordSourcePort, onBuffered: (word: string) => void, size: number = DEFAULT_LOOKAHEAD) {
    if (!Number.isInteger(size) || size < 1) {
      throw new RangeError(`The lookahead size must be a positive integer, got ${size}`);
    }
    this.inner = inner;
    this.onBuffered = onBuffered;
    this.size = size;
    this.fill();
  }

  next(): string {
    this.fill();
    const word = this.buffer.shift() as string;
    this.fill();
    return word;
  }

  private fill(): void {
    while (this.buffer.length < this.size) {
      const word = this.inner.next();
      this.buffer.push(word);
      this.onBuffered(word);
    }
  }
}
