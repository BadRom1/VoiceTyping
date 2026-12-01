import { describe, expect, it } from "vitest";
import { Word } from "./word";
import { durationMs, netChars, netWpm, rawChars, rawWpm, wpm, type WordResult } from "./word-result";

function result(overrides: Partial<WordResult> = {}): WordResult {
  return { word: Word.of("chat"), typed: "chat", startedAt: 1000, endedAt: 2000, correct: true, ...overrides };
}

describe("wpm", () => {
  it("is standard words (5 characters) per minute", () => {
    expect(wpm(5, 1000)).toBeCloseTo(60);
    expect(wpm(50, 60_000)).toBeCloseTo(10);
  });

  it("is 0 when no time has elapsed", () => {
    expect(wpm(5, 0)).toBe(0);
    expect(wpm(5, -10)).toBe(0);
  });
});

describe("WordResult metrics", () => {
  it("lasts from its start to its validation", () => {
    expect(durationMs(result({ startedAt: 1200, endedAt: 2700 }))).toBe(1500);
  });

  it("counts the word and its trailing space as raw characters", () => {
    expect(rawChars(result())).toBe(5);
    expect(rawChars(result({ word: Word.of("été"), typed: "ete", correct: false }))).toBe(4);
  });

  it("counts no more raw characters than were actually typed, plus the space", () => {
    const long = Word.of("anticonstitutionnellement");
    expect(rawChars(result({ word: long, typed: "a", correct: false }))).toBe(2);
    expect(rawChars(result({ word: long, typed: "anti", correct: false }))).toBe(5);
    expect(rawChars(result({ word: Word.of("été"), typed: "é", correct: false }))).toBe(2);
  });

  it("does not count the characters typed beyond the word", () => {
    expect(rawChars(result({ typed: "chatxxx", correct: false }))).toBe(5);
  });

  it("counts typed characters in code points", () => {
    expect(rawChars(result({ word: Word.of("cœur"), typed: "c\u{1F600}", correct: false }))).toBe(3);
  });

  it("does not let a word cut short pass for a fast one", () => {
    const long = Word.of("anticonstitutionnellement");
    // 2 characters in 300 ms = 80 WPM, not the 1040 WPM of the 26 characters that were expected.
    expect(rawWpm(result({ word: long, typed: "a", startedAt: 0, endedAt: 300, correct: false }))).toBeCloseTo(80);
  });

  it("counts net characters only for a correctly typed word", () => {
    expect(netChars(result())).toBe(5);
    expect(netChars(result({ word: Word.of("été"), typed: "e\u0301te\u0301" }))).toBe(4);
    expect(netChars(result({ typed: "chta", correct: false }))).toBe(0);
  });

  it("computes the raw WPM regardless of correctness", () => {
    expect(rawWpm(result())).toBeCloseTo(60);
    expect(rawWpm(result({ typed: "chta", correct: false }))).toBeCloseTo(60);
  });

  it("computes the net WPM, which is 0 for a mistyped word", () => {
    expect(netWpm(result({ endedAt: 3000 }))).toBeCloseTo(30);
    expect(netWpm(result({ typed: "chta", correct: false }))).toBe(0);
  });
});
