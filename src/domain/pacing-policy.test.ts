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
        announceRatio: 0.4,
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
      ["a negative announce ratio", { announceRatio: -0.1 }],
      ["an announce ratio of 1 or more", { announceRatio: 1 }],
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
    it("starts from the start WPM without history", () => {
      // 4 letters + space = 1 standard word; at 30 WPM that is 2000 ms, announced at 40 % of it.
      expect(policy.decide(fourLetters, [])).toEqual({
        announceAfterMs: 800,
        announceAtTypedCount: 3,
      });
    });

    it("announces earlier when the typist speeds up", () => {
      const slow = policy.decide(fourLetters, historyAt([30, 30, 30]));
      const fast = policy.decide(fourLetters, historyAt([30, 30, 30, 90, 90, 90]));
      expect(slow.announceAfterMs).toBeCloseTo(800);
      expect(fast.announceAfterMs).toBeLessThan(slow.announceAfterMs);
    });

    it("announces later when the typist slows down", () => {
      const fast = policy.decide(fourLetters, historyAt([90, 90, 90]));
      const slow = policy.decide(fourLetters, historyAt([90, 90, 90, 25, 25, 25]));
      expect(slow.announceAfterMs).toBeGreaterThan(fast.announceAfterMs);
    });

    it("keeps the same delay after a long pause", () => {
      const before = policy.decide(fourLetters, historyAt([60, 60, 60]));
      const after = policy.decide(fourLetters, historyAt([60, 60, 60, 1]));
      expect(after.announceAfterMs).toBeCloseTo(before.announceAfterMs);
    });

    it("never waits longer than the minimum WPM allows", () => {
      // At the 15 WPM floor a 5-char word lasts 4000 ms.
      expect(policy.decide(fourLetters, historyAt([8, 9, 10])).announceAfterMs).toBeCloseTo(1600);
    });

    it("never announces sooner than the maximum WPM allows", () => {
      // At the 150 WPM ceiling a 5-char word lasts 400 ms.
      expect(policy.decide(fourLetters, historyAt([400, 500])).announceAfterMs).toBeCloseTo(160);
    });

    it("scales the delay with the length of the current word", () => {
      const short = policy.decide(Word.of("le"), []);
      const long = policy.decide(Word.of("anticonstitutionnellement"), []);
      expect(long.announceAfterMs).toBeGreaterThan(short.announceAfterMs);
    });

    it("applies the configured announce ratio", () => {
      const eager = new PacingPolicy({ announceRatio: 0.1 });
      expect(eager.decide(fourLetters, []).announceAfterMs).toBeCloseTo(200);
    });

    it("announces a one-letter word immediately", () => {
      expect(policy.decide(Word.of("à"), [])).toEqual({ announceAfterMs: 0, announceAtTypedCount: 0 });
    });

    it("announces a one-letter word immediately whatever the history", () => {
      expect(policy.decide(Word.of("y"), historyAt([45, 20, 90]))).toEqual({
        announceAfterMs: 0,
        announceAtTypedCount: 0,
      });
    });

    it.each(["y", "à", "le", "e\u0301te\u0301", "noël", "chat", "garçon", "anticonstitutionnellement"])(
      "sets the typed-count guard before the end of « %s »",
      (text) => {
        const word = Word.of(text);
        const { announceAtTypedCount } = policy.decide(word, historyAt([45, 45]));
        expect(announceAtTypedCount).toBe(word.length - 1);
      },
    );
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
