import { describe, expect, it } from "vitest";
import { Curriculum } from "./curriculum";
import { drillSequence } from "./drill-sequence";
import { KEYBOARD_LAYOUTS, type KeyboardLayout } from "./keyboard-layout";

/** Deterministic generator in [0, 1). */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const azerty = Curriculum.of(KEYBOARD_LAYOUTS.azerty, ["é", "à"]);
const hasTriple = (text: string) => /(.)\1\1/u.test(text);

describe("drillSequence", () => {
  it.each([1, 2, 3, 5, 11, 15])("draws 2 to 5 unlocked letters with a new one at level %d, never three alike in a row", (level) => {
    const lesson = azerty.lesson(level);
    const random = seeded(level);
    const lengths = new Set<number>();
    for (let run = 0; run < 2000; run += 1) {
      const sequence = drillSequence(lesson, random);
      const letters = Array.from(sequence);
      lengths.add(letters.length);
      expect(lesson.allows(sequence)).toBe(true);
      expect(lesson.hasFocus(sequence)).toBe(true);
      expect(hasTriple(sequence)).toBe(false);
    }
    expect([...lengths].sort()).toEqual([2, 3, 4, 5]);
  });

  it("uses every unlocked letter over time", () => {
    const lesson = azerty.lesson(3);
    const random = seeded(7);
    const seen = new Set<string>();
    for (let run = 0; run < 500; run += 1) {
      for (const letter of drillSequence(lesson, random)) {
        seen.add(letter);
      }
    }
    expect([...seen].sort()).toEqual([...lesson.unlocked].sort());
  });

  it("stays valid at the bounds of the random generator", () => {
    const lesson = azerty.lesson(2);
    for (const random of [() => 0, () => 0.999999, () => 0.5]) {
      const sequence = drillSequence(lesson, random);
      expect(Array.from(sequence).length).toBeGreaterThanOrEqual(2);
      expect(Array.from(sequence).length).toBeLessThanOrEqual(5);
      expect(lesson.allows(sequence)).toBe(true);
      expect(lesson.hasFocus(sequence)).toBe(true);
      expect(hasTriple(sequence)).toBe(false);
    }
  });

  it("is determined by the random generator alone", () => {
    const lesson = azerty.lesson(4);
    const draw = (seed: number) => {
      const random = seeded(seed);
      return Array.from({ length: 20 }, () => drillSequence(lesson, random));
    };
    expect(draw(42)).toEqual(draw(42));
    expect(draw(42)).not.toEqual(draw(43));
  });

  it("keeps to two letters when a single letter is unlocked", () => {
    const layout: KeyboardLayout = {
      id: "qwerty",
      name: "Test",
      rows: {
        top: ". . . . . . . . . .".split(" "),
        home: ". . . f . . . . . .".split(" "),
        bottom: ". . . . . . . . . .".split(" "),
      },
    };
    const lesson = Curriculum.of(layout, []).lesson(1);
    const random = seeded(3);
    for (let run = 0; run < 50; run += 1) {
      expect(drillSequence(lesson, random)).toBe("ff");
    }
  });
});
