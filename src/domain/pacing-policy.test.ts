import { describe, expect, it } from "vitest";
import { DEFAULT_PACING_CONFIG, PacingPolicy } from "./pacing-policy";
import { Word } from "./word";
import type { WordResult } from "./word-result";

/** Builds a history of back-to-back, correctly typed words, each typed at the given raw WPM. */
function historyAt(wpms: readonly number[], text = "word"): WordResult[] {
  const word = Word.of(text);
  let clock = 0;
  return wpms.map((wpm) => {
    const startedAt = clock;
    clock += ((word.length + 1) / 5 / wpm) * 60_000;
    return { word, typed: text, startedAt, endedAt: clock, correct: true };
  });
}

describe("PacingPolicy", () => {
  const policy = new PacingPolicy();
  const fourLetters = Word.of("chat");

  describe("configuration", () => {
    it("uses the documented defaults", () => {
      expect(policy.config).toEqual({
        windowSize: 5,
        startWpm: 30,
        minWpm: 15,
        maxWpm: 150,
        leadMs: 450,
        pauseWpm: 7,
      });
    });

    it("keeps the default for an override explicitly set to undefined", () => {
      expect(new PacingPolicy({ startWpm: undefined, maxWpm: 120 }).config).toEqual({
        ...DEFAULT_PACING_CONFIG,
        maxWpm: 120,
      });
    });

    it("accepts partial overrides", () => {
      expect(new PacingPolicy({ startWpm: 40 }).config).toEqual({
        ...DEFAULT_PACING_CONFIG,
        startWpm: 40,
      });
    });

    it.each([
      ["a zero window", { windowSize: 0 }],
      ["a fractional window", { windowSize: 2.5 }],
      ["a non-positive min WPM", { minWpm: 0 }],
      ["min WPM above max WPM", { minWpm: 200 }],
      ["start WPM below min WPM", { startWpm: 10 }],
      ["start WPM above max WPM", { startWpm: 151 }],
      ["a negative lead", { leadMs: -1 }],
      ["a non-finite lead", { leadMs: Number.POSITIVE_INFINITY }],
      ["a negative pause WPM", { pauseWpm: -1 }],
      ["a non-finite value", { maxWpm: Number.POSITIVE_INFINITY }],
      ["a NaN value", { startWpm: Number.NaN }],
    ])("rejects %s", (_label, override) => {
      expect(() => new PacingPolicy(override)).toThrow(RangeError);
    });
  });

  describe("rollingWpm", () => {
    it("falls back to the start WPM without history", () => {
      expect(policy.rollingWpm([])).toBe(30);
    });

    it("measures the raw pace of the recent words", () => {
      expect(policy.rollingWpm(historyAt([60, 60, 60]))).toBeCloseTo(60);
    });

    it("ignores correctness: a mistyped word still counts for pace", () => {
      const history = historyAt([60, 60]).map((result) => ({ ...result, typed: "wrod", correct: false }));
      expect(policy.rollingWpm(history)).toBeCloseTo(60);
    });

    it("weights words by duration rather than averaging their WPM", () => {
      // Two 5-char words: 1000 ms at 60 WPM + 2000 ms at 30 WPM = 2 standard words in 3 s = 40 WPM.
      expect(policy.rollingWpm(historyAt([60, 30]))).toBeCloseTo(40);
    });

    it("only considers the last 5 words", () => {
      const history = historyAt([20, 20, 20, 20, 80, 80, 80, 80, 80]);
      expect(policy.rollingWpm(history)).toBeCloseTo(80);
    });

    it("excludes a long pause instead of letting it collapse the pace", () => {
      const history = historyAt([60, 60, 3, 60]);
      expect(policy.rollingWpm(history)).toBeCloseTo(60);
    });

    it("drops long pauses first, then keeps the last 5 remaining words", () => {
      // Keeping the last 5 before filtering would let the 100 WPM word in (≈55.6 WPM).
      const history = historyAt([100, 50, 50, 50, 3, 50, 50]);
      expect(policy.rollingWpm(history)).toBeCloseTo(50);
    });

    it("falls back to the start WPM when every word is a long pause", () => {
      expect(policy.rollingWpm(historyAt([2, 5, 6]))).toBe(30);
    });

    it("treats a zero-duration word as unusable", () => {
      const word = Word.of("word");
      const history: WordResult[] = [{ word, typed: "word", startedAt: 10, endedAt: 10, correct: true }];
      expect(policy.rollingWpm(history)).toBe(30);
    });

    it("is clamped to the minimum WPM", () => {
      expect(policy.rollingWpm(historyAt([9, 10, 8]))).toBe(15);
    });

    it("is clamped to the maximum WPM", () => {
      expect(policy.rollingWpm(historyAt([300, 280, 400]))).toBe(150);
    });
  });

  describe("decide", () => {
    const sixLetters = Word.of("jardin");
    /** A policy whose rolling WPM is exactly `wpm` without history. */
    const at = (wpm: number, leadMs?: number): PacingPolicy =>
      new PacingPolicy({ startWpm: wpm, minWpm: Math.min(15, wpm), maxWpm: Math.max(150, wpm), leadMs });

    it("only decides on a typed-character count: there is no time trigger", () => {
      expect(policy.decide(fourLetters, [])).toEqual({ announceAtTypedCount: 3 });
    });

    it.each([
      // [rolling WPM, word, expected count, why]
      [30, "jardin", 5, "400 ms per character: 2 keystrokes left"],
      [60, "jardin", 4, "200 ms per character: 3 keystrokes left"],
      [100, "jardin", 3, "120 ms per character: 4 keystrokes left"],
      [150, "chat", 1, "80 ms per character: the lead outlasts the word, so the first letter is waited for"],
      [30, "le", 1, "a two-letter word is announced on its first letter"],
      [150, "le", 1, "whatever the pace"],
      [150, "y", 0, "a one-letter word has no letter to wait for"],
    ])("at %d WPM, announces « %s » after %d typed characters (%s)", (wpm, text, expected) => {
      expect(at(wpm).decide(Word.of(text), []).announceAtTypedCount).toBe(expected);
    });

    it("gives the same thresholds from a measured history as from an exact pace", () => {
      expect(policy.decide(sixLetters, historyAt([30, 30, 30])).announceAtTypedCount).toBe(5);
      expect(policy.decide(sixLetters, historyAt([60, 60, 60])).announceAtTypedCount).toBe(4);
      expect(policy.decide(sixLetters, historyAt([100, 100, 100])).announceAtTypedCount).toBe(3);
      expect(policy.decide(fourLetters, historyAt([150, 150, 150])).announceAtTypedCount).toBe(1);
    });

    it("starts from the start WPM without history", () => {
      // 30 WPM = 400 ms per character: 2 keystrokes (the last letter and the space) cover the 450 ms lead.
      expect(policy.decide(sixLetters, []).announceAtTypedCount).toBe(5);
    });

    it("never announces a word of two letters or more before its first keystroke", () => {
      const eager = at(150, 2000);
      for (const text of ["le", "chat", "jardin", "anticonstitutionnellement"]) {
        expect(eager.decide(Word.of(text), []).announceAtTypedCount, text).toBe(1);
      }
    });

    it("is not sped up by a long word validated after a single letter", () => {
      const long = Word.of("anticonstitutionnellement");
      const steady = historyAt([40, 40, 40, 40]);
      const end = steady.at(-1)?.endedAt ?? 0;
      const cutShort: WordResult = { word: long, typed: "a", startedAt: end, endedAt: end + 300, correct: false };
      const history = [...steady, cutShort];
      // 4 × 5 characters in 4 × 1500 ms, then 2 characters (the letter and the space) in 300 ms.
      expect(policy.rollingWpm(history)).toBeCloseTo((22 / 5 / 6300) * 60_000);
      expect(policy.rollingWpm(history)).toBeLessThan(45);
      expect(policy.decide(sixLetters, history)).toEqual(policy.decide(sixLetters, steady));
      expect(policy.decide(sixLetters, history).announceAtTypedCount).toBe(5);
    });

    it("announces earlier in the word when the typist speeds up", () => {
      const slow = policy.decide(sixLetters, historyAt([30, 30, 30]));
      const fast = policy.decide(sixLetters, historyAt([30, 30, 30, 90, 90, 90, 90, 90]));
      expect(fast.announceAtTypedCount).toBeLessThan(slow.announceAtTypedCount);
    });

    it("announces later in the word when the typist slows down", () => {
      const fast = policy.decide(sixLetters, historyAt([90, 90, 90]));
      const slow = policy.decide(sixLetters, historyAt([90, 90, 90, 25, 25, 25]));
      expect(slow.announceAtTypedCount).toBeGreaterThan(fast.announceAtTypedCount);
    });

    it("keeps the same threshold after a long pause", () => {
      const before = policy.decide(sixLetters, historyAt([60, 60, 60]));
      const after = policy.decide(sixLetters, historyAt([60, 60, 60, 1]));
      expect(after).toEqual(before);
    });

    it("never goes below the minimum WPM", () => {
      // At the 15 WPM floor (800 ms per character) the space alone covers the lead.
      const long = Word.of("anticonstitutionnellement");
      expect(policy.decide(long, historyAt([8, 9, 10])).announceAtTypedCount).toBe(long.length - 1);
    });

    it("never goes above the maximum WPM", () => {
      // At the 150 WPM ceiling (80 ms per character) 6 keystrokes are left, whatever the measured pace.
      expect(policy.decide(Word.of("ordinateur"), historyAt([400, 500])).announceAtTypedCount).toBe(5);
    });

    it("applies the configured lead", () => {
      // 60 WPM = 200 ms per character.
      expect(at(60, 1000).decide(sixLetters, []).announceAtTypedCount).toBe(2);
      expect(at(60, 200).decide(sixLetters, []).announceAtTypedCount).toBe(5);
    });

    it("waits for the last-but-one character with a lead of 0", () => {
      expect(at(60, 0).decide(sixLetters, []).announceAtTypedCount).toBe(5);
    });

    it("announces a one-letter word immediately, whatever the history", () => {
      expect(policy.decide(Word.of("à"), [])).toEqual({ announceAtTypedCount: 0 });
      expect(policy.decide(Word.of("y"), historyAt([45, 20, 90]))).toEqual({ announceAtTypedCount: 0 });
    });

    it("always announces before the end of the word, and never later for a faster typist", () => {
      const texts = ["y", "le", "e\u0301te\u0301", "noël", "chat", "garçon", "anticonstitutionnellement"];
      for (const leadMs of [0, 150, 450, 2500]) {
        for (const text of texts) {
          const word = Word.of(text);
          let previous = Number.POSITIVE_INFINITY;
          for (let wpm = 15; wpm <= 150; wpm += 1) {
            const { announceAtTypedCount } = at(wpm, leadMs).decide(word, []);
            const label = `« ${text} » at ${wpm} WPM, lead ${leadMs}`;
            expect(Number.isInteger(announceAtTypedCount), label).toBe(true);
            expect(announceAtTypedCount, label).toBeGreaterThanOrEqual(Math.min(1, word.length - 1));
            expect(announceAtTypedCount, label).toBeLessThanOrEqual(word.length - 1);
            expect(announceAtTypedCount, label).toBeLessThanOrEqual(previous);
            previous = announceAtTypedCount;
          }
        }
      }
    });
  });
});

describe("PacingPolicy.measuredWpm", () => {
  const policy = new PacingPolicy();

  it("is 0 without history", () => {
    expect(policy.measuredWpm([])).toBe(0);
  });

  it("is 0 when every word is a long pause", () => {
    expect(policy.measuredWpm(historyAt([3]))).toBe(0);
    expect(policy.measuredWpm(historyAt([2, 5, 6]))).toBe(0);
  });

  it("is not clamped to the pacing bounds", () => {
    expect(policy.measuredWpm(historyAt([12, 12]))).toBeCloseTo(12);
    expect(policy.measuredWpm(historyAt([300, 300]))).toBeCloseTo(300);
  });

  it("uses the same window as the rolling WPM", () => {
    expect(policy.measuredWpm(historyAt([100, 50, 50, 50, 3, 50, 50]))).toBeCloseTo(50);
    expect(policy.measuredWpm(historyAt([60, 30]))).toBeCloseTo(40);
  });

  it("is what the rolling WPM clamps", () => {
    const history = historyAt([40, 80, 60]);
    expect(policy.rollingWpm(history)).toBeCloseTo(policy.measuredWpm(history));
  });
});
