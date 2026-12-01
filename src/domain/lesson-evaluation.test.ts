import { describe, expect, it } from "vitest";
import { Curriculum } from "./curriculum";
import { KEYBOARD_LAYOUTS } from "./keyboard-layout";
import { LESSON_MIN_ATTEMPTS, LESSON_PASS_ACCURACY, evaluateLesson } from "./lesson-evaluation";
import { LetterStats } from "./letter-stats";

const azerty = Curriculum.of(KEYBOARD_LAYOUTS.azerty, ["é", "è", "à"]);

/** Stats where each letter has `attempts` tries, `errors` of them wrong. */
function stats(letters: Record<string, [attempts: number, errors: number]>): LetterStats {
  return LetterStats.fromSnapshot({
    version: 1,
    letters: Object.fromEntries(
      Object.entries(letters).map(([letter, [attempts, errors]]) => [letter, { attempts, errors, timedHits: 0, totalMs: 0 }]),
    ),
  });
}

describe("evaluateLesson", () => {
  const lesson = azerty.lesson(2);
  const PASSED = { passed: true, accuracyReached: true, blocking: [] };

  it("asks 90 % of accuracy and 5 attempts", () => {
    expect(evaluateLesson(lesson, stats({ d: [10, 0], k: [10, 0] }), LESSON_PASS_ACCURACY).passed).toBe(true);
    expect(evaluateLesson(lesson, stats({ d: [10, 0], k: [10, 0] }), 0.8999).passed).toBe(false);
    expect(evaluateLesson(lesson, stats({ d: [10, 0], k: [LESSON_MIN_ATTEMPTS, 0] }), 1).passed).toBe(true);
    expect(evaluateLesson(lesson, stats({ d: [10, 0], k: [LESSON_MIN_ATTEMPTS - 1, 0] }), 1).passed).toBe(false);
  });

  it("passes when the session and each new letter are accurate enough, with enough attempts", () => {
    expect(evaluateLesson(lesson, stats({ d: [10, 1], k: [5, 0], f: [3, 3] }), 0.9)).toEqual(PASSED);
  });

  it("forgives one slip on a new letter, however few its attempts", () => {
    expect(evaluateLesson(lesson, stats({ d: [8, 1], k: [5, 1] }), 0.9)).toEqual(PASSED);
  });

  it("is blocked by two slips on a new letter below 90 %", () => {
    expect(evaluateLesson(lesson, stats({ d: [8, 2], k: [10, 0] }), 0.95)).toEqual({
      passed: false,
      accuracyReached: true,
      blocking: [{ letter: "d", accuracy: 0.75, attempts: 8, reason: "accuracy" }],
    });
  });

  it("accepts several slips on a new letter that keeps 90 %", () => {
    expect(evaluateLesson(lesson, stats({ d: [30, 3], k: [20, 2] }), 0.9)).toEqual(PASSED);
    expect(evaluateLesson(lesson, stats({ d: [30, 4], k: [20, 2] }), 0.9).blocking.map((entry) => entry.letter)).toEqual(["d"]);
  });

  it("fails on the session accuracy alone", () => {
    expect(evaluateLesson(lesson, stats({ d: [10, 0], k: [10, 0] }), 0.899)).toEqual({
      passed: false,
      accuracyReached: false,
      blocking: [],
    });
  });

  it("is blocked by a new letter with too few attempts, even a flawless one", () => {
    expect(evaluateLesson(lesson, stats({ d: [10, 0], k: [4, 0] }), 1).blocking).toEqual([
      { letter: "k", accuracy: 1, attempts: 4, reason: "attempts" },
    ]);
  });

  it("is blocked by a new letter that never appeared", () => {
    const evaluation = evaluateLesson(lesson, stats({ d: [10, 0] }), 1);
    expect(evaluation.passed).toBe(false);
    expect(evaluation.blocking).toEqual([{ letter: "k", accuracy: 1, attempts: 0, reason: "attempts" }]);
  });

  it("reports too few attempts before a poor accuracy, and the letters in the order of the lesson", () => {
    expect(evaluateLesson(lesson, stats({ k: [10, 5], d: [2, 2] }), 1).blocking).toEqual([
      { letter: "d", accuracy: 0, attempts: 2, reason: "attempts" },
      { letter: "k", accuracy: 0.5, attempts: 10, reason: "accuracy" },
    ]);
  });

  it("only looks at the new letters", () => {
    expect(evaluateLesson(lesson, stats({ d: [5, 0], k: [5, 0], f: [10, 10], j: [1, 1] }), 0.9).passed).toBe(true);
  });

  it("can be passed at the last level too", () => {
    const plain = Curriculum.of(KEYBOARD_LAYOUTS.azerty, []);
    expect(evaluateLesson(plain.lesson(15), stats({ b: [5, 0], n: [5, 0] }), 1).passed).toBe(true);
  });

  describe("on the accents level", () => {
    const accents = azerty.lesson(16);

    it("does not ask every accented letter to appear", () => {
      expect(evaluateLesson(accents, stats({ é: [5, 0], e: [20, 10] }), 0.9)).toEqual(PASSED);
    });

    it("has no minimum per letter, only over the group", () => {
      expect(evaluateLesson(accents, stats({ é: [2, 0], è: [2, 0], à: [1, 0] }), 1).passed).toBe(true);
    });

    it("is not blocked by an accented letter seen once and missed", () => {
      expect(evaluateLesson(accents, stats({ é: [10, 0], à: [1, 1] }), 0.95)).toEqual(PASSED);
    });

    it("fails with fewer attempts on the whole group than the minimum, and says how many", () => {
      expect(evaluateLesson(accents, stats({ é: [2, 0], è: [2, 0] }), 1)).toEqual({
        passed: false,
        accuracyReached: true,
        blocking: [],
        groupAttempts: 4,
      });
      expect(evaluateLesson(accents, LetterStats.empty(), 1).groupAttempts).toBe(0);
    });

    it("is blocked by the accented letters missed twice below 90 %", () => {
      expect(evaluateLesson(accents, stats({ é: [10, 0], è: [3, 2], à: [20, 2] }), 1)).toEqual({
        passed: false,
        accuracyReached: true,
        blocking: [{ letter: "è", accuracy: 1 / 3, attempts: 3, reason: "accuracy" }],
      });
    });

    it("still needs the session accuracy", () => {
      expect(evaluateLesson(accents, stats({ é: [10, 0] }), 0.5).passed).toBe(false);
    });
  });
});
