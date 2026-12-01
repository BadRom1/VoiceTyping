import { describe, expect, it, vi } from "vitest";
import type { LetterStatsStorePort } from "../../application";
import { InMemoryLetterStatsStore } from "../../application/test-fakes";
import { COVERAGE_TARGET, FOCUS_SHARE, LetterStats, alphabetOf, type LetterStat } from "../../domain";
import { AdaptiveWordSource, PENDING_MEMORY, RECENT_MEMORY } from "./adaptive-word-source";
import { LookaheadWordSource } from "./lookahead-word-source";
import wordList from "./mots.json";

/** Deterministic generator in [0, 1) (mulberry32). */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Returns the given values in turn, then keeps returning the last one. */
function scripted(values: readonly number[]): () => number {
  let calls = 0;
  return () => values[Math.min(calls++, values.length - 1)] ?? 0;
}

/** Stats from `letter: [attempts, errors]`. */
function statsOf(letters: Iterable<readonly [string, readonly [number, number]]>): LetterStats {
  const entries: Record<string, LetterStat> = {};
  for (const [letter, [attempts, errors]] of letters) {
    entries[letter] = { attempts, errors, timedHits: 0, totalMs: 0 };
  }
  return LetterStats.fromSnapshot({ version: 1, letters: entries });
}

/**
 * What typing these words adds to the stats. `errorRate` gives the probability of a fault on a
 * letter, drawn with `random`; without it, the typist makes none.
 */
function typed(words: readonly string[], errorRate?: (letter: string) => number, random: () => number = () => 1): LetterStats {
  const counts = new Map<string, readonly [number, number]>();
  for (const letter of words.flatMap((word) => Array.from(word.normalize("NFC")))) {
    const [attempts, errors] = counts.get(letter) ?? [0, 0];
    counts.set(letter, [attempts + 1, errors + (errorRate !== undefined && random() < errorRate(letter) ? 1 : 0)]);
  }
  return statsOf(counts);
}

/** A store holding these stats. */
function storeOf(stats: LetterStats): InMemoryLetterStatsStore {
  const store = new InMemoryLetterStatsStore();
  store.data = stats.toSnapshot();
  return store;
}

/** Every letter typed a hundred times without a fault, but the given ones. */
function covered(letters: Iterable<string>, overrides: Record<string, readonly [number, number]> = {}): LetterStats {
  return statsOf([...Array.from(letters, (letter) => [letter, [100, 0]] as const), ...Object.entries(overrides)]);
}

/** Just under the focus share: the draw is aimed at a letter. */
const AIMED = FOCUS_SHARE - 0.01;

describe("AdaptiveWordSource", () => {
  /** With an empty profile, "a", "b" and "z" are aimed at alike: "z" owns the end of the wheel. */
  const SMALL = ["aa", "ab", "ba", "az"];
  /** Aimed at the last target, first word holding it: "az" for an empty profile, "aa" (uniform) for a covered one. */
  const lastTargetFirst = () => scripted([0, 0.999, 0]);

  it("rejects an empty word list", () => {
    expect(() => new AdaptiveWordSource([], new InMemoryLetterStatsStore())).toThrow(RangeError);
  });

  it("draws uniformly when the stored stats leave nothing to aim at", () => {
    const store = storeOf(covered("abz"));
    const draw = (value: number) => new AdaptiveWordSource(SMALL, store, scripted([value])).next();
    expect([draw(0), draw(0.25), draw(0.5), draw(0.99)]).toEqual(SMALL);
  });

  it("aims at the letters of the stored stats that have more faults", () => {
    const store = storeOf(covered("abz", { b: [40, 10] }));
    expect(new AdaptiveWordSource(SMALL, store, scripted([AIMED, 0, 0])).next()).toBe("ab");
    expect(new AdaptiveWordSource(SMALL, store, scripted([AIMED, 0, 0.99])).next()).toBe("ba");
  });

  it("reads the stored stats again at every draw", () => {
    const store = storeOf(covered("abz"));
    const source = new AdaptiveWordSource(SMALL, store, () => 0.5);
    const before = store.loads;
    source.next();
    source.next();
    expect(store.loads - before).toBe(2);
  });

  it("goes back to aiming at the letters never typed once the stats are reset", () => {
    const store = storeOf(covered("abz"));
    expect(new AdaptiveWordSource(SMALL, store, lastTargetFirst()).next()).toBe("aa");
    store.data = undefined;
    expect(new AdaptiveWordSource(SMALL, store, lastTargetFirst()).next()).toBe("az");
  });

  it.each([
    ["unusable", { version: 99 }],
    ["missing", undefined],
    ["of another shape", "{"],
  ])("draws with an empty profile when the stored stats are %s", (_label, data) => {
    const store = new InMemoryLetterStatsStore();
    store.data = data;
    // Only an empty profile makes "z" a target.
    expect(new AdaptiveWordSource(SMALL, store, lastTargetFirst()).next()).toBe("az");
  });

  it("draws with an empty profile when the store throws", () => {
    const store: LetterStatsStorePort = {
      load: () => {
        throw new Error("The storage is unavailable");
      },
      save: () => {},
    };
    const source = new AdaptiveWordSource(SMALL, store, lastTargetFirst());
    expect(source.next()).toBe("az");
    expect(SMALL).toContain(source.next());
  });

  it("draws with Math.random by default", () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0.99);
    try {
      expect(new AdaptiveWordSource(SMALL, storeOf(covered("abz"))).next()).toBe("az");
      expect(random).toHaveBeenCalledTimes(1);
    } finally {
      random.mockRestore();
    }
  });

  it(`never draws a word again within ${RECENT_MEMORY} draws, whatever the stats`, () => {
    const words = Array.from({ length: RECENT_MEMORY + 5 }, (_unused, at) => `m${String.fromCodePoint(0x100 + at)}`);
    for (const store of [new InMemoryLetterStatsStore(), storeOf(covered(words.join("")))]) {
      const source = new AdaptiveWordSource(words, store, seeded(4));
      const drawn = Array.from({ length: 400 }, () => source.next());
      for (const [at, word] of drawn.entries()) {
        expect(drawn.slice(Math.max(0, at - RECENT_MEMORY), at)).not.toContain(word);
      }
    }
  });

  describe("words drawn that the stats do not know of yet", () => {
    /** 300 plain words of "a" and "b", then three words holding "z", which the stats never saw. */
    const plain = Array.from({ length: 300 }, (_unused, at) => at.toString(2).replaceAll("0", "a").replaceAll("1", "b"));
    const words = [...plain, "za", "az", "zb"];
    const holdsZ = (word: string) => word.includes("z");
    /** Always aimed when there is a target, always the first word that will do. */
    const first = () => 0;

    it("count as typed: a letter is no longer aimed at once drawn enough", () => {
      const source = new AdaptiveWordSource(words, storeOf(covered("ab")), first);
      const drawn = Array.from({ length: PENDING_MEMORY }, () => source.next());
      expect(drawn.slice(0, COVERAGE_TARGET)).toEqual(["za", "az"]);
      expect(drawn.slice(COVERAGE_TARGET).filter(holdsZ)).toEqual([]);
    });

    it("are forgotten when the stats change: these now tell what was typed", () => {
      const store = storeOf(covered("ab"));
      const source = new AdaptiveWordSource(words, store, first);
      expect([source.next(), source.next()]).toEqual(["za", "az"]);
      expect(holdsZ(source.next())).toBe(false);
      // A session ended without a single "z" being typed (abandoned words are not counted).
      store.data = covered("ab", { a: [101, 0] }).toSnapshot();
      expect(source.next()).toBe("zb");
    });

    it("are forgotten when the stats are reset", () => {
      const store = storeOf(covered("ab", { z: [1, 0] }));
      const source = new AdaptiveWordSource(words, store, first);
      expect(source.next()).toBe("za");
      expect(holdsZ(source.next())).toBe(false);
      store.data = undefined;
      // Every letter is aimed at again; "a" comes first, and the first word holding it not yet drawn.
      expect(source.next()).toBe("ba");
    });

    it(`are remembered up to ${PENDING_MEMORY} words`, () => {
      const source = new AdaptiveWordSource(words, storeOf(covered("ab")), first);
      const drawn = Array.from({ length: PENDING_MEMORY + 2 }, () => source.next());
      // The first draw has just been forgotten: "z" lacks one occurrence again.
      expect(drawn.slice(COVERAGE_TARGET, PENDING_MEMORY + 1).filter(holdsZ)).toEqual([]);
      expect(holdsZ(drawn[PENDING_MEMORY + 1] as string)).toBe(true);
    });
  });

  it("can be wrapped in the lookahead buffer", () => {
    const buffered: string[] = [];
    const inner = new AdaptiveWordSource(["un", "deux", "trois", "quatre", "cinq"], new InMemoryLetterStatsStore(), seeded(6));
    const source = new LookaheadWordSource(inner, (word) => buffered.push(word));
    const drawn = Array.from({ length: 20 }, () => source.next());
    expect(buffered.slice(0, 20)).toEqual(drawn);
    expect(drawn.some((word, at) => word === drawn[at - 1])).toBe(false);
  });

  describe("with the real word list", () => {
    const SEEDS = 150;
    const SESSION_WORDS = 30;
    const alphabet = alphabetOf(wordList);
    const holders = (letter: string) => wordList.filter((word) => word.includes(letter)).length;
    /** Letters that 12 words of the list at most hold: ï à û î ç œ â ô z y. */
    const rareLetters = alphabet.filter((letter) => holders(letter) <= 12);
    const isRare = (word: string) => rareLetters.some((letter) => word.includes(letter));
    const share = <T>(items: readonly T[], holds: (item: T) => boolean) => items.filter(holds).length / items.length;
    const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    const seeds = Array.from({ length: SEEDS }, (_unused, at) => at + 1);

    interface Session {
      readonly words: string[];
      /** The lifetime stats once the session is over. */
      readonly lifetime: LetterStats;
    }

    /** A typist without a fault: the lifetime stats are saved at the end of each session, as the application does. */
    function play(seed: number, sessions: number, start: LetterStats, sessionWords = SESSION_WORDS): Session[] {
      const store = storeOf(start);
      const source = new AdaptiveWordSource(wordList, store, seeded(seed));
      let lifetime = start;
      return Array.from({ length: sessions }, () => {
        const words = Array.from({ length: sessionWords }, () => source.next());
        lifetime = lifetime.merge(typed(words));
        store.save(lifetime.toSnapshot());
        return { words, lifetime };
      });
    }

    /** The stats left by 40 sessions of words drawn uniformly, typed with these error rates. */
    function fortySessions(seed: number, errorRate?: (letter: string) => number): LetterStats {
      const random = seeded(seed + 10_000);
      const words = Array.from({ length: 40 * SESSION_WORDS }, () => wordList[Math.floor(random() * wordList.length)] as string);
      return typed(words, errorRate, random);
    }

    /** Four sessions from an empty profile, for each seed; computed once, by the first test that asks. */
    let fromScratch: Session[][] | undefined;
    const firstSessions = () => (fromScratch ??= seeds.map((seed) => play(seed, 4, LetterStats.empty())));
    const everyLetter = (times: number) => (session: Session | undefined) =>
      session !== undefined && alphabet.every((letter) => (session.lifetime.get(letter)?.attempts ?? 0) >= times);

    it("knows which letters are rare", () => {
      expect(rareLetters.join("")).toBe("àâçîïôœûyz");
    });

    it("meets every letter within 2 sessions of an empty profile, 95 % of the time", () => {
      expect(share(firstSessions().map((run) => run[1]), everyLetter(1))).toBeGreaterThanOrEqual(0.95);
    });

    it(`has typed every letter ${COVERAGE_TARGET} times within 4 sessions of an empty profile, 90 % of the time`, () => {
      expect(share(firstSessions().map((run) => run[3]), everyLetter(COVERAGE_TARGET))).toBeGreaterThanOrEqual(0.9);
    });

    it("never gives a word twice in one of these sessions", () => {
      for (const { words } of firstSessions().flat()) {
        expect(new Set(words).size).toBe(words.length);
      }
    });

    it.each([1, 2, 3, 4])("keeps at least 55 %% of words without a rare letter in session %i of an empty profile", (session) => {
      const plainShares = firstSessions().map((run) => 1 - share(run[session - 1]?.words ?? [], isRare));
      expect(mean(plainShares)).toBeGreaterThanOrEqual(0.55);
    });

    it("gives at most 15 % of words with a rare letter in the first session of an existing, covered profile", () => {
      const rareShares = seeds.map((seed) => share(play(seed, 1, fortySessions(seed))[0]?.words ?? [], isRare));
      expect(mean(rareShares)).toBeLessThanOrEqual(0.15);
    });

    it("does not insist on the only word holding a letter in a long first session", () => {
      // "ï" is in « maïs » alone. Aimed draws stop at the coverage target; a uniform draw may still
      // give the word, hence a share of the simulations, and the bound that the recent words guarantee.
      const counts = seeds.map((seed) => play(seed, 1, LetterStats.empty(), 100)[0]?.words.filter((word) => word === "maïs").length ?? 0);
      expect(counts.filter((count) => count <= COVERAGE_TARGET).length / counts.length).toBeGreaterThanOrEqual(0.95);
      expect(Math.max(...counts)).toBeLessThanOrEqual(Math.ceil(100 / (RECENT_MEMORY + 1)));
    });

    it.each([
      ["5 % of faults everywhere and 15 % on g and q", 0.05, ["g", "q"], 2],
      ["2 % of faults everywhere and 15 % on ç and y", 0.02, ["ç", "y"], 2.5],
    ])("draws the words holding the weak letters of a typist with %s more often than a uniform draw", (_label, usual, weak, factor) => {
      const holdsWeak = (word: string) => weak.some((letter) => word.includes(letter));
      const errorRate = (letter: string) => (weak.includes(letter) ? 0.15 : usual);
      const drawn = seeds.flatMap((seed) => play(seed, 1, fortySessions(seed, errorRate))[0]?.words ?? []);
      expect(share(drawn, holdsWeak) / share(wordList, holdsWeak)).toBeGreaterThanOrEqual(factor);
    });

    it("draws uniformly when there is nothing to aim at: a single random number, mapped onto the whole list", () => {
      const store = storeOf(covered(alphabet));
      const count = wordList.length;
      // One word out of 9, and the last one: no word is left out, none is favoured.
      const picked = wordList.map((_word, at) => at).filter((at) => at % 9 === 0 || at === count - 1);
      const drawn = picked.map((at) => new AdaptiveWordSource(wordList, store, scripted([(at + 0.5) / count])).next());
      expect(drawn).toEqual(picked.map((at) => wordList[at]));
    });
  });
});
