import { describe, expect, it } from "vitest";
import { accentedLettersOf, alphabetOf, buildCurricula } from "../../domain";
import { LessonWordSource } from "./lesson-word-source";
import { selectWords } from "./word-selection";
import fullList from "./mots.json";

describe("selectWords", () => {
  const all = ["sœur", "été", "tes", "maïs"];

  it("leaves out the words holding an excluded letter", () => {
    expect(selectWords(all, ["œ", "ï"])).toEqual({ words: ["été", "tes"], exclusionIgnored: false });
  });

  it("keeps the whole list without exclusion", () => {
    expect(selectWords(all, [])).toEqual({ words: all, exclusionIgnored: false });
  });

  it("ignores an exclusion that would leave no word, and says so", () => {
    expect(selectWords(["sœur", "été"], ["œ", "é"])).toEqual({ words: ["sœur", "été"], exclusionIgnored: true });
  });

  it("removes the 6 words in « œ » of the real list, and that letter from what is left", () => {
    const { words } = selectWords(fullList, ["œ"]);
    expect(words).toHaveLength(fullList.length - 6);
    expect(words.some((word) => word.includes("œ"))).toBe(false);
  });

  it("takes the excluded letter out of everything built on the selection: alphabet, last learning level, lesson draws", () => {
    const { words } = selectWords(fullList, ["œ"]);
    expect(alphabetOf(fullList)).toContain("œ");
    expect(alphabetOf(words)).not.toContain("œ");
    const curriculum = buildCurricula(accentedLettersOf(words)).azerty;
    const last = curriculum.lesson(curriculum.levelCount);
    expect(last.kind).toBe("accents");
    expect(last.focus).toContain("é");
    expect(last.focus).not.toContain("œ");
    let state = 3;
    const random = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 2 ** 32;
    };
    const source = new LessonWordSource(words, { random });
    const drawn = Array.from({ length: 500 }, () => source.next(last));
    expect(drawn.every((item) => item.spoken && !item.text.includes("œ"))).toBe(true);
  });

  it("leaves 791 words of the real list when every accented letter is excluded", () => {
    const accents = ["à", "â", "ç", "é", "è", "ê", "î", "ï", "ô", "œ", "û"];
    expect(selectWords(fullList, accents)).toMatchObject({ exclusionIgnored: false });
    expect(selectWords(fullList, accents).words).toHaveLength(791);
  });
});
