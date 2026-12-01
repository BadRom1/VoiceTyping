import { describe, expect, it } from "vitest";
import { Curriculum, KEYBOARD_LAYOUTS, LAYOUT_IDS, accentedLettersOf, buildCurricula, type Lesson, type LessonItem } from "../../domain";
import { LessonWordSource } from "./lesson-word-source";
import wordList from "./mots.json";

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

function draws(source: LessonWordSource, lesson: Lesson, count: number): LessonItem[] {
  return Array.from({ length: count }, () => source.next(lesson));
}

describe("LessonWordSource", () => {
  it("rejects an empty word list", () => {
    expect(() => new LessonWordSource([])).toThrow(RangeError);
  });

  it("draws what the lesson allows, with the random generator it is given", () => {
    const words = ["dfj", "sdf", "mds", "qsd", "chat"];
    const first = draws(new LessonWordSource(words, { random: seeded(1) }), LEVEL_4, 100);
    const second = draws(new LessonWordSource(words, { random: seeded(1) }), LEVEL_4, 100);
    expect(first).toEqual(second);
    expect(first.every((item) => LEVEL_4.allows(item.text))).toBe(true);
    expect(first.every((item) => item.spoken === words.includes(item.text))).toBe(true);
  });

  it("draws at random by default", () => {
    const item = new LessonWordSource(["chat"]).next(azerty.lesson(1));
    expect(item.text).toMatch(/^[fj]{2,5}$/);
    expect(item.spoken).toBe(false);
  });

  it("never draws the same thing twice in a row, across lessons too", () => {
    const source = new LessonWordSource(["dfj", "chat"], { random: seeded(2) });
    const drawn = [...draws(source, LEVEL_4, 500), ...draws(source, azerty.lesson(5), 500)].map((item) => item.text);
    expect(drawn).toContain("dfj");
    expect(drawn.some((text, index) => text === drawn[index - 1])).toBe(false);
  });

  it("reports what it draws that is spoken, so that its clip can be preloaded, and nothing else", () => {
    const reported: string[] = [];
    const source = new LessonWordSource(["dfj", "sdf", "mds"], { random: seeded(3), onDrawn: (word) => reported.push(word) });
    const drawn = draws(source, LEVEL_4, 300);
    expect(reported).toEqual(drawn.filter((item) => item.spoken).map((item) => item.text));
    expect(reported.length).toBeGreaterThan(0);
    expect(reported.length).toBeLessThan(300);
  });

  describe("with the real word list", () => {
    const curricula = buildCurricula(accentedLettersOf(wordList));
    const levels = (layout: (typeof LAYOUT_IDS)[number]) =>
      Array.from({ length: curricula[layout].levelCount }, (_unused, index) => curricula[layout].lesson(index + 1));
    const allowed = (lesson: Lesson) => wordList.filter((word) => lesson.allows(word)).length;

    it.each(LAYOUT_IDS)("allows more and more words on %s, all of them at the last level", (layout) => {
      const counts = levels(layout).map(allowed);
      expect(counts).toEqual([...counts].sort((a, b) => a - b));
      expect(counts.at(-1)).toBe(wordList.length);
    });

    it("reaches enough real words sooner on Ergo-L, whose vowels are on the home row", () => {
      const firstRealLevel = (layout: "azerty" | "qwerty" | "ergol") => levels(layout).findIndex((lesson) => allowed(lesson) >= 15) + 1;
      expect(firstRealLevel("ergol")).toBe(3);
      expect(firstRealLevel("azerty")).toBe(7);
      expect(firstRealLevel("qwerty")).toBe(7);
    });

    it.each(LAYOUT_IDS)("only draws what each level of %s allows, speaking the words of the list alone", (layout) => {
      const source = new LessonWordSource(wordList, { random: seeded(13) });
      for (const lesson of levels(layout)) {
        for (const { text, spoken } of draws(source, lesson, 40)) {
          expect(lesson.allows(text)).toBe(true);
          expect(spoken).toBe(wordList.includes(text));
        }
      }
    });

    /**
     * What ties the draws to the criterion of `evaluateLesson`: a typist who makes no mistake must
     * be able to pass every level in a session of the default length. An attempt is one occurrence
     * of the letter in what is drawn.
     */
    describe("a flawless typist over sessions of 30 words", () => {
      const SESSIONS = 400;
      const WORDS_PER_SESSION = 30;
      const MIN_ATTEMPTS = 5;
      const MIN_SHARE = 0.97;

      const occurrences = (texts: readonly string[], letters: readonly string[]) =>
        letters.map((letter) => texts.join("").split(letter).length - 1);

      it.each(LAYOUT_IDS)("gets 5 attempts on each new letter of every level of %s in at least 97 %% of them", (layout) => {
        const source = new LessonWordSource(wordList, { random: seeded(2026) });
        for (const lesson of levels(layout)) {
          let enough = 0;
          for (let session = 0; session < SESSIONS; session += 1) {
            const texts = draws(source, lesson, WORDS_PER_SESSION).map((item) => item.text.normalize("NFC"));
            const counts = occurrences(texts, lesson.focus);
            const passed =
              lesson.kind === "accents"
                ? counts.reduce((sum, count) => sum + count, 0) >= MIN_ATTEMPTS
                : counts.every((count) => count >= MIN_ATTEMPTS);
            enough += passed ? 1 : 0;
          }
          expect(enough / SESSIONS, `${layout} level ${lesson.level} (${lesson.focus.join(" ")})`).toBeGreaterThanOrEqual(MIN_SHARE);
        }
      });
    });
  });
});
