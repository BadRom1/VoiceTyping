import { describe, expect, it } from "vitest";
import { COVERAGE_TARGET } from "../domain";
import { createHarness } from "./test-fakes";

const stat = (attempts: number, errors = 0) => ({ attempts, errors, timedHits: 0, totalMs: 0 });

describe("GetWordFocus", () => {
  it("names every letter of the word list as not typed yet before any session", () => {
    const harness = createHarness(["le", "été"]);
    expect(harness.getWordFocus.execute()).toEqual({ unseen: ["e", "é", "l", "t"], weak: [] });
  });

  it("names the letters the dictation aims at, the heaviest first in each list", () => {
    const harness = createHarness(["le", "été", "ah"]);
    harness.letterStatsStore.data = {
      version: 1,
      letters: { a: stat(40), e: stat(40, 8), é: stat(COVERAGE_TARGET), h: stat(40, 20), l: stat(40), t: stat(COVERAGE_TARGET - 1) },
    };
    // "h" has more faults than "e"; "a" and "l" have none; "é" is covered, "t" lacks one occurrence.
    expect(harness.getWordFocus.execute()).toEqual({ unseen: ["t"], weak: ["h", "e"] });
  });

  it("names nothing once every letter is typed enough, with as few faults as the others", () => {
    const harness = createHarness(["le", "été"]);
    harness.letterStatsStore.data = { version: 1, letters: { e: stat(40, 2), é: stat(40, 2), l: stat(40, 2), t: stat(40, 2) } };
    expect(harness.getWordFocus.execute()).toEqual({ unseen: [], weak: [] });
  });

  it("ignores the letters that no word of the list holds: they cannot be aimed at", () => {
    const harness = createHarness(["le"]);
    harness.letterStatsStore.data = { version: 1, letters: { e: stat(40), l: stat(40), k: stat(30, 20), w: stat(1) } };
    expect(harness.getWordFocus.execute()).toEqual({ unseen: [], weak: [] });
  });

  it("reads the statistics at every call, and survives unusable ones", () => {
    const harness = createHarness(["le"]);
    harness.letterStatsStore.data = "{";
    expect(harness.getWordFocus.execute().unseen).toEqual(["e", "l"]);
    harness.letterStatsStore.data = { version: 1, letters: { e: stat(40), l: stat(40) } };
    expect(harness.getWordFocus.execute().unseen).toEqual([]);
  });

  it("hands out lists the caller may change", () => {
    const harness = createHarness(["le"]);
    harness.getWordFocus.execute().unseen.length = 0;
    expect(harness.getWordFocus.execute().unseen).toEqual(["e", "l"]);
  });
});
