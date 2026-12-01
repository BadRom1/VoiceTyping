import { describe, expect, it } from "vitest";
import { RandomWordSource } from "./random-word-source";

/** Returns the given values in turn, then keeps returning the last one. */
function scripted(values: number[]): () => number {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)] ?? 0;
}

describe("RandomWordSource", () => {
  const words = ["un", "deux", "trois", "quatre"];

  it("maps the random value onto the list", () => {
    const source = new RandomWordSource(words, scripted([0, 0.99]));
    expect(source.next()).toBe("un");
    expect(source.next()).toBe("quatre");
  });

  it("never returns the same word twice in a row", () => {
    const source = new RandomWordSource(words, () => 0);
    const drawn = Array.from({ length: 6 }, () => source.next());
    expect(drawn).toEqual(["un", "deux", "un", "deux", "un", "deux"]);
  });

  it("draws the following word among all the other ones", () => {
    // After "trois" (index 2), the three remaining candidates are un, deux, quatre.
    const draw = (value: number) => {
      const source = new RandomWordSource(words, scripted([0.5, value]));
      expect(source.next()).toBe("trois");
      return source.next();
    };
    expect(draw(0)).toBe("un");
    expect(draw(0.34)).toBe("deux");
    expect(draw(0.67)).toBe("quatre");
    expect(draw(0.999999)).toBe("quatre");
  });

  it("has no immediate repetition over a long random run", () => {
    const source = new RandomWordSource(words);
    let previous = source.next();
    for (let draw = 0; draw < 500; draw += 1) {
      const word = source.next();
      expect(word).not.toBe(previous);
      previous = word;
    }
  });

  it("stays in range when the generator returns 1", () => {
    const source = new RandomWordSource(words, () => 1);
    expect(words).toContain(source.next());
    expect(words).toContain(source.next());
  });

  it("repeats the only word of a single-word list", () => {
    const source = new RandomWordSource(["seul"]);
    expect([source.next(), source.next()]).toEqual(["seul", "seul"]);
  });

  it("rejects an empty list", () => {
    expect(() => new RandomWordSource([])).toThrow(RangeError);
  });
});
