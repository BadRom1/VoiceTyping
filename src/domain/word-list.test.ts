import { describe, expect, it } from "vitest";
import { alphabetOf, excludableLetters, withoutLetters } from "./word-list";

describe("alphabetOf", () => {
  it("lists the distinct letters of the words, accented ones apart, in French alphabetical order", () => {
    expect(alphabetOf(["été", "tes", "sœur"])).toEqual(["e", "é", "œ", "r", "s", "t", "u"]);
  });

  it("normalizes the words to NFC", () => {
    expect(alphabetOf(["é"])).toEqual(["é"]);
  });
});

describe("withoutLetters", () => {
  const words = ["sœur", "été", "tes", "maïs", "cœur"];

  it("drops the words holding an excluded letter, keeping the order of the others", () => {
    expect(withoutLetters(words, ["œ"])).toEqual(["été", "tes", "maïs"]);
    expect(withoutLetters(words, ["œ", "ï", "é"])).toEqual(["tes"]);
  });

  it("keeps every word when nothing is excluded, or when no word holds the letter", () => {
    expect(withoutLetters(words, [])).toEqual(words);
    expect(withoutLetters(words, ["ç"])).toEqual(words);
  });

  it("treats an accented letter as a letter of its own", () => {
    expect(withoutLetters(["été", "tes"], ["e"])).toEqual(["été"]);
    expect(withoutLetters(["été", "tes"], ["é"])).toEqual(["tes"]);
  });

  it("compares in NFC, whatever the form of the words and of the letters", () => {
    expect(withoutLetters(["été", "tes"], ["é"])).toEqual(["tes"]);
    expect(withoutLetters(["été", "tes"], ["é"])).toEqual(["tes"]);
  });

  it("can leave nothing", () => {
    expect(withoutLetters(["été"], ["é"])).toEqual([]);
  });
});

describe("excludableLetters", () => {
  it("lists the letters outside a–z with the number of words holding each, in French alphabetical order", () => {
    expect(excludableLetters(["sœur", "été", "tes", "cœur", "étés"])).toEqual([
      { letter: "é", wordCount: 2 },
      { letter: "œ", wordCount: 2 },
    ]);
  });

  it("lists nothing for words of base letters only", () => {
    expect(excludableLetters(["tes", "un"])).toEqual([]);
  });
});
