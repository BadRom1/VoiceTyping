import { describe, expect, it } from "vitest";
import { Curriculum, type Lesson } from "./curriculum";
import { KEYBOARD_LAYOUTS } from "./keyboard-layout";
import { LessonWordPicker, MIN_REAL_WORDS, type LessonItem } from "./lesson-word-picker";

/** Deterministic generator in [0, 1). */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const azerty = Curriculum.of(KEYBOARD_LAYOUTS.azerty, ["é"]);
/** f j d k s l q m: the letters of AZERTY level 4, whose new letters are q and m. */
const LEVEL_4 = azerty.lesson(4);
/** 12 words without a new letter, 4 with one. */
const SIXTEEN = ["dfj", "sdf", "jkl", "lsd", "fdk", "kjf", "sld", "dsl", "ffk", "jjd", "ksl", "lfj", "mds", "qsd", "smk", "lqf"];

/** Successive picks, each one told the previous. */
function draws(picker: LessonWordPicker, lesson: Lesson, count: number, random: () => number): LessonItem[] {
  const items: LessonItem[] = [];
  for (let index = 0; index < count; index += 1) {
    items.push(picker.pick(lesson, random, items.at(-1)?.text));
  }
  return items;
}

const texts = (items: readonly LessonItem[]) => items.map((item) => item.text);
const repeats = (items: readonly LessonItem[]) => items.some((item, index) => item.text === items[index - 1]?.text);

describe("LessonWordPicker", () => {
  it("rejects an empty word list", () => {
    expect(() => new LessonWordPicker([])).toThrow(RangeError);
  });

  describe("with at least 15 allowed words", () => {
    it("only picks real, allowed words, all of them spoken", () => {
      const picker = new LessonWordPicker([...SIXTEEN, "chat", "été", "le"]);
      const picked = draws(picker, LEVEL_4, 500, seeded(1));
      expect(picked.every((item) => SIXTEEN.includes(item.text) && item.spoken)).toBe(true);
      expect(new Set(texts(picked)).size).toBe(16);
    });

    it("aims about 70 % of the picks at the new letters", () => {
      const picked = texts(draws(new LessonWordPicker(SIXTEEN), LEVEL_4, 4000, seeded(2)));
      const share = picked.filter((word) => LEVEL_4.hasFocus(word)).length / picked.length;
      // 70 % of aimed picks, plus the 4 words in 16 of the free ones: 0.7 + 0.3 × 0.25.
      expect(share).toBeGreaterThan(0.72);
      expect(share).toBeLessThan(0.83);
    });

    it("gives each new letter its share of the picks, whatever the number of words holding it", () => {
      // m is in a single word, q in three.
      const words = SIXTEEN.slice(0, 12).concat(["mds", "qsd", "lqf", "qqs"]);
      const picked = texts(draws(new LessonWordPicker(words), LEVEL_4, 4000, seeded(3)));
      expect(picked.filter((word) => word.includes("m")).length / picked.length).toBeGreaterThan(0.2);
      expect(picked.every((word) => words.includes(word))).toBe(true);
    });

    it("practises a new letter that no allowed word holds on unspoken sequences of letters holding it", () => {
      const words = SIXTEEN.slice(0, 12).concat(["qsd", "lqf", "qqs"]);
      const picked = draws(new LessonWordPicker(words), LEVEL_4, 4000, seeded(3));
      const sequences = picked.filter((item) => !words.includes(item.text));
      expect(sequences.every((item) => item.text.includes("m") && LEVEL_4.allows(item.text) && !item.spoken)).toBe(true);
      // Half of the 70 % of picks aimed at the new letters go to « m ».
      expect(sequences.length / picked.length).toBeGreaterThan(0.3);
      expect(sequences.length / picked.length).toBeLessThan(0.4);
      expect(repeats(picked)).toBe(false);
    });

    it("picks evenly among the words holding an accent on the accents level", () => {
      const words = SIXTEEN.concat(["été", "défi", "clé"]);
      const picked = texts(draws(new LessonWordPicker(words), azerty.lesson(16), 3000, seeded(3)));
      expect(picked.every((word) => words.includes(word))).toBe(true);
      const share = picked.filter((word) => word.includes("é")).length / picked.length;
      expect(share).toBeGreaterThan(0.7);
      expect(share).toBeLessThan(0.8);
    });

    it("never picks the previous word again, even when it is the only one holding a new letter", () => {
      const words = SIXTEEN.slice(0, 12).concat(["dfk", "skj", "qsd"]);
      const picked = draws(new LessonWordPicker(words), LEVEL_4, 2000, seeded(4));
      expect(repeats(picked)).toBe(false);
      expect(picked.filter((item) => item.text === "qsd").length).toBeGreaterThan(400);
    });

    it("stays valid at the bounds of the random generator", () => {
      for (const random of [() => 0, () => 0.999999]) {
        const picked = draws(new LessonWordPicker(SIXTEEN), LEVEL_4, 10, random);
        expect(picked.every((item) => SIXTEEN.includes(item.text))).toBe(true);
        expect(repeats(picked)).toBe(false);
      }
    });
  });

  describe("with 1 to 14 allowed words", () => {
    /** Each new letter of the level (q, m) is in one of them. */
    const FEW = ["dfj", "sdf", "mds", "qsd"];

    it("mixes real words and sequences of letters, about half each", () => {
      const picked = draws(new LessonWordPicker([...FEW, "chat"]), LEVEL_4, 4000, seeded(5));
      const real = picked.filter((item) => FEW.includes(item.text)).length / picked.length;
      expect(real).toBeGreaterThan(0.44);
      expect(real).toBeLessThan(0.56);
      for (const { text, spoken } of picked) {
        expect(LEVEL_4.allows(text)).toBe(true);
        expect(spoken).toBe(FEW.includes(text));
        if (!spoken) {
          expect(LEVEL_4.hasFocus(text)).toBe(true);
          expect(Array.from(text).length).toBeGreaterThanOrEqual(2);
          expect(Array.from(text).length).toBeLessThanOrEqual(5);
        }
      }
      expect(repeats(picked)).toBe(false);
    });

    it("does not repeat its only allowed word", () => {
      const picked = draws(new LessonWordPicker(["dfj", "chat"]), LEVEL_4, 1000, seeded(6));
      expect(texts(picked)).toContain("dfj");
      expect(repeats(picked)).toBe(false);
    });

    it("still uses sequences one word short of the threshold, and none from it on", () => {
      const below = draws(new LessonWordPicker(SIXTEEN.slice(0, MIN_REAL_WORDS - 1)), LEVEL_4, 200, seeded(7));
      expect(below.some((item) => !SIXTEEN.includes(item.text))).toBe(true);
      const reached = draws(new LessonWordPicker(SIXTEEN.slice(0, MIN_REAL_WORDS)), LEVEL_4, 200, seeded(7));
      expect(reached.every((item) => SIXTEEN.includes(item.text))).toBe(true);
    });

    it("speaks a sequence of letters that happens to be a word of the list", () => {
      const picked = draws(new LessonWordPicker(["fj", "chat"]), azerty.lesson(1), 2000, seeded(8));
      expect(picked.some((item) => item.text === "fj")).toBe(true);
      expect(picked.some((item) => item.text !== "fj")).toBe(true);
      expect(picked.every((item) => item.spoken === (item.text === "fj"))).toBe(true);
    });
  });

  describe("without any allowed word", () => {
    it("only picks unspoken sequences of unlocked letters holding a new one", () => {
      const picked = draws(new LessonWordPicker(["chat", "été"]), azerty.lesson(1), 1000, seeded(8));
      for (const { text, spoken } of picked) {
        expect(text).toMatch(/^[fj]{2,5}$/);
        expect(text).not.toMatch(/(.)\1\1/);
        expect(spoken).toBe(false);
      }
      expect(repeats(picked)).toBe(false);
    });
  });

  it("may pick the same word again when it is not told the previous one", () => {
    const picker = new LessonWordPicker(["dfj", "chat"]);
    const random = seeded(9);
    const picked = Array.from({ length: 300 }, () => picker.pick(LEVEL_4, random));
    expect(repeats(picked)).toBe(true);
  });

  it("is determined by the random generator alone", () => {
    const picker = new LessonWordPicker(SIXTEEN);
    expect(draws(picker, LEVEL_4, 50, seeded(42))).toEqual(draws(picker, LEVEL_4, 50, seeded(42)));
    expect(draws(picker, LEVEL_4, 50, seeded(42))).not.toEqual(draws(picker, LEVEL_4, 50, seeded(43)));
  });

  it("filters the list once per lesson", () => {
    let reads = 0;
    const words = new Proxy(SIXTEEN, {
      get(target, property, receiver) {
        if (typeof property === "string" && /^\d+$/.test(property)) {
          reads += 1;
        }
        return Reflect.get(target, property, receiver) as unknown;
      },
    });
    const picker = new LessonWordPicker(words);
    const random = seeded(10);
    picker.pick(LEVEL_4, random);
    const afterFirst = reads;
    draws(picker, LEVEL_4, 50, random);
    expect(reads).toBe(afterFirst);
    picker.pick(azerty.lesson(5), random);
    expect(reads).toBeGreaterThan(afterFirst);
  });

  it("follows the lesson it is given at each pick", () => {
    const picker = new LessonWordPicker(["chat"]);
    const random = seeded(11);
    expect(picker.pick(azerty.lesson(1), random).text).toMatch(/^[fj]+$/);
    expect(texts(draws(picker, azerty.lesson(2), 50, random)).every((word) => /^[fjdk]+$/.test(word) && /[dk]/.test(word))).toBe(true);
  });

  it("compares NFC forms", () => {
    const picker = new LessonWordPicker(Array.from({ length: 15 }, (_unused, index) => `é${"fjdkslqmghruzo"[index] ?? "e"}`));
    const picked = draws(picker, azerty.lesson(16), 50, seeded(12));
    expect(picked.every((item) => item.spoken && item.text.normalize("NFC").startsWith("é"))).toBe(true);
  });
});
