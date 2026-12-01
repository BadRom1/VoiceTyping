import { describe, expect, it } from "vitest";
import { LetterStats, type LetterStatsSnapshot } from "../domain";
import { toLetterStatsView } from "./letter-stat-view";
import { createHarness, type Harness } from "./test-fakes";

/** Presses one key after letting `gapMs` pass. */
function key(harness: Harness, gapMs: number, text: string) {
  harness.clock.advance(gapMs);
  return harness.onKeystroke.execute(text);
}

/**
 * Plays a whole two-word session, « le » then « été »:
 * l · x (for e) · Backspace · e · space · é · [3 s pause] t · e (for é) · space.
 */
function playSession(harness: Harness) {
  harness.startSession.execute({ wordCount: 2 });
  key(harness, 1000, "l");
  key(harness, 100, "x");
  key(harness, 50, "Backspace");
  key(harness, 150, "e");
  key(harness, 100, " ");
  key(harness, 300, "é");
  key(harness, 3000, "t");
  key(harness, 100, "e");
  return key(harness, 100, " ");
}

/** x → Backspace → e: the « e » is timed from the Backspace, 150 ms before it. */
const SESSION_LETTERS = [
  { letter: "e", attempts: 2, errors: 1, accuracy: 0.5, level: "weak", averageMs: 150 },
  { letter: "é", attempts: 2, errors: 1, accuracy: 0.5, level: "weak", averageMs: 300 },
  { letter: "l", attempts: 1, errors: 0, accuracy: 1, level: "good" },
  { letter: "t", attempts: 1, errors: 0, accuracy: 1, level: "good" },
];
/** No letter has the 5 attempts it takes to be singled out. */
const SESSION_STATS = { letters: SESSION_LETTERS, toWorkOn: [] };

const STORED: LetterStatsSnapshot = {
  version: 1,
  letters: {
    e: { attempts: 8, errors: 0, timedHits: 8, totalMs: 800 },
    z: { attempts: 4, errors: 3, timedHits: 1, totalMs: 500 },
  },
};

describe("letter statistics of a session", () => {
  it("gives the summary the letters of the session, in French alphabetical order", () => {
    const view = playSession(createHarness(["le", "été"]));
    expect(view?.finished).toBe(true);
    expect(view?.summary?.letterStats).toStrictEqual(SESSION_STATS);
  });

  it("uses the session as the lifetime stats when nothing was stored", () => {
    const view = playSession(createHarness(["le", "été"]));
    expect(view?.summary?.lifetimeLetterStats).toStrictEqual(SESSION_STATS);
  });

  it("has no letter stats while the session is running", () => {
    const harness = createHarness(["le", "été"]);
    harness.startSession.execute({ wordCount: 2 });
    expect(harness.press("le ")?.summary).toBeUndefined();
  });

  it("saves the lifetime stats when the session finishes, and only then", () => {
    const harness = createHarness(["le", "été"]);
    harness.startSession.execute({ wordCount: 2 });
    harness.press("le été");
    expect(harness.letterStatsStore.saved).toEqual([]);
    expect(harness.letterStatsStore.loads).toBe(0);
    harness.press(" ");
    expect(harness.letterStatsStore.saved).toHaveLength(1);
    expect(harness.letterStatsStore.saved[0]).toEqual({
      version: 1,
      letters: {
        l: { attempts: 1, errors: 0, timedHits: 0, totalMs: 0 },
        e: { attempts: 1, errors: 0, timedHits: 1, totalMs: 0 },
        é: { attempts: 2, errors: 0, timedHits: 2, totalMs: 0 },
        t: { attempts: 1, errors: 0, timedHits: 1, totalMs: 0 },
      },
    });
  });

  it("saves once per session, whatever is pressed afterwards", () => {
    const harness = createHarness(["le", "été"]);
    const finished = playSession(harness);
    expect(harness.press("x ")).toEqual(finished);
    expect(harness.onKeystroke.execute("Backspace")).toEqual(finished);
    expect(harness.letterStatsStore.saved).toHaveLength(1);
    expect(harness.letterStatsStore.loads).toBe(1);
  });

  it("merges the session into what was stored", () => {
    const harness = createHarness(["le", "été"]);
    harness.letterStatsStore.data = STORED;
    const view = playSession(harness);
    expect(harness.letterStatsStore.saved[0]?.letters).toEqual({
      e: { attempts: 10, errors: 1, timedHits: 9, totalMs: 950 },
      é: { attempts: 2, errors: 1, timedHits: 1, totalMs: 300 },
      l: { attempts: 1, errors: 0, timedHits: 0, totalMs: 0 },
      t: { attempts: 1, errors: 0, timedHits: 0, totalMs: 0 },
      z: { attempts: 4, errors: 3, timedHits: 1, totalMs: 500 },
    });
    expect(view?.summary?.letterStats).toStrictEqual(SESSION_STATS);
    const lifetime = view?.summary?.lifetimeLetterStats;
    expect(lifetime?.letters.map((stat) => stat.letter)).toEqual(["e", "é", "l", "t", "z"]);
    const e = { letter: "e", attempts: 10, errors: 1, accuracy: 0.9, level: "fair", averageMs: 950 / 9 };
    expect(lifetime?.letters[0]).toStrictEqual(e);
    // « z » is weaker, but 4 attempts are not enough to tell.
    expect(lifetime?.toWorkOn).toStrictEqual([e]);
  });

  it.each([
    ["nothing", undefined],
    ["garbage", "not stats"],
    ["another version", { version: 99, letters: {} }],
  ])("starts the lifetime stats afresh when the store holds %s", (_label, data) => {
    const harness = createHarness(["le", "été"]);
    harness.letterStatsStore.data = data;
    const view = playSession(harness);
    expect(view?.summary?.lifetimeLetterStats).toStrictEqual(SESSION_STATS);
    expect(Object.keys(harness.letterStatsStore.saved[0]?.letters ?? {}).sort()).toEqual(["e", "l", "t", "é"]);
  });

  it("loses only the inconsistent entries of what was stored", () => {
    const harness = createHarness(["le", "été"]);
    harness.letterStatsStore.data = {
      version: 1,
      letters: { ...STORED.letters, k: { attempts: 2, errors: 5, timedHits: 0, totalMs: 0 }, xy: STORED.letters.z },
    };
    const view = playSession(harness);
    expect(view?.summary?.lifetimeLetterStats.letters.map((stat) => stat.letter)).toEqual(["e", "é", "l", "t", "z"]);
    expect(harness.letterStatsStore.saved[0]?.letters.z).toEqual(STORED.letters.z);
    expect(harness.letterStatsStore.saved[0]?.letters.e?.attempts).toBe(10);
    expect(Object.keys(harness.letterStatsStore.saved[0]?.letters ?? {})).not.toContain("k");
  });

  it("accumulates over successive sessions", () => {
    const harness = createHarness(["le", "été", "le", "été"]);
    playSession(harness);
    const view = playSession(harness);
    expect(harness.letterStatsStore.saved).toHaveLength(2);
    expect(view?.summary?.letterStats).toStrictEqual(SESSION_STATS);
    expect(view?.summary?.lifetimeLetterStats.letters).toStrictEqual(
      SESSION_LETTERS.map((stat) => ({ ...stat, attempts: stat.attempts * 2, errors: stat.errors * 2 })),
    );
  });

  it("does not record an abandoned session", () => {
    const harness = createHarness(["le", "été", "chat"]);
    harness.startSession.execute({ wordCount: 2 });
    harness.press("lx été");
    harness.startSession.execute({ wordCount: 1 });
    expect(harness.letterStatsStore.saved).toEqual([]);
    harness.press("chat ");
    expect(Object.keys(harness.letterStatsStore.saved[0]?.letters ?? {}).sort()).toEqual(["a", "c", "h", "t"]);
  });

  it("ignores the characters typed beyond the end of a word", () => {
    const harness = createHarness(["le"]);
    harness.startSession.execute({ wordCount: 1 });
    const view = harness.press("lexx ");
    expect(view?.summary?.letterStats.letters.map((stat) => stat.letter)).toEqual(["e", "l"]);
  });

  it("charges a skipped letter only, not the shifted ones typed after it", () => {
    const harness = createHarness(["bonjour"]);
    harness.startSession.execute({ wordCount: 1 });
    const view = harness.press("bnjour ");
    expect(view?.summary?.letterStats.letters.map(({ letter, attempts, errors }) => [letter, attempts, errors])).toEqual([
      ["b", 1, 0],
      ["o", 1, 1],
    ]);
    // The session accuracy still counts every keystroke, position by position.
    expect(view?.accuracy).toBeCloseTo(1 / 7);
  });

  describe("when the store fails despite its contract", () => {
    it("still shows the end of the session when saving throws", () => {
      const harness = createHarness(["le", "été"]);
      harness.letterStatsStore.data = STORED;
      harness.letterStatsStore.save = () => {
        throw new Error("QuotaExceededError");
      };
      const view = playSession(harness);
      expect(view?.finished).toBe(true);
      expect(view?.summary?.letterStats).toStrictEqual(SESSION_STATS);
      expect(view?.summary?.lifetimeLetterStats.letters.map((stat) => stat.letter)).toEqual(["e", "é", "l", "t", "z"]);
      expect(harness.press("x")).toEqual(view);
    });

    it("falls back to the session alone when loading throws", () => {
      const harness = createHarness(["le", "été"]);
      harness.letterStatsStore.load = () => {
        throw new Error("SecurityError");
      };
      const view = playSession(harness);
      expect(view?.finished).toBe(true);
      expect(view?.summary?.lifetimeLetterStats).toStrictEqual(SESSION_STATS);
    });
  });
});

describe("toLetterStatsView", () => {
  const stat = (attempts: number, errors: number, timedHits = 0, totalMs = 0) => ({ attempts, errors, timedHits, totalMs });
  const view = (letters: Record<string, ReturnType<typeof stat>>) =>
    toLetterStatsView(LetterStats.fromSnapshot({ version: 1, letters }));
  const names = (stats: readonly { letter: string }[]) => stats.map((entry) => entry.letter);

  it("is empty for empty stats", () => {
    expect(toLetterStatsView(LetterStats.empty())).toStrictEqual({ letters: [], toWorkOn: [] });
  });

  it("lists the letters in French alphabetical order, whatever their figures", () => {
    const letters = view({ z: stat(9, 9), é: stat(1, 0), f: stat(5, 1), e: stat(3, 0), a: stat(2, 2), à: stat(1, 0) });
    expect(names(letters.letters)).toEqual(["a", "à", "e", "é", "f", "z"]);
  });

  it("omits the average time when there is no measure", () => {
    expect(view({ a: stat(2, 1), b: stat(2, 0, 2, 300) }).letters).toStrictEqual([
      { letter: "a", attempts: 2, errors: 1, accuracy: 0.5, level: "weak" },
      { letter: "b", attempts: 2, errors: 0, accuracy: 1, level: "good", averageMs: 150 },
    ]);
  });

  it.each([
    [100, 0, "good"],
    [100, 5, "good"],
    [100, 6, "fair"],
    [100, 15, "fair"],
    [100, 16, "weak"],
    [100, 100, "weak"],
  ] as const)("rates %d attempts with %d errors as %s", (attempts, errors, level) => {
    expect(view({ a: stat(attempts, errors) }).letters[0]?.level).toBe(level);
  });

  describe("letters to work on", () => {
    it("are those with at least 5 attempts and an accuracy under 95 %", () => {
      const result = view({
        a: stat(5, 1), // 80 %: in
        b: stat(4, 4), // too few attempts
        c: stat(20, 1), // 95 %: good enough
        d: stat(100, 6), // 94 %: in
        e: stat(50, 0),
      });
      expect(names(result.toWorkOn)).toEqual(["a", "d"]);
    });

    it("is empty when every letter is perfect", () => {
      expect(view({ a: stat(30, 0), b: stat(12, 0), c: stat(5, 0) }).toWorkOn).toEqual([]);
    });

    it("go from the least accurate to the most accurate", () => {
      expect(names(view({ a: stat(10, 1), b: stat(10, 5), c: stat(10, 3) }).toWorkOn)).toEqual(["b", "c", "a"]);
    });

    it("put the letter with the most errors first at equal accuracy", () => {
      expect(names(view({ a: stat(10, 5), b: stat(40, 20), c: stat(20, 10) }).toWorkOn)).toEqual(["b", "c", "a"]);
    });

    it("fall back to the alphabetical order", () => {
      expect(names(view({ z: stat(10, 5), é: stat(10, 5), e: stat(10, 5) }).toWorkOn)).toEqual(["e", "é", "z"]);
    });

    it("stop at 5 letters", () => {
      const result = view({ a: stat(10, 1), b: stat(10, 2), c: stat(10, 3), d: stat(10, 4), e: stat(10, 5), f: stat(10, 6), g: stat(10, 7) });
      expect(names(result.toWorkOn)).toEqual(["g", "f", "e", "d", "c"]);
    });

    it("are the very entries of the grid", () => {
      const result = view({ a: stat(10, 5, 4, 800) });
      expect(result.toWorkOn).toStrictEqual(result.letters);
    });
  });
});

describe("GetLetterStats", () => {
  it("is empty when nothing was ever recorded", () => {
    expect(createHarness([]).getLetterStats.execute()).toStrictEqual({ letters: [], toWorkOn: [] });
  });

  it("is empty when the stored data is unusable", () => {
    const harness = createHarness([]);
    harness.letterStatsStore.data = { version: 1, letters: { ab: null } };
    expect(harness.getLetterStats.execute().letters).toEqual([]);
  });

  it("returns the lifetime stats", () => {
    const harness = createHarness([]);
    harness.letterStatsStore.data = STORED;
    expect(harness.getLetterStats.execute()).toStrictEqual({
      letters: [
        { letter: "e", attempts: 8, errors: 0, accuracy: 1, level: "good", averageMs: 100 },
        { letter: "z", attempts: 4, errors: 3, accuracy: 0.25, level: "weak", averageMs: 500 },
      ],
      toWorkOn: [],
    });
  });

  it("matches the lifetime stats of the summary after a session", () => {
    const harness = createHarness(["le", "été"]);
    harness.letterStatsStore.data = STORED;
    const view = playSession(harness);
    expect(harness.getLetterStats.execute()).toStrictEqual(view?.summary?.lifetimeLetterStats);
  });

  it("does not write anything", () => {
    const harness = createHarness([]);
    harness.letterStatsStore.data = STORED;
    harness.getLetterStats.execute();
    expect(harness.letterStatsStore.saved).toEqual([]);
  });
});

describe("ResetLetterStats", () => {
  it("clears the lifetime stats", () => {
    const harness = createHarness([]);
    harness.letterStatsStore.data = STORED;
    harness.resetLetterStats.execute();
    expect(harness.letterStatsStore.saved).toEqual([{ version: 1, letters: {} }]);
    expect(harness.getLetterStats.execute().letters).toEqual([]);
  });

  it("lets the next session start a new total", () => {
    const harness = createHarness(["le", "été"]);
    harness.letterStatsStore.data = STORED;
    harness.resetLetterStats.execute();
    expect(playSession(harness)?.summary?.lifetimeLetterStats).toStrictEqual(SESSION_STATS);
  });
});
