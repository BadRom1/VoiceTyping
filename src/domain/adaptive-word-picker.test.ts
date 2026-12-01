import { describe, expect, it } from "vitest";
import {
  AdaptiveWordPicker,
  COVERAGE_TARGET,
  COVERAGE_WEIGHT,
  FOCUS_SHARE,
  WEAK_SMOOTHING,
  WEAK_WEIGHT,
  letterTargets,
} from "./adaptive-word-picker";
import { LetterStats, WEAK_LETTER_MIN_ATTEMPTS, type LetterStat } from "./letter-stats";

/** A profile from `letter: [attempts, errors]`. */
function profile(letters: Record<string, readonly [number, number]>): LetterStats {
  const entries: Record<string, LetterStat> = {};
  for (const [letter, [attempts, errors]] of Object.entries(letters)) {
    entries[letter] = { attempts, errors, timedHits: 0, totalMs: 0 };
  }
  return LetterStats.fromSnapshot({ version: 1, letters: entries });
}

/** Every given letter typed often and without a fault, but the overridden ones: nothing else to aim at. */
function covered(letters: string, overrides: Record<string, readonly [number, number]> = {}): LetterStats {
  const all: Record<string, readonly [number, number]> = {};
  for (const letter of letters) {
    all[letter] = [100, 0];
  }
  return profile({ ...all, ...overrides });
}

/** Returns the given values in turn and counts the calls; running out of values is a failure. */
function scripted(values: readonly number[]): (() => number) & { calls: number } {
  const random = Object.assign(
    () => {
      const value = values[random.calls];
      random.calls += 1;
      if (value === undefined) {
        throw new Error(`The scripted generator ran out after ${values.length} values`);
      }
      return value;
    },
    { calls: 0 },
  );
  return random;
}

/** Just under the focus share: the draw is aimed at a letter. */
const AIMED = FOCUS_SHARE - 0.01;
/** At the focus share: the draw is uniform. */
const PLAIN = FOCUS_SHARE;

describe("letterTargets", () => {
  const alphabet = ["a", "b", "c", "é"];

  it("aims at every letter of the alphabet for an empty profile, with the same weight", () => {
    const weight = COVERAGE_WEIGHT * COVERAGE_TARGET;
    expect(letterTargets(LetterStats.empty(), [], alphabet)).toEqual([
      { letter: "a", weight, reason: "unseen" },
      { letter: "b", weight, reason: "unseen" },
      { letter: "c", weight, reason: "unseen" },
      { letter: "é", weight, reason: "unseen" },
    ]);
  });

  it("weighs a letter by what it lacks to reach the coverage target, and drops it once there", () => {
    const stats = profile({ a: [COVERAGE_TARGET, 0], b: [COVERAGE_TARGET - 1, 0], c: [50, 0] });
    expect(letterTargets(stats, [], alphabet)).toEqual([
      { letter: "é", weight: COVERAGE_WEIGHT * COVERAGE_TARGET, reason: "unseen" },
      { letter: "b", weight: COVERAGE_WEIGHT, reason: "unseen" },
    ]);
  });

  it("counts the letters of the pending words as typed, whatever their normalization form", () => {
    const stats = profile({ a: [COVERAGE_TARGET - 1, 0], b: [50, 0], c: [50, 0] });
    expect(letterTargets(stats, ["ba"], alphabet).map((target) => target.letter)).toEqual(["é"]);
    expect(letterTargets(stats, ["é"], alphabet)).toEqual([
      { letter: "a", weight: COVERAGE_WEIGHT, reason: "unseen" },
      { letter: "é", weight: COVERAGE_WEIGHT * (COVERAGE_TARGET - 1), reason: "unseen" },
    ]);
    expect(letterTargets(stats, ["éa", "cé"], alphabet)).toEqual([]);
  });

  it("aims at the letters whose smoothed error rate is above the median, by how much", () => {
    // Smoothed rates: a, b, c at 5 / 110, é at 15 / 100. The median is 5 / 110.
    const stats = profile({ a: [100, 5], b: [100, 5], c: [100, 5], é: [90, 15] });
    const targets = letterTargets(stats, [], alphabet);
    expect(targets).toHaveLength(1);
    expect(targets[0]?.letter).toBe("é");
    expect(targets[0]?.reason).toBe("weak");
    expect(targets[0]?.weight).toBeCloseTo(WEAK_WEIGHT * (15 / (90 + WEAK_SMOOTHING) - 5 / (100 + WEAK_SMOOTHING)), 10);
  });

  it("aims at no letter of a typist who makes as many faults everywhere", () => {
    expect(letterTargets(profile({ a: [100, 5], b: [100, 5], c: [100, 5], é: [100, 5] }), [], alphabet)).toEqual([]);
  });

  it("aims at any letter with faults for a typist who makes none elsewhere", () => {
    const targets = letterTargets(covered("abcé", { b: [30, 2] }), [], alphabet);
    expect(targets).toEqual([{ letter: "b", weight: WEAK_WEIGHT * (2 / (30 + WEAK_SMOOTHING)), reason: "weak" }]);
  });

  it("takes the median over the letters typed often enough, halfway between the two middle ones", () => {
    // Rates of the three judged letters: 0, 0.1 and 0.2: "é" has too few attempts to be judged.
    const stats = profile({ a: [90, 0], b: [90, 10], c: [90, 20], é: [WEAK_LETTER_MIN_ATTEMPTS - 1, 4] });
    const targets = letterTargets(stats, [], alphabet);
    expect(targets.map((target) => target.letter)).toEqual(["c"]);
    expect(targets[0]?.weight).toBeCloseTo(WEAK_WEIGHT * 0.1, 10);
    // With "é" judged too, at 0.2: the median is between 0.1 and 0.2.
    const four = letterTargets(profile({ a: [90, 0], b: [90, 10], c: [90, 20], é: [40, 10] }), [], alphabet);
    expect(four.map((target) => target.letter)).toEqual(["c", "é"]);
    expect(four[0]?.weight).toBeCloseTo(WEAK_WEIGHT * 0.05, 10);
  });

  it("puts the heaviest targets first, whatever their reason, then follows the alphabet", () => {
    // "c" is far above the median, "a" slightly, "b" was typed once, "é" never.
    const stats = profile({ a: [90, 3], b: [1, 0], c: [90, 40], d: [90, 0], e: [90, 0], f: [90, 0] });
    const targets = letterTargets(stats, [], ["a", "b", "c", "d", "e", "é", "f"]);
    expect(targets.map((target) => `${target.letter}:${target.reason}`)).toEqual(["c:weak", "é:unseen", "b:unseen", "a:weak"]);
    expect(targets.map((target) => target.weight)).toEqual([...targets.map((target) => target.weight)].sort((a, b) => b - a));
  });

  it("never aims at a letter outside the alphabet", () => {
    const stats = covered("abcé", { k: [50, 40], w: [1, 0] });
    expect(letterTargets(stats, [], alphabet)).toEqual([]);
    // Nor does such a letter move the median of the others.
    expect(letterTargets(covered("abc", { é: [50, 5], k: [50, 40], w: [50, 40], x: [50, 40] }), [], alphabet)).toHaveLength(1);
  });

  it("weighs a letter never typed like one 10 points of error above the median", () => {
    expect(COVERAGE_WEIGHT * COVERAGE_TARGET).toBeCloseTo(WEAK_WEIGHT * 0.1, 10);
  });
});

describe("AdaptiveWordPicker", () => {
  it("rejects an empty list", () => {
    expect(() => new AdaptiveWordPicker([])).toThrow(RangeError);
  });

  it("always gives the only word of a single-word list", () => {
    const picker = new AdaptiveWordPicker(["seul"]);
    expect(picker.pick(LetterStats.empty(), [], [], () => 0.3)).toBe("seul");
    expect(picker.pick(covered("seul"), [], ["seul", "seul"], () => 0.9)).toBe("seul");
  });

  describe("with nothing to aim at", () => {
    const words = ["un", "deux", "trois", "quatre"];
    const picker = new AdaptiveWordPicker(words);
    const stats = covered("undeuxtroisquatre");

    it("draws uniformly with a single random number, mapped onto the list", () => {
      for (const [value, word] of [[0, "un"], [0.25, "deux"], [0.74, "trois"], [0.99, "quatre"]] as const) {
        const random = scripted([value]);
        expect(picker.pick(stats, [], [], random)).toBe(word);
        expect(random.calls).toBe(1);
      }
    });

    it("stays in range when the generator returns 1", () => {
      expect(picker.pick(stats, [], [], () => 1)).toBe("quatre");
    });

    it("draws uniformly among the words that are not recent", () => {
      const draw = (value: number) => picker.pick(stats, [], ["deux"], scripted([value]));
      expect([draw(0), draw(0.34), draw(0.67), draw(0.99)]).toEqual(["un", "trois", "quatre", "quatre"]);
    });
  });

  describe("with letters to aim at", () => {
    // "z" was never typed and "c" has faults: the only two targets, of weights 2 and 20 × 20 / 50 = 8.
    const words = ["aa", "ab", "ac", "ca", "az", "ba"];
    const picker = new AdaptiveWordPicker(words);
    const stats = covered("ab", { c: [40, 20] });

    it("has these two targets", () => {
      expect(letterTargets(stats, [], ["a", "b", "c", "z"])).toEqual([
        { letter: "c", weight: 8, reason: "weak" },
        { letter: "z", weight: 2, reason: "unseen" },
      ]);
    });

    it("draws uniformly, with a second random number, when the first one is not under the focus share", () => {
      const random = scripted([PLAIN, 0.99]);
      expect(picker.pick(stats, [], [], random)).toBe("ba");
      expect(random.calls).toBe(2);
      expect(picker.pick(stats, [], [], scripted([0.99, 0]))).toBe("aa");
    });

    it("otherwise picks a target in proportion to the weights, then a word holding it uniformly", () => {
      // "c" owns the first 80 % of the wheel, "z" the rest.
      expect(picker.pick(stats, [], [], scripted([AIMED, 0, 0]))).toBe("ac");
      expect(picker.pick(stats, [], [], scripted([AIMED, 0.79, 0.5]))).toBe("ca");
      expect(picker.pick(stats, [], [], scripted([AIMED, 0.81, 0]))).toBe("az");
      expect(picker.pick(stats, [], [], scripted([0, 0.999, 0.999]))).toBe("az");
    });

    it("stays in range when the generator returns 1", () => {
      expect(picker.pick(stats, [], [], () => 1)).toBe("ba");
      expect(picker.pick(stats, [], [], scripted([0, 1, 1]))).toBe("az");
    });

    it("counts the pending words: a letter drawn enough is no longer aimed at", () => {
      const pending = Array.from({ length: COVERAGE_TARGET }, () => "az");
      // "c" is the only target left: the whole wheel is its own.
      expect(picker.pick(stats, pending, [], scripted([AIMED, 0.999, 0]))).toBe("ac");
    });

    it("picks among the words holding the target that are not recent", () => {
      expect(picker.pick(stats, [], ["ac"], scripted([AIMED, 0, 0]))).toBe("ca");
    });

    it("turns to another target when every word holding the first one is recent", () => {
      const random = scripted([AIMED, 0, 0.5, 0]);
      expect(picker.pick(stats, [], ["ac", "ca"], random)).toBe("az");
      expect(random.calls).toBe(4);
    });

    it("falls back on a uniform draw when no target has a word left", () => {
      const random = scripted([AIMED, 0, 0, 0.99]);
      expect(picker.pick(stats, [], ["ac", "ca", "az"], random)).toBe("ba");
      expect(random.calls).toBe(4);
    });

    it("gives the word as the list writes it, and reads the letters in NFC", () => {
      const accented = new AdaptiveWordPicker(["aa", "aé"]);
      expect(accented.pick(covered("a"), [], [], scripted([AIMED, 0, 0]))).toBe("aé");
      expect(accented.pick(covered("aé"), [], [], scripted([0.99]))).toBe("aé");
    });

    it("is not affected by a letter that no word holds", () => {
      const random = scripted([0.99]);
      expect(new AdaptiveWordPicker(["aa", "ab", "bb"]).pick(covered("ab", { k: [10, 9], w: [1, 0] }), [], [], random)).toBe("bb");
      expect(random.calls).toBe(1);
    });
  });

  describe("exclusions", () => {
    const words = ["un", "deux", "trois", "quatre"];
    const picker = new AdaptiveWordPicker(words);
    const stats = covered("undeuxtroisquatre");
    const sweep = (recent: readonly string[], chosen: AdaptiveWordPicker = picker, of: LetterStats = stats) =>
      new Set(Array.from({ length: 50 }, (_unused, step) => chosen.pick(of, [], recent, () => (step + 0.5) / 50)));

    it("never gives a recent word, however old", () => {
      expect(sweep(["trois", "un", "x", "y", "z"])).toEqual(new Set(["deux", "quatre"]));
    });

    it("compares the recent words whatever their normalization form", () => {
      const accented = new AdaptiveWordPicker(["été", "thé", "tes"]);
      expect(sweep(["été"], accented, covered("étehs"))).toEqual(new Set(["thé", "tes"]));
    });

    it("only excludes the very last word when every word is recent", () => {
      expect(sweep(["un", "deux", "trois", "quatre"])).toEqual(new Set(["un", "deux", "trois"]));
    });

    it("never gives the same word twice in a row over a long run, even on a tiny list", () => {
      const small = new AdaptiveWordPicker(["un", "deux"]);
      const recent: string[] = [];
      let state = 7;
      const random = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 2 ** 32;
      };
      for (let draw = 0; draw < 200; draw += 1) {
        const word = small.pick(LetterStats.empty(), [], recent, random);
        expect(word).not.toBe(recent.at(-1));
        recent.push(word);
      }
    });
  });
});
