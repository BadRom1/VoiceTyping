import { describe, expect, it } from "vitest";
import { wordFocusLine } from "./word-focus-line";

describe("wordFocusLine", () => {
  it("says nothing when no letter is aimed at", () => {
    expect(wordFocusLine({ unseen: [], weak: [] })).toBeUndefined();
  });

  it("names both kinds of letters, in the order it is given", () => {
    expect(wordFocusLine({ unseen: ["ï", "à", "û"], weak: ["g", "q"] })).toBe(
      "Mots favorisés — pas encore tapées : ï, à, û · plus de fautes : g, q",
    );
  });

  it("names the letters not typed yet alone", () => {
    expect(wordFocusLine({ unseen: ["x", "z"], weak: [] })).toBe("Mots favorisés — pas encore tapées : x, z");
  });

  it("names the letters with more faults alone", () => {
    expect(wordFocusLine({ unseen: [], weak: ["e"] })).toBe("Mots favorisés — plus de fautes : e");
  });

  it("shows at most 5 letters of each kind, then an ellipsis", () => {
    const six = ["a", "b", "c", "d", "e", "f"];
    expect(wordFocusLine({ unseen: six, weak: six.slice(0, 5) })).toBe(
      "Mots favorisés — pas encore tapées : a, b, c, d, e, … · plus de fautes : a, b, c, d, e",
    );
  });
});
