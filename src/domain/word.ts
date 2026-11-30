/** A single word to type: NFC-normalized, non-empty, without whitespace. */
export class Word {
  readonly text: string;
  private readonly chars: readonly string[];

  private constructor(text: string) {
    this.text = text;
    this.chars = Array.from(text);
  }

  static of(text: string): Word {
    const normalized = text.normalize("NFC");
    if (normalized.length === 0) {
      throw new RangeError("A word cannot be empty");
    }
    if (/\s/u.test(normalized)) {
      throw new RangeError(`A word cannot contain whitespace: "${text}"`);
    }
    return new Word(normalized);
  }

  /** Length in Unicode code points. */
  get length(): number {
    return this.chars.length;
  }

  /** The code point at the given position, or undefined when out of bounds. */
  charAt(index: number): string | undefined {
    return this.chars[index];
  }

  matches(typed: string): boolean {
    return typed.normalize("NFC") === this.text;
  }

  toString(): string {
    return this.text;
  }
}
