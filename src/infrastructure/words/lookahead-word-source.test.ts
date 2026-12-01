import { describe, expect, it } from "vitest";
import type { WordSourcePort } from "../../application";
import { LookaheadWordSource } from "./lookahead-word-source";

function counting(): WordSourcePort & { drawn: number } {
  return {
    drawn: 0,
    next() {
      this.drawn += 1;
      return `mot${this.drawn}`;
    },
  };
}

describe("LookaheadWordSource", () => {
  it("buffers three words ahead as soon as it is built", () => {
    const inner = counting();
    const buffered: string[] = [];
    new LookaheadWordSource(inner, (word) => buffered.push(word));
    expect(buffered).toEqual(["mot1", "mot2", "mot3"]);
    expect(inner.drawn).toBe(3);
  });

  it("returns the words in the order of the inner source", () => {
    const source = new LookaheadWordSource(counting(), () => {});
    expect([source.next(), source.next(), source.next(), source.next()]).toEqual(["mot1", "mot2", "mot3", "mot4"]);
  });

  it("reports each word entering the buffer exactly once", () => {
    const buffered: string[] = [];
    const source = new LookaheadWordSource(counting(), (word) => buffered.push(word));
    source.next();
    expect(buffered).toEqual(["mot1", "mot2", "mot3", "mot4"]);
    source.next();
    expect(buffered).toEqual(["mot1", "mot2", "mot3", "mot4", "mot5"]);
  });

  it("accepts another buffer size", () => {
    const buffered: string[] = [];
    const source = new LookaheadWordSource(counting(), (word) => buffered.push(word), 1);
    expect(buffered).toEqual(["mot1"]);
    expect(source.next()).toBe("mot1");
    expect(buffered).toEqual(["mot1", "mot2"]);
  });

  it("rejects a buffer size that is not a positive integer", () => {
    expect(() => new LookaheadWordSource(counting(), () => {}, 0)).toThrow(RangeError);
    expect(() => new LookaheadWordSource(counting(), () => {}, 1.5)).toThrow(RangeError);
  });
});
