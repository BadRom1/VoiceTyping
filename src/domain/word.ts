export interface WordOptions {
  /** False for a sequence of letters, which is shown without being dictated. True by default. */
  readonly spoken?: boolean;
}

/** A single word to type: NFC-normalized, non-empty, without whitespace. */
export class Word {
  readonly text: string;
  /** Whether the voice says it. A sequence of letters of the first learning levels is only shown. */
  readonly spoken: boolean;
  private readonly chars: readonly string[];

  private constructor(text: string, spoken: boolean) {
    this.text = text;
    this.spoken = spoken;
    this.chars = Array.from(text);
  }

  static of(text: string, { spoken = true }: WordOptions = {}): Word {
    const normalized = text.normalize("NFC");
    if (normalized.length === 0) {
      throw new RangeError("A word cannot be empty");
    }
    if (/\s/u.test(normalized)) {
      throw new RangeError(`A word cannot contain whitespace: "${text}"`);
    }
    return new Word(normalized, spoken);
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
