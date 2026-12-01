import { describe, expect, it } from "vitest";
import { createHarness } from "./test-fakes";

describe("StartSession", () => {
  it("speaks the first word right away", () => {
    const { startSession, speech } = createHarness(["chat", "chien", "loup"]);
    startSession.execute({ wordCount: 3 });
    expect(speech.spoken).toEqual(["chat"]);
  });

  it("returns the initial view", () => {
    const { startSession } = createHarness(["chat", "chien", "loup"]);
    expect(startSession.execute({ wordCount: 3 })).toEqual({
      currentWord: "chat",
      currentWordSpoken: true,
      typed: "",
      charStates: [],
      upcomingWord: "chien",
      upcomingWordSpoken: true,
      upcomingAnnounced: false,
      completedCount: 0,
      wordCount: 3,
      liveWpm: 0,
      accuracy: 1,
      finished: false,
    });
  });

  it("draws the first word and the upcoming one from the source", () => {
    const { startSession, source } = createHarness(["chat", "chien", "loup"]);
    startSession.execute({ wordCount: 3 });
    expect(source.calls).toBe(2);
  });

  it("defaults to 30 words", () => {
    const { startSession } = createHarness(["chat", "chien", "loup", "lynx"]);
    expect(startSession.execute().wordCount).toBe(30);
    expect(startSession.execute({}).wordCount).toBe(30);
  });

  it("draws no upcoming word for a single-word session", () => {
    const { startSession, source, speech } = createHarness(["chat"]);
    const view = startSession.execute({ wordCount: 1 });
    expect(view.upcomingWord).toBeUndefined();
    expect(source.calls).toBe(1);
    expect(speech.spoken).toEqual(["chat"]);
  });

  it("announces the upcoming word immediately when the first word has one letter", () => {
    const { startSession, speech } = createHarness(["à", "chien", "loup"]);
    const view = startSession.execute({ wordCount: 3 });
    expect(speech.spoken).toEqual(["à", "chien"]);
    expect(view.upcomingAnnounced).toBe(true);
  });

  it("replaces a session in progress", () => {
    const { startSession, press, speech } = createHarness(["chat", "chien", "loup", "lynx"]);
    startSession.execute({ wordCount: 3 });
    press("ch");
    const view = startSession.execute({ wordCount: 2 });
    expect(view).toMatchObject({
      currentWord: "loup",
      typed: "",
      upcomingWord: "lynx",
      upcomingAnnounced: false,
      completedCount: 0,
      wordCount: 2,
      accuracy: 1,
    });
    expect(speech.spoken).toEqual(["chat", "loup"]);
  });

  it("restarts after a finished session", () => {
    const { startSession, press, speech } = createHarness(["chat", "loup"]);
    startSession.execute({ wordCount: 1 });
    expect(press("chat ")?.finished).toBe(true);
    const view = startSession.execute({ wordCount: 1 });
    expect(view).toMatchObject({ currentWord: "loup", finished: false, completedCount: 0 });
    expect(view.summary).toBeUndefined();
    expect(speech.spoken).toEqual(["chat", "loup"]);
  });
});

describe("StartSession — failures leave everything untouched", () => {
  it.each([0, -3, 2.5, Number.NaN])("rejects a word count of %s without drawing any word", (wordCount) => {
    const { startSession, source, speech, view } = createHarness(["chat", "chien"]);
    expect(() => startSession.execute({ wordCount })).toThrow(RangeError);
    expect(source.calls).toBe(0);
    expect(speech.spoken).toEqual([]);
    expect(view()).toBeUndefined();
  });

  it("speaks nothing and keeps the session in progress when the second draw fails", () => {
    const { startSession, press, view, source, speech } = createHarness(["chat", "chien", "loup", "lynx"]);
    startSession.execute({ wordCount: 2 });
    const before = press("c");
    source.failOnCall = 3;

    expect(() => startSession.execute({ wordCount: 2 })).toThrow("The word source is unavailable");
    expect(speech.spoken).toEqual(["chat"]);
    expect(view()).toEqual(before);
  });

  it("speaks nothing when the source returns an invalid upcoming word", () => {
    const { startSession, speech, view } = createHarness(["chat", "deux mots"]);
    expect(() => startSession.execute({ wordCount: 2 })).toThrow(RangeError);
    expect(speech.spoken).toEqual([]);
    expect(view()).toBeUndefined();
  });

  it("restarts cleanly when the upcoming word was already announced", () => {
    const { startSession, press, speech } = createHarness(["chat", "chien", "loup", "lynx"]);
    startSession.execute({ wordCount: 2 });
    expect(press("cha")?.upcomingAnnounced).toBe(true);
    const view = startSession.execute({ wordCount: 2 });
    expect(view).toMatchObject({ currentWord: "loup", typed: "", upcomingWord: "lynx", upcomingAnnounced: false });
    expect(speech.spoken).toEqual(["chat", "chien", "loup"]);
    expect(press("lou")?.upcomingAnnounced).toBe(true);
    expect(speech.spoken).toEqual(["chat", "chien", "loup", "lynx"]);
  });
});
