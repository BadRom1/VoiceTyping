import { describe, expect, it } from "vitest";
import { Word } from "./word";

describe("Word", () => {
  it("exposes its text", () => {
    expect(Word.of("chat").text).toBe("chat");
    expect(String(Word.of("chat"))).toBe("chat");
  });

  it("normalizes its text to NFC", () => {
    const word = Word.of("e\u0301te\u0301");
    expect(word.text).toBe("été");
    expect(word.length).toBe(3);
  });

  it("counts its length in code points, not UTF-16 units", () => {
    expect(Word.of("a𝄞b").length).toBe(3);
  });

  it("returns the character at a position", () => {
    const word = Word.of("noël");
    expect(word.charAt(0)).toBe("n");
    expect(word.charAt(2)).toBe("ë");
    expect(Word.of("a𝄞b").charAt(1)).toBe("𝄞");
  });

  it("returns undefined outside its bounds", () => {
    const word = Word.of("le");
    expect(word.charAt(2)).toBeUndefined();
    expect(word.charAt(-1)).toBeUndefined();
  });

  it.each([
    ["an empty text", ""],
    ["a text containing a space", "bon jour"],
    ["a text with surrounding whitespace", " mot"],
    ["a text containing a non-breaking space", "bon\u00a0jour"],
    ["a text containing a tab", "mot\t"],
  ])("rejects %s", (_label, text) => {
    expect(() => Word.of(text)).toThrow(RangeError);
  });

  it("matches the exact typed text", () => {
    expect(Word.of("chat").matches("chat")).toBe(true);
  });

  it("matches typed text in decomposed (NFD) form", () => {
    expect(Word.of("été").matches("e\u0301te\u0301")).toBe(true);
  });

  it("does not match a different text", () => {
    const word = Word.of("été");
    expect(word.matches("ete")).toBe(false);
    expect(word.matches("ét")).toBe(false);
    expect(word.matches("étés")).toBe(false);
    expect(word.matches("Été")).toBe(false);
  });

  it("is spoken unless told otherwise", () => {
    expect(Word.of("chat").spoken).toBe(true);
    expect(Word.of("chat", {}).spoken).toBe(true);
    expect(Word.of("chat", { spoken: true }).spoken).toBe(true);
  });

  it("can be a sequence of letters that is shown without being spoken", () => {
    const drill = Word.of("fjfj", { spoken: false });
    expect(drill.spoken).toBe(false);
    expect(drill.text).toBe("fjfj");
    expect(drill.matches("fjfj")).toBe(true);
  });
});
