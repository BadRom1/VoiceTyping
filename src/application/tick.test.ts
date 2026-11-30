import { describe, expect, it } from "vitest";
import { PacingPolicy } from "../domain";
import { createHarness } from "./test-fakes";

// With the default policy (30 WPM at start, ratio 0.4) a 4-letter word is announced after 800 ms.
describe("Tick", () => {
  it("returns nothing without a session", () => {
    const { tick, speech } = createHarness([]);
    expect(tick.execute()).toBeUndefined();
    expect(speech.spoken).toEqual([]);
  });

  it("returns the current view", () => {
    const { startSession, tick } = createHarness(["chat", "chien", "loup"]);
    const started = startSession.execute({ wordCount: 3 });
    expect(tick.execute()).toEqual(started);
  });

  it("does not announce on time before the first keystroke of the first word", () => {
    const { startSession, tick, clock, speech } = createHarness(["chat", "chien", "loup"]);
    startSession.execute({ wordCount: 3 });
    clock.advance(60_000);
    expect(tick.execute()?.upcomingAnnounced).toBe(false);
    expect(speech.spoken).toEqual(["chat"]);
  });

  it("does not announce before the delay has elapsed", () => {
    const { startSession, tick, press, clock, speech } = createHarness(["chat", "chien", "loup"]);
    startSession.execute({ wordCount: 3 });
    clock.advance(5000);
    press("c");
    clock.advance(799);
    expect(tick.execute()?.upcomingAnnounced).toBe(false);
    expect(speech.spoken).toEqual(["chat"]);
  });

  it("announces the upcoming word once the delay has elapsed", () => {
    const { startSession, tick, press, clock, speech } = createHarness(["chat", "chien", "loup"]);
    startSession.execute({ wordCount: 3 });
    clock.advance(5000);
    press("c");
    clock.advance(800);
    expect(tick.execute()?.upcomingAnnounced).toBe(true);
    expect(speech.spoken).toEqual(["chat", "chien"]);
  });

  it("announces the upcoming word only once", () => {
    const { startSession, tick, press, clock, speech } = createHarness(["chat", "chien", "loup"]);
    startSession.execute({ wordCount: 3 });
    press("c");
    clock.advance(1000);
    tick.execute();
    clock.advance(1000);
    tick.execute();
    tick.execute();
    expect(speech.spoken).toEqual(["chat", "chien"]);
  });

  it("times the following words from the validation of the previous one", () => {
    const { startSession, tick, press, clock, speech } = createHarness(["chat", "chien", "loup"]);
    startSession.execute({ wordCount: 3 });
    press("chat");
    clock.advance(2000);
    press(" ");
    expect(speech.spoken).toEqual(["chat", "chien"]);
    // "chien" (6 chars with its space) at 30 WPM lasts 2400 ms: announced ~960 ms after the validation.
    clock.advance(950);
    expect(tick.execute()?.upcomingAnnounced).toBe(false);
    clock.advance(20);
    expect(tick.execute()?.upcomingAnnounced).toBe(true);
    expect(speech.spoken).toEqual(["chat", "chien", "loup"]);
  });

  it("has nothing to announce on the last word", () => {
    const { startSession, tick, press, clock, speech } = createHarness(["chat", "chien"]);
    startSession.execute({ wordCount: 2 });
    press("chat ");
    clock.advance(60_000);
    expect(tick.execute()).toMatchObject({ currentWord: "chien", upcomingAnnounced: false });
    expect(speech.spoken).toEqual(["chat", "chien"]);
  });

  it("keeps returning the final view once the session is finished", () => {
    const { startSession, tick, press, clock, speech } = createHarness(["chat"]);
    startSession.execute({ wordCount: 1 });
    clock.advance(1000);
    const finished = press("chat ");
    clock.advance(5000);
    expect(tick.execute()).toEqual(finished);
    expect(speech.spoken).toEqual(["chat"]);
  });
});

describe("Tick with an announce ratio of 0", () => {
  it("still waits for the first keystroke before announcing the upcoming word", () => {
    const harness = createHarness(["chat", "chien", "loup"], new PacingPolicy({ announceRatio: 0 }));
    expect(harness.startSession.execute({ wordCount: 3 }).upcomingAnnounced).toBe(false);
    harness.clock.advance(5000);
    expect(harness.tick.execute()?.upcomingAnnounced).toBe(false);
    expect(harness.speech.spoken).toEqual(["chat"]);

    expect(harness.press("c")?.upcomingAnnounced).toBe(true);
    expect(harness.speech.spoken).toEqual(["chat", "chien"]);
  });
});
