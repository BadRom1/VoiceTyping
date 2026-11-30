import { describe, expect, it } from "vitest";
import { createHarness, type Harness } from "./test-fakes";

/** Types a whole word and validates it, the word lasting `durationMs` on the clock. */
function typeWord(harness: Harness, text: string, durationMs: number): void {
  harness.clock.advance(durationMs);
  harness.press(`${text} `);
}

/** Ticks in 10 ms steps until the upcoming word is announced; returns the elapsed time. */
function elapsedUntilAnnounced(harness: Harness): number {
  const from = harness.clock.now();
  while (harness.tick.execute()?.upcomingAnnounced !== true) {
    harness.clock.advance(10);
    if (harness.clock.now() - from > 60_000) {
      throw new Error("The upcoming word was never announced");
    }
  }
  return harness.clock.now() - from;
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
    it("announces as soon as only one letter is left, even before the delay", () => {
      const { startSession, press, speech } = createHarness(["chat", "chien", "loup"]);
      startSession.execute({ wordCount: 3 });
      expect(press("ch")?.upcomingAnnounced).toBe(false);
      expect(speech.spoken).toEqual(["chat"]);
      expect(press("a")?.upcomingAnnounced).toBe(true);
      expect(speech.spoken).toEqual(["chat", "chien"]);
    });

    it("announces on a keystroke when the delay has already elapsed", () => {
      const { startSession, press, clock, speech } = createHarness(["chat", "chien", "loup"]);
      startSession.execute({ wordCount: 3 });
      press("c");
      clock.advance(800);
      expect(press("h")?.upcomingAnnounced).toBe(true);
      expect(speech.spoken).toEqual(["chat", "chien"]);
    });

    it("does not announce twice when both triggers fire", () => {
      const { startSession, press, tick, clock, speech } = createHarness(["chat", "chien", "loup"]);
      startSession.execute({ wordCount: 3 });
      press("cha");
      clock.advance(5000);
      tick.execute();
      press("t");
      expect(speech.spoken).toEqual(["chat", "chien"]);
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
    it("announces sooner after fast words and later after slow ones", () => {
      const words = Array.from({ length: 12 }, () => "chat");
      const harness = createHarness(words);
      harness.startSession.execute({ wordCount: words.length });

      harness.press("c");
      const initialDelay = elapsedUntilAnnounced(harness);
      expect(initialDelay).toBe(800);
      harness.press("hat ");

      for (let i = 0; i < 4; i += 1) {
        typeWord(harness, "chat", 500);
      }
      const delayAfterSpeedUp = elapsedUntilAnnounced(harness);
      expect(delayAfterSpeedUp).toBeLessThan(initialDelay);

      for (let i = 0; i < 4; i += 1) {
        typeWord(harness, "chat", 3000);
      }
      const delayAfterSlowDown = elapsedUntilAnnounced(harness);
      expect(delayAfterSlowDown).toBeGreaterThan(delayAfterSpeedUp);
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
      };

      harness.startSession.execute({ wordCount: words.length });
      let view = harness.tick.execute();
      for (const text of typed) {
        for (const char of text) {
          harness.clock.advance(120);
          harness.onKeystroke.execute(char === "\b" ? "Backspace" : char);
          harness.tick.execute();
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
      harness.tick.execute();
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
    const { startSession, press, tick, source, speech } = createHarness(["chat", "chien", "loup", "lynx"]);
    startSession.execute({ wordCount: 4 });
    const before = press("chat");
    source.failOnCall = 2;

    expect(() => press(" ")).toThrow("The word source is unavailable");
    expect(tick.execute()).toEqual(before);
    expect(speech.spoken).toEqual(["chat", "chien"]);

    expect(press(" ")).toMatchObject({ currentWord: "chien", upcomingWord: "loup", completedCount: 1 });
    expect(source.calls).toBe(3);
  });

  it("leaves the word unvalidated when the source returns an invalid word", () => {
    const { startSession, press, tick } = createHarness(["chat", "chien", "deux mots", "loup"]);
    startSession.execute({ wordCount: 4 });
    const before = press("chat");

    expect(() => press(" ")).toThrow(RangeError);
    expect(tick.execute()).toEqual(before);

    expect(press(" ")).toMatchObject({ currentWord: "chien", upcomingWord: "loup", completedCount: 1 });
  });

  it("draws exactly 30 words over a default session", () => {
    const harness = createHarness(Array.from({ length: 40 }, () => "chat"));
    harness.startSession.execute();
    let view = harness.tick.execute();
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
