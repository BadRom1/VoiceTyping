import { describe, expect, it } from "vitest";
import { AMBIGUOUS_WORDS, HOMOPHONE_GROUPS } from "./homophones";
import words from "./mots.json";

const FRENCH_WORD = /^[a-zàâäçéèêëîïôöùûüÿœæ]{2,10}$/u;
const ACCENTED = /[àâäçéèêëîïôöùûüÿœæ]/u;

describe("mots.json", () => {
  it("holds about a thousand words", () => {
    expect(Array.isArray(words)).toBe(true);
    expect(words.length).toBeGreaterThanOrEqual(950);
    expect(words.length).toBeLessThanOrEqual(1100);
  });

  it("contains only lowercase French words of 2 to 10 letters", () => {
    expect(words.filter((word) => typeof word !== "string" || !FRENCH_WORD.test(word))).toEqual([]);
  });

  it("is NFC-normalized", () => {
    expect(words.filter((word) => word !== word.normalize("NFC"))).toEqual([]);
  });

  it("has no duplicate", () => {
    const seen = new Set<string>();
    const duplicates = words.filter((word) => seen.size === seen.add(word).size);
    expect(duplicates).toEqual([]);
  });

  it("has at least 15 % of accented words", () => {
    const accented = words.filter((word) => ACCENTED.test(word));
    expect(accented.length / words.length).toBeGreaterThanOrEqual(0.15);
  });

  it("spells the usual accented words correctly", () => {
    expect(words).toEqual(expect.arrayContaining(["été", "déjà", "être", "français", "garçon", "cœur", "voilà", "fenêtre"]));
  });

  describe("dictation without context", () => {
    it("knows the homophone groups reported so far", () => {
      const group = (word: string) => HOMOPHONE_GROUPS.find((members) => members.includes(word));
      expect(group("où")).toEqual(["ou", "où"]);
      expect(group("vert")).toEqual(["vers", "vert", "verre", "ver"]);
      expect(group("sang")).toEqual(["sans", "cent", "sang"]);
      expect(group("pensée")).toEqual(["penser", "pensée"]);
      expect(HOMOPHONE_GROUPS.length).toBeGreaterThanOrEqual(80);
      expect(HOMOPHONE_GROUPS.every((members) => members.length >= 2)).toBe(true);
    });

    it("lists each word in a single homophone group", () => {
      const all = HOMOPHONE_GROUPS.flat();
      expect(all.filter((word, index) => all.indexOf(word) !== index)).toEqual([]);
    });

    it("holds at most one word of each homophone group", () => {
      const listed = new Set(words);
      const clashes = HOMOPHONE_GROUPS.map((members) => members.filter((word) => listed.has(word))).filter(
        (present) => present.length > 1,
      );
      expect(clashes).toEqual([]);
    });

    it("holds no word whose pronunciation is ambiguous", () => {
      expect(words.filter((word) => AMBIGUOUS_WORDS.includes(word))).toEqual([]);
    });

    it("holds no proper noun reported so far", () => {
      expect(words).not.toContain("noël");
    });
  });
});
