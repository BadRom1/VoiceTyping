import { describe, expect, it } from "vitest";
import { PacingPolicy } from "../domain";
import { createHarness, type Harness } from "./test-fakes";

/** Types a whole word and validates it, the word lasting `durationMs` on the clock. */
function typeWord(harness: Harness, text: string, durationMs: number): void {
  harness.clock.advance(durationMs);
  harness.press(`${text} `);
}

/**
 * Types a whole word key by key and validates it, the word lasting `durationMs` on the clock.
 * Returns the typed-character count at which the upcoming word was announced (0 when it already
 * was before the first key).
 */
function typedCountWhenAnnounced(harness: Harness, text: string, durationMs: number): number {
  harness.clock.advance(durationMs);
  let announcedAt = harness.view()?.upcomingAnnounced === true ? 0 : undefined;
  Array.from(text).forEach((char, index) => {
    const view = harness.onKeystroke.execute(char);
    if (announcedAt === undefined && view?.upcomingAnnounced === true) {
      announcedAt = index + 1;
    }
  });
  harness.press(" ");
  if (announcedAt === undefined) {
    throw new Error("The upcoming word was never announced before the validation");
  }
  return announcedAt;
}

describe("OnKeystroke", () => {
  describe("without a running session", () => {
    it("ignores keys before any session", () => {
      const { onKeystroke, speech, source } = createHarness(["chat"]);
      expect(onKeystroke.execute("c")).toBeUndefined();
      expect(onKeystroke.execute(" ")).toBeUndefined();
      expect(onKeystroke.execute("Backspace")).toBeUndefined();
      expect(speech.spoken).toEqual([]);
      expect(source.calls).toBe(0);
    });

    it("ignores keys once the session is finished", () => {
      const harness = createHarness(["chat"]);
      harness.startSession.execute({ wordCount: 1 });
      harness.clock.advance(1000);
      const finished = harness.press("chat ");
      harness.clock.advance(1000);
      expect(harness.press("x")).toEqual(finished);
      expect(harness.press(" ")).toEqual(finished);
      expect(harness.onKeystroke.execute("Backspace")).toEqual(finished);
      expect(harness.speech.spoken).toEqual(["chat"]);
      expect(harness.source.calls).toBe(1);
    });
  });

  describe("typing", () => {
    it("adds typed characters to the view", () => {
      const { startSession, press } = createHarness(["chat", "chien"]);
      startSession.execute({ wordCount: 2 });
      expect(press("ch")).toMatchObject({
        typed: "ch",
        charStates: [
          { char: "c", correct: true },
          { char: "h", correct: true },
        ],
        accuracy: 1,
      });
    });

    it("counts mistakes without blocking", () => {
      const { startSession, press } = createHarness(["chat", "chien"]);
      startSession.execute({ wordCount: 2 });
      const view = press("cxatz");
      expect(view?.typed).toBe("cxatz");
      expect(view?.charStates.map((state) => state.correct)).toEqual([true, false, true, true, false]);
      expect(view?.accuracy).toBeCloseTo(3 / 5);
      expect(view?.finished).toBe(false);
    });

    it("ignores an empty key", () => {
      const { startSession, onKeystroke } = createHarness(["chat", "chien"]);
      const started = startSession.execute({ wordCount: 2 });
      expect(onKeystroke.execute("")).toEqual(started);
    });

    it("handles accented characters", () => {
      const { startSession, press } = createHarness(["été"]);
      startSession.execute({ wordCount: 1 });
      expect(press("ét")?.charStates).toEqual([
        { char: "é", correct: true },
        { char: "t", correct: true },
      ]);
      expect(press("e")?.charStates.at(-1)).toEqual({ char: "e", correct: false });
    });

    it("removes the last character on Backspace and keeps the counted error", () => {
      const { startSession, press, onKeystroke } = createHarness(["chat", "chien"]);
      startSession.execute({ wordCount: 2 });
      press("cx");
      const view = onKeystroke.execute("Backspace");
      expect(view?.typed).toBe("c");
      expect(view?.charStates).toEqual([{ char: "c", correct: true }]);
      expect(view?.accuracy).toBeCloseTo(1 / 2);
    });
  });

  describe("announcing the upcoming word", () => {
    // With the default policy (30 WPM at start, 450 ms of lead) the threshold is the last-but-one letter.
    it("announces once the typed count reaches the pacing threshold", () => {
      const { startSession, press, speech } = createHarness(["chat", "chien", "loup"]);
      startSession.execute({ wordCount: 3 });
      expect(press("ch")?.upcomingAnnounced).toBe(false);
      expect(speech.spoken).toEqual(["chat"]);
      expect(press("a")?.upcomingAnnounced).toBe(true);
      expect(speech.spoken).toEqual(["chat", "chien"]);
    });

    it("never announces because time has passed: only progress in the word counts", () => {
      const harness = createHarness(["chat", "chien", "loup"]);
      const { startSession, press, clock, speech } = harness;
      startSession.execute({ wordCount: 3 });
      clock.advance(60_000);
      expect(harness.view()?.upcomingAnnounced).toBe(false);
      expect(press("c")?.upcomingAnnounced).toBe(false);
      clock.advance(60_000);
      expect(harness.view()?.upcomingAnnounced).toBe(false);
      expect(press("h")?.upcomingAnnounced).toBe(false);
      expect(speech.spoken).toEqual(["chat"]);
    });

    it("does not go back on an announcement when the count drops under the threshold", () => {
      const { startSession, press, onKeystroke, speech } = createHarness(["chat", "chien", "loup"]);
      startSession.execute({ wordCount: 3 });
      press("cha");
      expect(onKeystroke.execute("Backspace")?.upcomingAnnounced).toBe(true);
      press("at");
      expect(speech.spoken).toEqual(["chat", "chien"]);
    });

    it("waits for the first letter of a word even when the typist is very fast", () => {
      // 150 WPM = 80 ms per character: the 450 ms lead is longer than a 4-letter word.
      const { startSession, press, speech } = createHarness(
        ["chat", "loup", "lynx", "chien"],
        new PacingPolicy({ startWpm: 150 }),
      );
      expect(startSession.execute({ wordCount: 4 }).upcomingAnnounced).toBe(false);
      expect(speech.spoken).toEqual(["chat"]);
      expect(press("c")?.upcomingAnnounced).toBe(true);
      expect(speech.spoken).toEqual(["chat", "loup"]);
    });

    it.each([
      ["a fast", new PacingPolicy({ startWpm: 150 })],
      ["a fast typist and a huge lead with", new PacingPolicy({ startWpm: 150, leadMs: 2000 })],
      ["the default", new PacingPolicy()],
    ])("never announces word N+2 in the event that validates word N, with %s policy", (_label, policy) => {
      const words = ["chat", "le", "jardin", "anticonstitutionnellement", "ou", "lynx", "chien"];
      const harness = createHarness(words, policy);
      harness.startSession.execute({ wordCount: words.length });
      words.slice(0, -2).forEach((word, index) => {
        harness.press(word);
        const spokenBefore = harness.speech.spoken.length;
        const view = harness.press(" ");
        // Word N+1 was announced while typing N; N+2 must wait for a keystroke of N+1.
        expect(harness.speech.spoken.slice(spokenBefore), `validating « ${word} »`).toEqual([]);
        expect(view?.upcomingAnnounced, `validating « ${word} »`).toBe(false);
        expect(harness.speech.spoken).toHaveLength(index + 2);
      });
    });

    it("announces word N+2 at once only when word N+1 has a single letter", () => {
      const { startSession, press, speech } = createHarness(["chat", "à", "loup", "lynx"]);
      startSession.execute({ wordCount: 4 });
      press("chat");
      expect(press(" ")?.upcomingAnnounced).toBe(true);
      expect(speech.spoken).toEqual(["chat", "à", "loup"]);
    });

    it("announces before validating a word that was cut short", () => {
      const { startSession, press, speech, store } = createHarness(["chat", "chien", "loup"]);
      startSession.execute({ wordCount: 3 });
      press("c");
      const completedWhenSpoken: Array<number | undefined> = [];
      speech.onSpeak = () => completedWhenSpoken.push(store.current?.session.completedCount);
      const view = press(" ");
      expect(speech.spoken).toEqual(["chat", "chien"]);
      expect(completedWhenSpoken).toEqual([0]);
      expect(view).toMatchObject({ currentWord: "chien", upcomingWord: "loup", upcomingAnnounced: false });
    });

    it("announces immediately when the new current word has one letter", () => {
      const { startSession, press, speech } = createHarness(["chat", "à", "loup"]);
      startSession.execute({ wordCount: 3 });
      const view = press("chat ");
      expect(speech.spoken).toEqual(["chat", "à", "loup"]);
      expect(view).toMatchObject({ currentWord: "à", upcomingWord: "loup", upcomingAnnounced: true });
    });
  });

  describe("validation", () => {
    it("does nothing on a space with an empty buffer", () => {
      const { startSession, press, speech, source } = createHarness(["chat", "chien", "loup"]);
      const started = startSession.execute({ wordCount: 3 });
      expect(press(" ")).toEqual(started);
      expect(speech.spoken).toEqual(["chat"]);
      expect(source.calls).toBe(2);
    });

    it("moves on to the upcoming word and draws a new one", () => {
      const { startSession, press, clock, source } = createHarness(["chat", "chien", "loup"]);
      startSession.execute({ wordCount: 3 });
      press("chat");
      clock.advance(1000);
      expect(press(" ")).toMatchObject({
        currentWord: "chien",
        typed: "",
        charStates: [],
        upcomingWord: "loup",
        upcomingAnnounced: false,
        completedCount: 1,
        accuracy: 1,
        finished: false,
      });
      expect(source.calls).toBe(3);
    });

    it("validates a mistyped word and lowers the accuracy", () => {
      const { startSession, press } = createHarness(["chat", "chien"]);
      startSession.execute({ wordCount: 2 });
      const view = press("chxt ");
      expect(view?.completedCount).toBe(1);
      // 3 correct letters out of 4, plus the space of a mistyped word.
      expect(view?.accuracy).toBeCloseTo(3 / 5);
    });

    it("draws nothing more when reaching the last word", () => {
      const { startSession, press, speech, source } = createHarness(["chat", "chien"]);
      startSession.execute({ wordCount: 2 });
      const view = press("chat ");
      expect(view?.currentWord).toBe("chien");
      expect(view?.upcomingWord).toBeUndefined();
      expect(view?.upcomingAnnounced).toBe(false);
      expect(source.calls).toBe(2);
      press("chie");
      expect(speech.spoken).toEqual(["chat", "chien"]);
    });
  });

  describe("live speed", () => {
    it("is 0 until a word has been validated", () => {
      const { startSession, press, clock } = createHarness(["chat", "chien"]);
      startSession.execute({ wordCount: 2 });
      clock.advance(500);
      expect(press("cha")?.liveWpm).toBe(0);
    });

    it("reports the rolling WPM once a word has been validated", () => {
      const { startSession, press, clock } = createHarness(["chat", "chien", "loup"]);
      startSession.execute({ wordCount: 3 });
      press("chat");
      clock.advance(1000);
      // 5 raw characters in 1 s = 60 WPM.
      expect(press(" ")?.liveWpm).toBeCloseTo(60);
    });
  });

  describe("adaptive pacing", () => {
    it("announces earlier in the word after fast words and later after slow ones", () => {
      const words = Array.from({ length: 13 }, () => "jardin");
      const harness = createHarness(words);
      harness.startSession.execute({ wordCount: words.length });

      // No history yet: 30 WPM, 400 ms per character, 2 keystrokes left.
      expect(typedCountWhenAnnounced(harness, "jardin", 0)).toBe(5);

      // 7 characters in 700 ms = 120 WPM, 100 ms per character: 5 keystrokes left.
      for (let i = 0; i < 4; i += 1) {
        typeWord(harness, "jardin", 700);
      }
      expect(typedCountWhenAnnounced(harness, "jardin", 700)).toBe(2);

      // 7 characters in 3 s = 28 WPM: back to 2 keystrokes left.
      for (let i = 0; i < 5; i += 1) {
        typeWord(harness, "jardin", 3000);
      }
      expect(typedCountWhenAnnounced(harness, "jardin", 3000)).toBe(5);
    });
  });

  describe("full session", () => {
    it("computes a summary from exact timings", () => {
      const { startSession, press, clock } = createHarness(["chat", "loup"]);
      startSession.execute({ wordCount: 2 });
      clock.advance(1000);
      press("chat");
      clock.advance(1000);
      press(" ");
      clock.advance(2000);
      const view = press("loup ");
      expect(view?.finished).toBe(true);
      expect(view?.currentWord).toBeUndefined();
      expect(view?.completedCount).toBe(2);
      // 10 net characters in 3 s overall; 1 s for the first word, 2 s for the second.
      expect(view?.summary?.averageWpm).toBeCloseTo(40);
      expect(view?.summary?.wpmSeries[0]).toBeCloseTo(60);
      expect(view?.summary?.wpmSeries[1]).toBeCloseTo(30);
      expect(view?.summary?.accuracy).toBe(1);
    });

    it("has no summary while the session is running", () => {
      const { startSession, press } = createHarness(["chat", "loup"]);
      startSession.execute({ wordCount: 2 });
      expect(press("chat ")?.summary).toBeUndefined();
    });

    it("speaks every word once, in order, each before the previous one is validated", () => {
      const words = ["chat", "à", "chien", "été", "loup", "y", "lynx", "anticonstitutionnellement"];
      // What is actually typed for each word: some cut short, some wrong, some corrected.
      const typed = ["chat", "à", "c", "ete", "lox\bup", "y", "lynx", "anti"];
      const harness = createHarness(words);
      const spokenAt: Array<{ word: string; completed: number }> = [];
      const completedCount = (): number => harness.store.current?.session.completedCount ?? 0;
      harness.speech.onSpeak = (word) => {
        spokenAt.push({ word, completed: completedCount() });
        // Never more than one word ahead: the current word and the upcoming one.
        expect(spokenAt.length, `"${word}" was spoken too early`).toBeLessThanOrEqual(completedCount() + 2);
        // An upcoming word is always announced before the end of the current one.
        const session = harness.store.current?.session;
        if (session?.currentWord !== undefined && word !== session.currentWord.text) {
          expect(session.typedCount, `"${word}" was announced too late`).toBeLessThan(session.currentWord.length);
        }
      };

      harness.startSession.execute({ wordCount: words.length });
      let view = harness.view();
      for (const text of typed) {
        for (const char of text) {
          harness.clock.advance(120);
          harness.onKeystroke.execute(char === "\b" ? "Backspace" : char);
          expect(harness.source.calls).toBeLessThanOrEqual(completedCount() + 2);
        }
        harness.clock.advance(120);
        view = harness.onKeystroke.execute(" ");
        expect(harness.source.calls).toBeLessThanOrEqual(completedCount() + 2);
      }

      expect(view?.finished).toBe(true);
      expect(view?.completedCount).toBe(words.length);
      expect(harness.source.calls).toBe(words.length);
      expect(harness.speech.spoken).toEqual(words);
      spokenAt.forEach(({ word, completed }, index) => {
        // Word k+1 must be spoken while word k is still the current one, or earlier.
        expect(completed, `"${word}" was spoken too late`).toBeLessThanOrEqual(Math.max(0, index - 1));
      });

      expect(view?.summary?.wpmSeries).toHaveLength(words.length);
      expect(view?.summary?.wpmSeries[2]).toBe(0);
      expect(view?.summary?.wpmSeries[0]).toBeGreaterThan(0);
      expect(view?.summary?.averageWpm).toBeGreaterThan(0);
      expect(view?.summary?.accuracy).toBe(view?.accuracy);
      expect(view?.accuracy).toBeLessThan(1);
      expect(view?.accuracy).toBeGreaterThan(0);

      harness.clock.advance(10_000);
      harness.press("x ");
      expect(harness.speech.spoken).toEqual(words);
      expect(harness.source.calls).toBe(words.length);
    });
  });
});

describe("OnKeystroke — robustness", () => {
  it("does nothing on a space once the buffer was emptied with Backspace", () => {
    const { startSession, press, onKeystroke, speech, source } = createHarness(["chat", "chien", "loup"]);
    startSession.execute({ wordCount: 3 });
    press("cx");
    onKeystroke.execute("Backspace");
    onKeystroke.execute("Backspace");
    const view = press(" ");
    expect(view).toMatchObject({ currentWord: "chat", typed: "", completedCount: 0 });
    expect(speech.spoken).toEqual(["chat"]);
    expect(source.calls).toBe(2);
  });

  it("does not announce again when the threshold is crossed a second time", () => {
    const { startSession, press, onKeystroke, speech } = createHarness(["chat", "chien", "loup"]);
    startSession.execute({ wordCount: 3 });
    press("cha");
    onKeystroke.execute("Backspace");
    onKeystroke.execute("Backspace");
    const view = press("hat");
    expect(view?.upcomingAnnounced).toBe(true);
    expect(speech.spoken).toEqual(["chat", "chien"]);
  });

  it("leaves the word unvalidated when the word source fails, so that the space can be retried", () => {
    const { startSession, press, view, source, speech } = createHarness(["chat", "chien", "loup", "lynx"]);
    startSession.execute({ wordCount: 4 });
    const before = press("chat");
    source.failOnCall = 2;

    expect(() => press(" ")).toThrow("The word source is unavailable");
    expect(view()).toEqual(before);
    expect(speech.spoken).toEqual(["chat", "chien"]);

    expect(press(" ")).toMatchObject({ currentWord: "chien", upcomingWord: "loup", completedCount: 1 });
    expect(source.calls).toBe(3);
  });

  it("leaves the word unvalidated when the source returns an invalid word", () => {
    const { startSession, press, view } = createHarness(["chat", "chien", "deux mots", "loup"]);
    startSession.execute({ wordCount: 4 });
    const before = press("chat");

    expect(() => press(" ")).toThrow(RangeError);
    expect(view()).toEqual(before);

    expect(press(" ")).toMatchObject({ currentWord: "chien", upcomingWord: "loup", completedCount: 1 });
  });

  it("draws exactly 30 words over a default session", () => {
    const harness = createHarness(Array.from({ length: 40 }, () => "chat"));
    harness.startSession.execute();
    let view = harness.view();
    for (let i = 0; i < 30; i += 1) {
      harness.clock.advance(1000);
      view = harness.press("chat ");
    }
    expect(view?.finished).toBe(true);
    expect(view?.completedCount).toBe(30);
    expect(harness.source.calls).toBe(30);
    expect(harness.speech.spoken).toHaveLength(30);
  });
});

describe("OnKeystroke — measured live speed", () => {
  it("reports the real pace even below the pacing floor", () => {
    const { startSession, press, clock } = createHarness(["chat", "chien", "loup"]);
    startSession.execute({ wordCount: 3 });
    press("chat");
    clock.advance(5000);
    // 5 raw characters in 5 s = 12 WPM, under the 15 WPM pacing floor.
    expect(press(" ")?.liveWpm).toBeCloseTo(12);
  });

  it("is 0 when the only validated word was a long pause", () => {
    const { startSession, press, clock } = createHarness(["chat", "chien", "loup"]);
    startSession.execute({ wordCount: 3 });
    press("chat");
    clock.advance(60_000);
    expect(press(" ")?.liveWpm).toBe(0);
  });
});
