import { describe, expect, it } from "vitest";
import type { Keystroke } from "./keystroke";
import {
  GOOD_LETTER_ACCURACY,
  LETTER_STATS_VERSION,
  LetterStats,
  MAX_TIMED_GAP_MS,
  WEAK_LETTER_MIN_ATTEMPTS,
  isWeakLetter,
} from "./letter-stats";
import { TypingSession } from "./typing-session";
import { Word } from "./word";

function key(expected: string | undefined, typed: string, sincePreviousMs?: number): Keystroke {
  return { expected, typed, correct: expected === typed, aligned: true, at: 0, sincePreviousMs };
}

/** The keystrokes of a one-word session where `typed` is entered for `word`, 100 ms apart. */
function keystrokesOf(word: string, typed: string): readonly Keystroke[] {
  const session = TypingSession.start(Word.of(word), 1);
  Array.from(typed).forEach((char, index) => {
    if (char === "\b") {
      session.backspace(index * 100);
    } else {
      session.type(char, index * 100);
    }
  });
  return session.keystrokes;
}

describe("LetterStats", () => {
  describe("empty", () => {
    it("knows no letter", () => {
      const stats = LetterStats.empty();
      expect(stats.letters()).toEqual([]);
      expect(stats.get("a")).toBeUndefined();
      expect(stats.averageMs("a")).toBeUndefined();
    });

    it("gives an unseen letter a full accuracy, like a session without keystrokes", () => {
      expect(LetterStats.empty().accuracy("a")).toBe(1);
    });
  });

  describe("fromKeystrokes", () => {
    it("counts attempts and errors per expected letter", () => {
      const stats = LetterStats.fromKeystrokes([key("a", "a"), key("a", "q"), key("a", "a"), key("b", "n")]);
      expect(stats.get("a")).toEqual({ attempts: 3, errors: 1, timedHits: 0, totalMs: 0 });
      expect(stats.get("b")).toEqual({ attempts: 1, errors: 1, timedHits: 0, totalMs: 0 });
      expect(stats.accuracy("a")).toBeCloseTo(2 / 3);
      expect(stats.accuracy("b")).toBe(0);
    });

    it("charges an error to the letter that was expected, not to the one typed", () => {
      const stats = LetterStats.fromKeystrokes([key("e", "r")]);
      expect(stats.get("e")?.errors).toBe(1);
      expect(stats.get("r")).toBeUndefined();
    });

    it("keeps accented letters apart from their base letter", () => {
      const stats = LetterStats.fromKeystrokes([key("é", "é"), key("e", "e"), key("é", "e")]);
      expect(stats.get("é")).toMatchObject({ attempts: 2, errors: 1 });
      expect(stats.get("e")).toMatchObject({ attempts: 1, errors: 0 });
    });

    it("ignores the characters typed beyond the word", () => {
      const stats = LetterStats.fromKeystrokes([key("a", "a"), key(undefined, "x")]);
      expect(stats.letters()).toEqual(["a"]);
    });

    it("averages the time of the correct, timed keystrokes", () => {
      const stats = LetterStats.fromKeystrokes([key("a", "a", 100), key("a", "a", 300), key("a", "a")]);
      expect(stats.get("a")).toEqual({ attempts: 3, errors: 0, timedHits: 2, totalMs: 400 });
      expect(stats.averageMs("a")).toBe(200);
    });

    it("leaves wrong keystrokes out of the speed", () => {
      const stats = LetterStats.fromKeystrokes([key("a", "q", 100), key("a", "a", 300)]);
      expect(stats.get("a")).toMatchObject({ timedHits: 1, totalMs: 300 });
    });

    it("leaves a pause out of the speed, the limit itself still counting", () => {
      expect(MAX_TIMED_GAP_MS).toBe(2000);
      const stats = LetterStats.fromKeystrokes([key("a", "a", 2000), key("a", "a", 2001), key("a", "a", 60_000)]);
      expect(stats.get("a")).toEqual({ attempts: 3, errors: 0, timedHits: 1, totalMs: 2000 });
    });

    it("has no average time without any timed keystroke", () => {
      expect(LetterStats.fromKeystrokes([key("a", "a"), key("a", "a", 5000)]).averageMs("a")).toBeUndefined();
    });

    it("lists the letters in French alphabetical order", () => {
      const stats = LetterStats.fromKeystrokes(["z", "é", "a", "f", "e", "à"].map((letter) => key(letter, letter)));
      expect(stats.letters()).toEqual(["a", "à", "e", "é", "f", "z"]);
    });
  });

  describe("misaligned keystrokes", () => {
    it("ignores a keystroke that is not aligned: no attempt, no error, no time", () => {
      const stats = LetterStats.fromKeystrokes([key("a", "a", 100), { ...key("b", "x", 100), aligned: false }, { ...key("c", "c", 100), aligned: false }]);
      expect(stats.letters()).toEqual(["a"]);
    });

    it("charges an omitted letter only, not the shifted ones that follow", () => {
      const stats = LetterStats.fromKeystrokes(keystrokesOf("bonjour", "bnjour"));
      expect(stats.letters()).toEqual(["b", "o"]);
      expect(stats.get("b")).toMatchObject({ attempts: 1, errors: 0 });
      expect(stats.get("o")).toMatchObject({ attempts: 1, errors: 1 });
    });

    it("charges the letter in front of an inserted character only", () => {
      const stats = LetterStats.fromKeystrokes(keystrokesOf("bonjour", "bxonjour"));
      expect(stats.letters()).toEqual(["b", "o"]);
      expect(stats.get("o")).toMatchObject({ attempts: 1, errors: 1 });
    });

    it("counts again once the mistake has been erased", () => {
      const stats = LetterStats.fromKeystrokes(keystrokesOf("bonjour", "bnj\b\bonjour"));
      expect(stats.letters()).toEqual(["b", "j", "n", "o", "r", "u"]);
      expect(stats.get("o")).toMatchObject({ attempts: 3, errors: 1 });
      expect(stats.get("n")).toMatchObject({ attempts: 1, errors: 0 });
      expect(stats.get("j")).toMatchObject({ attempts: 1, errors: 0 });
    });

    it("leaves the accuracy of the session as it was", () => {
      const session = TypingSession.start(Word.of("bonjour"), 1);
      for (const char of "bnjour") {
        session.type(char, 0);
      }
      // Position by position, only the « b » matches: the session accuracy keeps counting that way.
      expect(session.totalKeystrokes).toBe(6);
      expect(session.correctKeystrokes).toBe(1);
    });
  });

  describe("merge", () => {
    const first = LetterStats.fromKeystrokes([key("a", "a", 100), key("b", "x")]);
    const second = LetterStats.fromKeystrokes([key("a", "q"), key("a", "a", 300), key("c", "c", 50)]);

    it("adds up the counters of both sides", () => {
      const merged = first.merge(second);
      expect(merged.get("a")).toEqual({ attempts: 3, errors: 1, timedHits: 2, totalMs: 400 });
      expect(merged.get("b")).toEqual({ attempts: 1, errors: 1, timedHits: 0, totalMs: 0 });
      expect(merged.get("c")).toEqual({ attempts: 1, errors: 0, timedHits: 1, totalMs: 50 });
    });

    it("leaves both operands untouched", () => {
      first.merge(second);
      expect(first.get("a")).toEqual({ attempts: 1, errors: 0, timedHits: 1, totalMs: 100 });
      expect(second.letters()).toEqual(["a", "c"]);
    });

    it("has the empty stats as neutral element", () => {
      expect(first.merge(LetterStats.empty()).toSnapshot()).toEqual(first.toSnapshot());
      expect(LetterStats.empty().merge(first).toSnapshot()).toEqual(first.toSnapshot());
    });

    it("is commutative", () => {
      expect(first.merge(second).toSnapshot()).toEqual(second.merge(first).toSnapshot());
    });
  });

  describe("immutability", () => {
    it("does not let a returned entry alter the stats", () => {
      const stats = LetterStats.fromKeystrokes([key("a", "a")]);
      expect(() => {
        (stats.get("a") as { attempts: number }).attempts = 99;
      }).toThrow(TypeError);
      expect(stats.get("a")?.attempts).toBe(1);
    });

    it("does not let a returned list alter the stats", () => {
      const stats = LetterStats.fromKeystrokes([key("a", "a")]);
      stats.letters().push("z");
      expect(stats.letters()).toEqual(["a"]);
    });
  });

  describe("snapshot", () => {
    const stats = LetterStats.fromKeystrokes([key("a", "a", 100), key("é", "e"), key("a", "q")]);

    it("is a plain, versioned JSON object", () => {
      expect(LETTER_STATS_VERSION).toBe(1);
      expect(stats.toSnapshot()).toEqual({
        version: 1,
        letters: {
          a: { attempts: 2, errors: 1, timedHits: 1, totalMs: 100 },
          é: { attempts: 1, errors: 1, timedHits: 0, totalMs: 0 },
        },
      });
    });

    it("survives a JSON round trip", () => {
      const restored = LetterStats.fromSnapshot(JSON.parse(JSON.stringify(stats.toSnapshot())));
      expect(restored.toSnapshot()).toEqual(stats.toSnapshot());
      expect(restored.averageMs("a")).toBe(100);
    });

    it("round-trips the empty stats", () => {
      expect(LetterStats.fromSnapshot(LetterStats.empty().toSnapshot()).letters()).toEqual([]);
    });

    const entry = { attempts: 2, errors: 1, timedHits: 1, totalMs: 100 };
    it.each([
      ["undefined", undefined],
      ["null", null],
      ["a string", "{}"],
      ["a number", 42],
      ["an array", []],
      ["an object without version", { letters: { a: entry } }],
      ["another version", { version: 2, letters: { a: entry } }],
      ["a version given as a string", { version: "1", letters: { a: entry } }],
      ["missing letters", { version: 1 }],
      ["letters given as an array", { version: 1, letters: [entry] }],
      ["null letters", { version: 1, letters: null }],
      ["a null entry", { version: 1, letters: { a: null } }],
      ["a key longer than one character", { version: 1, letters: { ab: entry } }],
      ["an empty key", { version: 1, letters: { "": entry } }],
      ["a key that is not NFC", { version: 1, letters: { "e\u0301": entry } }],
      ["a missing counter", { version: 1, letters: { a: { attempts: 2, errors: 1, timedHits: 1 } } }],
      ["a counter given as a string", { version: 1, letters: { a: { ...entry, attempts: "2" } } }],
      ["a negative counter", { version: 1, letters: { a: { ...entry, errors: -1 } } }],
      ["a fractional counter", { version: 1, letters: { a: { ...entry, attempts: 2.5 } } }],
      ["a NaN duration", { version: 1, letters: { a: { ...entry, totalMs: Number.NaN } } }],
      ["an infinite duration", { version: 1, letters: { a: { ...entry, totalMs: Number.POSITIVE_INFINITY } } }],
      ["a negative duration", { version: 1, letters: { a: { ...entry, totalMs: -5 } } }],
      ["more errors than attempts", { version: 1, letters: { a: { ...entry, errors: 3 } } }],
      ["more timed hits than correct attempts", { version: 1, letters: { a: { ...entry, timedHits: 2 } } }],
      ["a letter without any attempt", { version: 1, letters: { a: { attempts: 0, errors: 0, timedHits: 0, totalMs: 0 } } }],
    ])("falls back to empty stats, without throwing, on %s", (_label, data) => {
      expect(LetterStats.fromSnapshot(data).letters()).toEqual([]);
    });

    it("drops the invalid entries and keeps the others", () => {
      const restored = LetterStats.fromSnapshot({
        version: 1,
        letters: {
          a: entry,
          b: { ...entry, errors: -1 },
          cd: entry,
          e: null,
          f: { ...entry, timedHits: 9 },
          z: { attempts: 5, errors: 0, timedHits: 0, totalMs: 0 },
        },
      });
      expect(restored.letters()).toEqual(["a", "z"]);
      expect(restored.get("a")).toEqual(entry);
    });

    it("does not throw on an object whose properties throw", () => {
      const hostile = new Proxy(
        {},
        {
          get() {
            throw new Error("boom");
          },
        },
      );
      expect(LetterStats.fromSnapshot(hostile).letters()).toEqual([]);
    });
  });
});

describe("isWeakLetter", () => {
  const stats = (attempts: number, errors: number) =>
    LetterStats.fromSnapshot({ version: 1, letters: { e: { attempts, errors, timedHits: 0, totalMs: 0 } } });

  it("is true from the minimum of attempts on, below the good accuracy", () => {
    expect(isWeakLetter(stats(WEAK_LETTER_MIN_ATTEMPTS, 1), "e")).toBe(true);
    expect(isWeakLetter(stats(100, 6), "e")).toBe(true);
  });

  it("is false below the minimum of attempts, whatever the accuracy", () => {
    expect(isWeakLetter(stats(WEAK_LETTER_MIN_ATTEMPTS - 1, 4), "e")).toBe(false);
  });

  it("is false at the good accuracy and above", () => {
    expect(GOOD_LETTER_ACCURACY).toBe(0.95);
    expect(isWeakLetter(stats(100, 5), "e")).toBe(false);
    expect(isWeakLetter(stats(100, 0), "e")).toBe(false);
  });

  it("is false for a letter never typed", () => {
    expect(isWeakLetter(LetterStats.empty(), "e")).toBe(false);
  });
});

describe("totalAttempts", () => {
  it("is 0 for empty stats", () => {
    expect(LetterStats.empty().totalAttempts()).toBe(0);
  });

  it("sums the attempts of every letter", () => {
    const stat = (attempts: number) => ({ attempts, errors: 0, timedHits: 0, totalMs: 0 });
    expect(LetterStats.fromSnapshot({ version: 1, letters: { e: stat(3), é: stat(4), k: stat(1) } }).totalAttempts()).toBe(8);
  });
});
