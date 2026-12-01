import { describe, expect, it } from "vitest";
import { DEFAULT_WORD_COUNT, TypingSession, assertValidWordCount } from "./typing-session";
import { Word } from "./word";

function typeText(session: TypingSession, text: string, now: number): void {
  for (const char of text) {
    session.type(char, now);
  }
}

/** Types a whole word at `startAt` and validates it at `endAt`. */
function completeWord(session: TypingSession, text: string, startAt: number, endAt: number): void {
  typeText(session, text, startAt);
  session.validate(endAt);
}

describe("TypingSession", () => {
  describe("creation", () => {
    it("starts on the first word with nothing typed", () => {
      const session = TypingSession.start(Word.of("chat"), 3);
      expect(session.currentWord?.text).toBe("chat");
      expect(session.buffer).toBe("");
      expect(session.typedCount).toBe(0);
      expect(session.wordCount).toBe(3);
      expect(session.completedCount).toBe(0);
      expect(session.history).toEqual([]);
      expect(session.upcoming).toBeUndefined();
      expect(session.upcomingAnnounced).toBe(false);
      expect(session.isFinished).toBe(false);
    });

    it("defaults to 30 words", () => {
      expect(DEFAULT_WORD_COUNT).toBe(30);
      expect(TypingSession.start(Word.of("chat")).wordCount).toBe(30);
    });

    it.each([0, -1, 2.5, Number.NaN])("rejects a word count of %s", (wordCount) => {
      expect(() => TypingSession.start(Word.of("chat"), wordCount)).toThrow(RangeError);
    });
  });

  describe("typing", () => {
    it("appends correct characters to the buffer", () => {
      const session = TypingSession.start(Word.of("chat"), 2);
      typeText(session, "cha", 100);
      expect(session.buffer).toBe("cha");
      expect(session.typedCount).toBe(3);
      expect(session.totalKeystrokes).toBe(3);
      expect(session.correctKeystrokes).toBe(3);
    });

    it("counts a wrong character as an error without blocking", () => {
      const session = TypingSession.start(Word.of("chat"), 2);
      typeText(session, "cxat", 0);
      expect(session.buffer).toBe("cxat");
      expect(session.totalKeystrokes).toBe(4);
      expect(session.correctKeystrokes).toBe(3);
      expect(session.isFinished).toBe(false);
    });

    it("counts characters typed beyond the word length as errors", () => {
      const session = TypingSession.start(Word.of("le"), 2);
      typeText(session, "lexx", 0);
      expect(session.buffer).toBe("lexx");
      expect(session.totalKeystrokes).toBe(4);
      expect(session.correctKeystrokes).toBe(2);
    });

    it("ignores an empty input", () => {
      const session = TypingSession.start(Word.of("le"), 2);
      session.type("", 50);
      expect(session.totalKeystrokes).toBe(0);
    });
  });

  describe("backspace", () => {
    it("removes the last character of the buffer", () => {
      const session = TypingSession.start(Word.of("chat"), 2);
      typeText(session, "chx", 0);
      session.backspace(0);
      expect(session.buffer).toBe("ch");
    });

    it("keeps counted errors and is not a keystroke", () => {
      const session = TypingSession.start(Word.of("chat"), 2);
      typeText(session, "chx", 0);
      session.backspace(0);
      session.type("a", 10);
      expect(session.totalKeystrokes).toBe(4);
      expect(session.correctKeystrokes).toBe(3);
    });

    it("does nothing on an empty buffer", () => {
      const session = TypingSession.start(Word.of("chat"), 2);
      session.backspace(0);
      expect(session.buffer).toBe("");
      expect(session.totalKeystrokes).toBe(0);
    });

    it("removes a whole astral character", () => {
      const session = TypingSession.start(Word.of("a𝄞"), 2);
      typeText(session, "a𝄞", 0);
      session.backspace(0);
      expect(session.buffer).toBe("a");
    });
  });

  describe("upcoming word", () => {
    it("holds the upcoming word and its announced flag", () => {
      const session = TypingSession.start(Word.of("chat"), 2);
      expect(session.expectsUpcoming).toBe(true);
      session.setUpcoming(Word.of("chien"));
      expect(session.upcoming?.text).toBe("chien");
      expect(session.upcomingAnnounced).toBe(false);
      session.markUpcomingAnnounced();
      expect(session.upcomingAnnounced).toBe(true);
    });

    it("resets the announced flag when the upcoming word is replaced", () => {
      const session = TypingSession.start(Word.of("chat"), 2);
      session.setUpcoming(Word.of("chien"));
      session.markUpcomingAnnounced();
      session.setUpcoming(Word.of("loup"));
      expect(session.upcomingAnnounced).toBe(false);
    });

    it("refuses to mark an announcement without an upcoming word", () => {
      const session = TypingSession.start(Word.of("chat"), 2);
      expect(() => session.markUpcomingAnnounced()).toThrow();
    });

    it("has no upcoming word on the last word", () => {
      const session = TypingSession.start(Word.of("chat"), 1);
      expect(session.expectsUpcoming).toBe(false);
      expect(() => session.setUpcoming(Word.of("chien"))).toThrow();
    });
  });

  describe("validation", () => {
    it("ignores the space on an empty buffer", () => {
      const session = TypingSession.start(Word.of("chat"), 2);
      session.validate(100);
      expect(session.history).toEqual([]);
      expect(session.totalKeystrokes).toBe(0);
      expect(session.currentWord?.text).toBe("chat");
    });

    it("ignores the space after the buffer was emptied with backspace", () => {
      const session = TypingSession.start(Word.of("chat"), 2);
      session.type("x", 0);
      session.backspace(0);
      session.validate(100);
      expect(session.history).toEqual([]);
      expect(session.totalKeystrokes).toBe(1);
    });

    it("records a correct word and counts the space as a correct keystroke", () => {
      const session = TypingSession.start(Word.of("chat"), 2);
      session.setUpcoming(Word.of("chien"));
      completeWord(session, "chat", 1000, 2000);
      expect(session.history).toHaveLength(1);
      expect(session.history[0]).toMatchObject({ typed: "chat", startedAt: 1000, endedAt: 2000, correct: true });
      expect(session.history[0]?.word.text).toBe("chat");
      expect(session.totalKeystrokes).toBe(5);
      expect(session.correctKeystrokes).toBe(5);
    });

    it("records a mistyped word and counts the space as an error", () => {
      const session = TypingSession.start(Word.of("chat"), 2);
      session.setUpcoming(Word.of("chien"));
      completeWord(session, "cha", 1000, 2000);
      expect(session.history[0]).toMatchObject({ typed: "cha", correct: false });
      expect(session.totalKeystrokes).toBe(4);
      expect(session.correctKeystrokes).toBe(3);
    });

    it("moves on to the upcoming word", () => {
      const session = TypingSession.start(Word.of("chat"), 3);
      session.setUpcoming(Word.of("chien"));
      session.markUpcomingAnnounced();
      completeWord(session, "chat", 1000, 2000);
      expect(session.currentWord?.text).toBe("chien");
      expect(session.buffer).toBe("");
      expect(session.completedCount).toBe(1);
      expect(session.upcoming).toBeUndefined();
      expect(session.upcomingAnnounced).toBe(false);
    });

    it("starts each following word when the previous one is validated", () => {
      const session = TypingSession.start(Word.of("chat"), 3);
      session.setUpcoming(Word.of("chien"));
      completeWord(session, "chat", 1000, 2000);
      session.setUpcoming(Word.of("loup"));
      completeWord(session, "chien", 2400, 3500);
      expect(session.history[1]).toMatchObject({ startedAt: 2000, endedAt: 3500 });
    });

    it("refuses to validate a non-final word while the upcoming word is unknown", () => {
      const session = TypingSession.start(Word.of("chat"), 2);
      typeText(session, "chat", 0);
      expect(() => session.validate(500)).toThrow();
      expect(session.history).toEqual([]);
      expect(session.buffer).toBe("chat");
      expect(session.totalKeystrokes).toBe(4);
    });
  });

  describe("end of session", () => {
    function finishedSession(): TypingSession {
      const session = TypingSession.start(Word.of("chat"), 2);
      session.setUpcoming(Word.of("chien"));
      completeWord(session, "chat", 1000, 2000);
      completeWord(session, "chien", 2100, 3200);
      return session;
    }

    it("finishes when the last word is validated", () => {
      const session = TypingSession.start(Word.of("chat"), 2);
      session.setUpcoming(Word.of("chien"));
      completeWord(session, "chat", 1000, 2000);
      expect(session.isFinished).toBe(false);
      completeWord(session, "chien", 2100, 3200);
      expect(session.isFinished).toBe(true);
      expect(session.completedCount).toBe(2);
      expect(session.history).toHaveLength(2);
    });

    it("has no current word once finished", () => {
      const session = finishedSession();
      expect(session.currentWord).toBeUndefined();
      expect(session.buffer).toBe("");
      expect(session.expectsUpcoming).toBe(false);
    });

    it("ignores typing, backspace and validation once finished", () => {
      const session = finishedSession();
      const keystrokes = session.totalKeystrokes;
      session.type("x", 4000);
      session.backspace(0);
      session.validate(5000);
      expect(session.buffer).toBe("");
      expect(session.totalKeystrokes).toBe(keystrokes);
      expect(session.history).toHaveLength(2);
    });

    it("finishes a single-word session", () => {
      const session = TypingSession.start(Word.of("chat"), 1);
      completeWord(session, "chat", 0, 1000);
      expect(session.isFinished).toBe(true);
    });
  });

  describe("accuracy", () => {
    it("is 1 before any keystroke", () => {
      expect(TypingSession.start(Word.of("chat"), 2).accuracy).toBe(1);
    });

    it("is the share of correct keystrokes, spaces included", () => {
      const session = TypingSession.start(Word.of("chat"), 1);
      // c ✓, x ✗, backspace, h ✓, a ✓, t ✓, space ✓ → 5 correct out of 6.
      typeText(session, "cx", 0);
      session.backspace(0);
      typeText(session, "hat", 0);
      session.validate(1000);
      expect(session.accuracy).toBeCloseTo(5 / 6);
    });

    it("drops when a word is validated with a mistake", () => {
      const session = TypingSession.start(Word.of("chat"), 1);
      completeWord(session, "chxt", 0, 1000);
      // 3 correct letters out of 4, plus an incorrect space.
      expect(session.accuracy).toBeCloseTo(3 / 5);
    });
  });

  describe("speed", () => {
    it("has a net WPM of 0 before any word is validated", () => {
      const session = TypingSession.start(Word.of("chat"), 2);
      session.type("c", 0);
      expect(session.netWpm).toBe(0);
      expect(session.netWpmSeries).toEqual([]);
    });

    it("averages net WPM from the first keystroke to the last validation", () => {
      const session = TypingSession.start(Word.of("chat"), 2);
      session.setUpcoming(Word.of("loup"));
      completeWord(session, "chat", 1000, 2000);
      completeWord(session, "loup", 2500, 4000);
      // 10 net characters = 2 standard words in 3 s.
      expect(session.netWpm).toBeCloseTo(40);
    });

    it("does not credit mistyped words in the net WPM", () => {
      const session = TypingSession.start(Word.of("chat"), 2);
      session.setUpcoming(Word.of("loup"));
      completeWord(session, "chat", 1000, 2000);
      completeWord(session, "louo", 2500, 4000);
      expect(session.netWpm).toBeCloseTo(20);
    });

    it("exposes the net WPM of each word in order", () => {
      const session = TypingSession.start(Word.of("chat"), 3);
      session.setUpcoming(Word.of("loup"));
      completeWord(session, "chat", 1000, 2000);
      session.setUpcoming(Word.of("lynx"));
      completeWord(session, "louo", 2500, 4000);
      completeWord(session, "lynx", 4100, 6000);
      const series = session.netWpmSeries;
      expect(series).toHaveLength(3);
      expect(series[0]).toBeCloseTo(60);
      expect(series[1]).toBe(0);
      expect(series[2]).toBeCloseTo(30);
    });
  });

  describe("accented words", () => {
    it("accepts precomposed accented characters", () => {
      const session = TypingSession.start(Word.of("été"), 1);
      completeWord(session, "été", 0, 1000);
      expect(session.history[0]?.correct).toBe(true);
      expect(session.accuracy).toBe(1);
      expect(session.totalKeystrokes).toBe(4);
    });

    it("accepts characters entered in decomposed (NFD) form", () => {
      const session = TypingSession.start(Word.of("été"), 1);
      session.type("e\u0301", 0);
      session.type("t", 0);
      session.type("e\u0301", 0);
      expect(session.buffer).toBe("été");
      expect(session.typedCount).toBe(3);
      session.validate(1000);
      expect(session.history[0]).toMatchObject({ typed: "été", correct: true });
      expect(session.accuracy).toBe(1);
    });

    it("composes a combining mark that arrives as its own keystroke", () => {
      const session = TypingSession.start(Word.of("été"), 1);
      session.type("e", 0);
      session.type("\u0301", 0);
      expect(session.buffer).toBe("é");
      expect(session.typedCount).toBe(1);
      expect(session.totalKeystrokes).toBe(1);
      expect(session.correctKeystrokes).toBe(1);
      expect(session.accuracy).toBe(1);
      typeText(session, "té", 0);
      session.validate(1000);
      expect(session.history[0]?.correct).toBe(true);
      expect(session.totalKeystrokes).toBe(4);
      expect(session.accuracy).toBe(1);
    });

    it("turns a correct keystroke into an error when a combining mark makes it wrong", () => {
      const session = TypingSession.start(Word.of("ete"), 1);
      session.type("e", 0);
      expect(session.correctKeystrokes).toBe(1);
      session.type("\u0301", 0);
      expect(session.buffer).toBe("é");
      expect(session.totalKeystrokes).toBe(1);
      expect(session.correctKeystrokes).toBe(0);
      expect(session.accuracy).toBe(0);
    });

    it("keeps an error when the composed character is still wrong", () => {
      const session = TypingSession.start(Word.of("été"), 1);
      session.type("e", 0);
      session.type("\u0300", 0);
      expect(session.buffer).toBe("è");
      expect(session.totalKeystrokes).toBe(1);
      expect(session.correctKeystrokes).toBe(0);
    });

    it("re-evaluates the right keystroke after a backspace", () => {
      const session = TypingSession.start(Word.of("éé"), 1);
      typeText(session, "éex", 0);
      session.backspace(0);
      session.type("\u0301", 0);
      expect(session.buffer).toBe("éé");
      // é ✓, e ✗ → ✓ once composed, x ✗.
      expect(session.totalKeystrokes).toBe(3);
      expect(session.correctKeystrokes).toBe(2);
    });

    it("counts an unaccented letter as an error", () => {
      const session = TypingSession.start(Word.of("été"), 1);
      completeWord(session, "ete", 0, 1000);
      expect(session.history[0]?.correct).toBe(false);
      expect(session.correctKeystrokes).toBe(1);
      expect(session.totalKeystrokes).toBe(4);
    });
  });
});

describe("assertValidWordCount", () => {
  it.each([1, 2, 30])("accepts %s", (wordCount) => {
    expect(() => assertValidWordCount(wordCount)).not.toThrow();
  });

  it.each([0, -1, 2.5, Number.NaN, Number.POSITIVE_INFINITY])("rejects %s", (wordCount) => {
    expect(() => assertValidWordCount(wordCount)).toThrow(RangeError);
  });
});

describe("TypingSession — keystroke log", () => {
  it("is empty before any keystroke", () => {
    expect(TypingSession.start(Word.of("chat"), 1).keystrokes).toEqual([]);
  });

  it("records each typed character with what was expected and when", () => {
    const session = TypingSession.start(Word.of("chat"), 1);
    session.type("c", 1000);
    session.type("x", 1180);
    session.type("a", 1400);
    expect(session.keystrokes).toEqual([
      { expected: "c", typed: "c", correct: true, aligned: true, at: 1000, sincePreviousMs: undefined },
      { expected: "h", typed: "x", correct: false, aligned: true, at: 1180, sincePreviousMs: 180 },
      { expected: "a", typed: "a", correct: true, aligned: false, at: 1400, sincePreviousMs: 220 },
    ]);
  });

  it("starts the first word at its first keystroke", () => {
    const session = TypingSession.start(Word.of("chat"), 1);
    session.type("c", 1234);
    typeText(session, "hat", 1500);
    session.validate(2000);
    expect(session.history[0]).toMatchObject({ startedAt: 1234, endedAt: 2000 });
  });

  it("has no expected letter for characters typed beyond the word", () => {
    const session = TypingSession.start(Word.of("le"), 1);
    typeText(session, "lex", 0);
    expect(session.keystrokes[2]).toEqual({
      expected: undefined,
      typed: "x",
      correct: false,
      aligned: true,
      at: 0,
      sincePreviousMs: 0,
    });
  });

  it("records accented letters as NFC characters, however they are entered", () => {
    const session = TypingSession.start(Word.of("été"), 1);
    session.type("e\u0301", 10);
    expect(session.keystrokes).toEqual([
      { expected: "é", typed: "é", correct: true, aligned: true, at: 10, sincePreviousMs: undefined },
    ]);
  });

  it("updates the last entry when a combining mark merges with the previous character", () => {
    const session = TypingSession.start(Word.of("été"), 1);
    session.type("e", 100);
    session.type("\u0301", 250);
    expect(session.keystrokes).toEqual([
      { expected: "é", typed: "é", correct: true, aligned: true, at: 100, sincePreviousMs: undefined },
    ]);
    session.type("t", 400);
    // The mark is no entry of its own, but it is the key actually pressed before the « t ».
    expect(session.keystrokes[1]).toMatchObject({ expected: "t", typed: "t", sincePreviousMs: 150 });
  });

  it("turns the last entry into an error when a combining mark makes it wrong", () => {
    const session = TypingSession.start(Word.of("le"), 1);
    typeText(session, "le", 0);
    session.type("\u0301", 0);
    expect(session.keystrokes).toHaveLength(2);
    expect(session.keystrokes[1]).toMatchObject({ expected: "e", typed: "é", correct: false });
  });

  it("updates the entry of the character a mark merges with, even after a Backspace", () => {
    const session = TypingSession.start(Word.of("été"), 1);
    typeText(session, "ex", 0);
    session.backspace(0);
    session.type("\u0301", 0);
    expect(session.keystrokes.map((key) => key.typed)).toEqual(["é", "x"]);
    expect(session.keystrokes.map((key) => key.correct)).toEqual([true, false]);
  });

  it("keeps the log on Backspace and records the retyped character as a new entry", () => {
    const session = TypingSession.start(Word.of("chat"), 1);
    session.type("c", 0);
    session.type("x", 100);
    session.backspace(250);
    session.type("h", 400);
    expect(session.keystrokes.map((key) => [key.expected, key.typed, key.correct])).toEqual([
      ["c", "c", true],
      ["h", "x", false],
      ["h", "h", true],
    ]);
    // Timed from the Backspace, the key actually pressed before it.
    expect(session.keystrokes[2]?.sincePreviousMs).toBe(150);
  });

  it("does not take a Backspace on an empty buffer as a time reference", () => {
    const session = TypingSession.start(Word.of("chat"), 1);
    session.backspace(500);
    session.type("c", 800);
    expect(session.keystrokes[0]?.sincePreviousMs).toBeUndefined();
  });

  it("does not log the validating space, but times the next letter from it", () => {
    const session = TypingSession.start(Word.of("le"), 2);
    session.setUpcoming(Word.of("chat"));
    session.type("l", 0);
    session.type("e", 150);
    session.validate(400);
    session.type("c", 1000);
    expect(session.keystrokes.map((key) => key.typed)).toEqual(["l", "e", "c"]);
    expect(session.keystrokes[2]).toEqual({
      expected: "c",
      typed: "c",
      correct: true,
      aligned: true,
      at: 1000,
      sincePreviousMs: 600,
    });
  });

  it("does not use an ignored space as a time reference", () => {
    const session = TypingSession.start(Word.of("le"), 1);
    session.type("l", 0);
    session.backspace(200);
    session.validate(500);
    session.type("l", 800);
    expect(session.keystrokes[1]?.sincePreviousMs).toBe(600);
  });

  it("stops logging once the session is finished", () => {
    const session = TypingSession.start(Word.of("le"), 1);
    typeText(session, "le", 0);
    session.validate(100);
    session.type("x", 200);
    expect(session.keystrokes).toHaveLength(2);
  });

  describe("alignment", () => {
    const aligned = (session: TypingSession) => session.keystrokes.map((key) => key.aligned);

    it("is kept while every previous position of the buffer is correct", () => {
      const session = TypingSession.start(Word.of("chat"), 1);
      typeText(session, "chat", 0);
      expect(aligned(session)).toEqual([true, true, true, true]);
    });

    it("still holds for the wrong keystroke itself, and is lost after it", () => {
      const session = TypingSession.start(Word.of("bonjour"), 1);
      typeText(session, "bnjour", 0);
      expect(aligned(session)).toEqual([true, true, false, false, false, false]);
    });

    it("is lost after an inserted character, even when the following ones look right", () => {
      const session = TypingSession.start(Word.of("bonjour"), 1);
      typeText(session, "bxonjour", 0);
      expect(aligned(session)).toEqual([true, true, false, false, false, false, false, false]);
    });

    it("comes back once the mistake is erased", () => {
      const session = TypingSession.start(Word.of("bonjour"), 1);
      typeText(session, "bnj", 0);
      session.backspace(0);
      session.backspace(0);
      typeText(session, "on", 0);
      expect(aligned(session)).toEqual([true, true, false, true, true]);
    });

    it("starts afresh with each word", () => {
      const session = TypingSession.start(Word.of("le"), 2);
      session.setUpcoming(Word.of("chat"));
      typeText(session, "xe", 0);
      session.validate(10);
      typeText(session, "ch", 20);
      expect(aligned(session)).toEqual([true, false, true, true]);
    });

    it("is lost for what follows a letter that a combining mark made wrong", () => {
      const session = TypingSession.start(Word.of("le"), 1);
      session.type("l", 0);
      session.type("\u0301", 0);
      session.type("e", 0);
      expect(aligned(session)).toEqual([true, false]);
    });
  });
});
