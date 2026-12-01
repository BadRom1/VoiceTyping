import { describe, expect, it } from "vitest";
import { PacingPolicy, type LessonItem } from "../domain";
import { createHarness, HARNESS_ACCENTS, type Harness } from "./test-fakes";

/** AZERTY level 1 (f, j): two flawless sequences give 5 attempts to each letter. */
const PASSING = ["fjfjf", "jfjfj"];

/** A sequence of letters: shown, not dictated. */
const drill = (text: string): LessonItem => ({ text, spoken: false });

function learningHarness(lessonScript: readonly (string | LessonItem)[] = PASSING, script: readonly string[] = []): Harness {
  return createHarness(script, new PacingPolicy(), lessonScript);
}

function startLearning(harness: Harness, wordCount = 2, layout: "azerty" | "qwerty" | "ergol" = "azerty") {
  return harness.startSession.execute({ wordCount, learning: { layout } });
}

describe("StartSession in learning mode", () => {
  it("draws its words from the lesson source, with the lesson of the first level", () => {
    const harness = learningHarness();
    const view = startLearning(harness);
    expect(view.currentWord).toBe("fjfjf");
    expect(view.upcomingWord).toBe("jfjfj");
    expect(harness.source.calls).toBe(0);
    expect(harness.lessonSource.calls).toBe(2);
    expect(harness.lessonSource.lessons[0]).toBe(harness.curricula.azerty.lesson(1));
    expect(harness.lessonSource.lessons[1]).toBe(harness.curricula.azerty.lesson(1));
  });

  it("describes the lesson in the view", () => {
    const view = startLearning(learningHarness());
    expect(view.learning).toStrictEqual({ layout: "azerty", level: 1, levelCount: 16, unlocked: ["f", "j"], focus: ["f", "j"] });
  });

  it("uses the stored level of the chosen layout", () => {
    const harness = learningHarness(["nrnr", "etet"]);
    harness.learningStore.data = { version: 1, levels: { azerty: 5, ergol: 2 } };
    const view = startLearning(harness, 2, "ergol");
    expect(view.learning).toStrictEqual({ layout: "ergol", level: 2, levelCount: 16, unlocked: ["n", "r", "e", "t"], focus: ["e", "t"] });
    expect(harness.lessonSource.lessons[0]).toBe(harness.curricula.ergol.lesson(2));
  });

  it.each([
    ["nothing", undefined],
    ["garbage", "level 3"],
    ["another version", { version: 7, levels: { azerty: 3 } }],
    ["an invalid level", { version: 1, levels: { azerty: -3 } }],
  ])("starts at level 1 when the store holds %s", (_label, data) => {
    const harness = learningHarness();
    harness.learningStore.data = data;
    expect(startLearning(harness).learning?.level).toBe(1);
  });

  it("bounds a stored level beyond the last one", () => {
    const harness = learningHarness();
    harness.learningStore.data = { version: 1, levels: { azerty: 99 } };
    const view = startLearning(harness);
    expect(view.learning?.level).toBe(16);
    expect(view.learning?.focus).toEqual(HARNESS_ACCENTS);
  });

  it("starts at level 1 when the store throws", () => {
    const harness = learningHarness();
    harness.learningStore.load = () => {
      throw new Error("storage is broken");
    };
    expect(startLearning(harness).learning?.level).toBe(1);
  });

  it("speaks the first word like any session", () => {
    const harness = learningHarness();
    startLearning(harness);
    expect(harness.speech.spoken).toEqual(["fjfjf"]);
  });

  it("does not speak a first word that is a sequence of letters, and says so in the view", () => {
    const harness = learningHarness([drill("fjfjf"), "jfjfj"]);
    const view = startLearning(harness);
    expect(harness.speech.spoken).toEqual([]);
    expect(view.currentWord).toBe("fjfjf");
    expect(view.currentWordSpoken).toBe(false);
    expect(view.upcomingWordSpoken).toBe(true);
  });

  it("tells that the words of a lesson are spoken when they are", () => {
    const view = startLearning(learningHarness(["fjfjf", drill("jfjfj")]));
    expect(view.currentWordSpoken).toBe(true);
    expect(view.upcomingWordSpoken).toBe(false);
  });

  it("has no upcoming word to qualify on a single-word session", () => {
    const view = startLearning(learningHarness([drill("fj")]), 1);
    expect(view.upcomingWord).toBeUndefined();
    expect("upcomingWordSpoken" in view).toBe(false);
  });

  it("leaves no session behind when the lesson source fails", () => {
    const harness = learningHarness();
    harness.lessonSource.failOnCall = 1;
    expect(() => startLearning(harness)).toThrow("unavailable");
    expect(harness.store.current).toBeUndefined();
    expect(harness.speech.spoken).toEqual([]);
  });

  it("keeps the dictation untouched without the learning request", () => {
    const harness = learningHarness(PASSING, ["chat", "chien"]);
    const view = harness.startSession.execute({ wordCount: 2 });
    expect(view.currentWord).toBe("chat");
    expect(view.currentWordSpoken).toBe(true);
    expect(view.upcomingWordSpoken).toBe(true);
    expect(harness.speech.spoken).toEqual(["chat"]);
    expect(view.learning).toBeUndefined();
    expect(harness.lessonSource.calls).toBe(0);
    expect(harness.learningStore.loads).toBe(0);
    const finished = harness.press("chat chien ");
    expect(finished?.finished).toBe(true);
    expect(finished?.summary?.learning).toBeUndefined();
    expect(harness.learningStore.saved).toEqual([]);
    expect(harness.learningStore.loads).toBe(0);
  });
});

describe("OnKeystroke in learning mode", () => {
  it("draws the following words from the lesson source of the session", () => {
    const harness = learningHarness(["fj", "jf", "ffj", "jjf"], ["chat"]);
    startLearning(harness, 4);
    const view = harness.press("fj ");
    expect(view?.currentWord).toBe("jf");
    expect(view?.upcomingWord).toBe("ffj");
    expect(harness.lessonSource.calls).toBe(3);
    expect(harness.source.calls).toBe(0);
    expect(harness.lessonSource.lessons[2]).toBe(harness.curricula.azerty.lesson(1));
  });

  it("marks an upcoming sequence of letters as announced without speaking it", () => {
    const harness = learningHarness(["fjfj", drill("jfjf"), "ffj"]);
    startLearning(harness, 3);
    const view = harness.press("fjf");
    expect(view?.upcomingWord).toBe("jfjf");
    expect(view?.upcomingAnnounced).toBe(true);
    expect(view?.upcomingWordSpoken).toBe(false);
    expect(harness.speech.spoken).toEqual(["fjfj"]);
    // The following word is a real one: it is spoken when its turn comes.
    const next = harness.press("j jfjf");
    expect(next?.currentWordSpoken).toBe(false);
    expect(harness.speech.spoken).toEqual(["fjfj", "ffj"]);
  });

  it("does not speak an unspoken word through the validation safety net either", () => {
    const harness = learningHarness(["fjfjfj", drill("jf"), "ffj"]);
    startLearning(harness, 3);
    const view = harness.press("f ");
    expect(view?.currentWord).toBe("jf");
    expect(harness.speech.spoken).toEqual(["fjfjfj"]);
  });

  it("carries whether each following word is spoken", () => {
    const harness = learningHarness([drill("fj"), "jf", drill("ffj")]);
    startLearning(harness, 3);
    const view = harness.press("fj ");
    expect(view?.currentWordSpoken).toBe(true);
    expect(view?.upcomingWordSpoken).toBe(false);
  });

  it("goes back to the plain source for a dictation started afterwards", () => {
    const harness = learningHarness(["fj", "jf"], ["chat", "chien", "loup"]);
    startLearning(harness, 2);
    harness.startSession.execute({ wordCount: 3 });
    expect(harness.press("chat ")?.upcomingWord).toBe("loup");
    expect(harness.lessonSource.calls).toBe(2);
  });

  it("keeps the word retryable when the lesson source fails", () => {
    const harness = learningHarness(["fj", "jf", "ffj"]);
    startLearning(harness, 3);
    harness.press("fj");
    harness.lessonSource.failOnCall = 2;
    expect(() => harness.onKeystroke.execute(" ")).toThrow("unavailable");
    expect(harness.view()?.currentWord).toBe("fj");
    expect(harness.press(" ")?.currentWord).toBe("jf");
  });

  it("keeps describing the lesson while typing, without any outcome yet", () => {
    const harness = learningHarness();
    startLearning(harness);
    const view = harness.press("fjfjf ");
    expect(view?.learning?.level).toBe(1);
    expect(view?.summary).toBeUndefined();
    expect(harness.learningStore.saved).toEqual([]);
  });
});

describe("the end of a learning session", () => {
  it("unlocks the next level once the lesson is passed", () => {
    const harness = learningHarness();
    startLearning(harness);
    const view = harness.press("fjfjf jfjfj ");
    expect(view?.finished).toBe(true);
    expect(view?.summary?.learning).toStrictEqual({
      passed: true,
      leveledUp: true,
      playedLevel: 1,
      level: 2,
      levelCount: 16,
      accuracyReached: true,
      blocking: [],
      newLetters: ["d", "k"],
      targetAccuracy: 0.9,
      minAttempts: 5,
    });
    expect(harness.learningStore.saved).toEqual([{ version: 1, levels: { azerty: 2 } }]);
  });

  it("still describes the lesson that was played", () => {
    const harness = learningHarness();
    startLearning(harness);
    expect(harness.press("fjfjf jfjfj ")?.learning?.level).toBe(1);
  });

  it("keeps the levels of the other layouts", () => {
    const harness = learningHarness();
    harness.learningStore.data = { version: 1, levels: { ergol: 6, qwerty: 3 } };
    startLearning(harness);
    harness.press("fjfjf jfjfj ");
    expect(harness.learningStore.saved).toEqual([{ version: 1, levels: { qwerty: 3, azerty: 2, ergol: 6 } }]);
  });

  it("never lowers a level that another tab raised meanwhile", () => {
    const harness = learningHarness();
    startLearning(harness);
    harness.learningStore.data = { version: 1, levels: { azerty: 7, ergol: 2 } };
    const view = harness.press("fjfjf jfjfj ");
    expect(harness.learningStore.data).toEqual({ version: 1, levels: { azerty: 7, ergol: 2 } });
    expect(view?.summary?.learning).toMatchObject({ passed: true, leveledUp: false, playedLevel: 1, level: 7 });
    expect(view?.summary?.learning?.newLetters).toBeUndefined();
  });

  it("unlocks the next level as usual when another tab reached it meanwhile", () => {
    const harness = learningHarness();
    startLearning(harness);
    harness.learningStore.data = { version: 1, levels: { azerty: 2 } };
    const view = harness.press("fjfjf jfjfj ");
    expect(harness.learningStore.data).toEqual({ version: 1, levels: { azerty: 2 } });
    expect(view?.summary?.learning).toMatchObject({ passed: true, leveledUp: true, level: 2, newLetters: ["d", "k"] });
  });

  it("raises a level that another tab lowered meanwhile", () => {
    const harness = learningHarness(["dkdkd", "kdkdk"]);
    harness.learningStore.data = { version: 1, levels: { azerty: 2 } };
    startLearning(harness);
    harness.learningStore.data = { version: 1, levels: { azerty: 1 } };
    harness.press("dkdkd kdkdk ");
    expect(harness.learningStore.data).toEqual({ version: 1, levels: { azerty: 3 } });
  });

  it("forgives one slip on a new letter", () => {
    const harness = learningHarness(["fjfjfjfjfj", "jfjfjfjfjf"]);
    startLearning(harness);
    // One wrong « j », corrected: 11 attempts on it, 1 error; 22 correct keystrokes out of 23.
    const view = harness.press("fx");
    harness.onKeystroke.execute("Backspace");
    expect(view?.finished).toBe(false);
    expect(harness.press("jfjfjfjfj jfjfjfjfjf ")?.summary?.learning).toMatchObject({ passed: true, leveledUp: true, blocking: [] });
  });

  it("stays on the level and names the letters that block it", () => {
    const harness = learningHarness(["fff", "jjfff", "ff"]);
    startLearning(harness, 3);
    // j: 2 attempts only. f: 8 attempts, 2 of them wrong.
    const view = harness.press("ffx jjfff fx ");
    expect(view?.summary?.learning).toStrictEqual({
      passed: false,
      leveledUp: false,
      playedLevel: 1,
      level: 1,
      levelCount: 16,
      accuracyReached: false,
      blocking: [
        { letter: "f", accuracy: 0.75, attempts: 8, reason: "accuracy" },
        { letter: "j", accuracy: 1, attempts: 2, reason: "attempts" },
      ],
      targetAccuracy: 0.9,
      minAttempts: 5,
    });
    expect(harness.learningStore.saved).toEqual([]);
  });

  it("stays on the level when only the accuracy of the session is short", () => {
    const harness = learningHarness(["fjfjfjfjfjfjfjfjfjfj", "j"]);
    startLearning(harness, 2);
    // 20 flawless letters, then extra characters beyond the end of the word, which count for no letter.
    const view = harness.press("fjfjfjfjfjfjfjfjfjfjxxxxx j ");
    expect(view?.summary?.learning?.passed).toBe(false);
    expect(view?.summary?.learning?.accuracyReached).toBe(false);
    expect(view?.summary?.learning?.blocking).toEqual([]);
    expect(harness.learningStore.saved).toEqual([]);
  });

  it("evaluates once, whatever is pressed afterwards", () => {
    const harness = learningHarness();
    startLearning(harness);
    const finished = harness.press("fjfjf jfjfj ");
    expect(harness.press("x ")).toEqual(finished);
    expect(harness.learningStore.saved).toHaveLength(1);
  });

  it("does not evaluate an abandoned session", () => {
    const harness = learningHarness([...PASSING, ...PASSING]);
    startLearning(harness);
    harness.press("fjfjf jfjf");
    startLearning(harness);
    expect(harness.learningStore.saved).toEqual([]);
    expect(harness.view()?.learning?.level).toBe(1);
  });

  it("has nothing to unlock on the last level", () => {
    const harness = learningHarness(["été", "déjà", "été"]);
    harness.learningStore.data = { version: 1, levels: { azerty: 16 } };
    startLearning(harness, 3);
    const view = harness.press("été déjà été ");
    expect(view?.summary?.learning).toMatchObject({ passed: true, leveledUp: false, level: 16, levelCount: 16, blocking: [] });
    expect(view?.summary?.learning?.newLetters).toBeUndefined();
    expect(harness.learningStore.saved).toEqual([]);
  });

  it("says how few accented letters were typed on the last level", () => {
    const harness = learningHarness(["chat", "été"]);
    harness.learningStore.data = { version: 1, levels: { azerty: 16 } };
    startLearning(harness, 2);
    const learning = harness.press("chat été ")?.summary?.learning;
    expect(learning?.passed).toBe(false);
    expect(learning?.groupAttempts).toBe(2);
  });

  it("still accumulates the letter statistics", () => {
    const harness = learningHarness();
    startLearning(harness);
    const view = harness.press("fjfjf jfjfj ");
    expect(view?.summary?.letterStats.letters.map((stat) => [stat.letter, stat.attempts])).toEqual([
      ["f", 5],
      ["j", 5],
    ]);
    expect(harness.letterStatsStore.saved).toHaveLength(1);
  });

  it("shows the end of the session even when saving the progress throws", () => {
    const harness = learningHarness();
    harness.learningStore.save = () => {
      throw new Error("quota exceeded");
    };
    startLearning(harness);
    const view = harness.press("fjfjf jfjfj ");
    expect(view?.finished).toBe(true);
    expect(view?.summary?.learning).toMatchObject({ passed: true, leveledUp: false, level: 1 });
    expect(view?.summary?.learning?.newLetters).toBeUndefined();
  });

  it("shows the end of the session even when both stores throw", () => {
    const harness = learningHarness();
    const broken = () => {
      throw new Error("storage is broken");
    };
    startLearning(harness);
    harness.learningStore.load = broken;
    harness.letterStatsStore.load = broken;
    const view = harness.press("fjfjf jfjfj ");
    expect(view?.summary?.learning?.passed).toBe(true);
    expect(view?.summary?.letterStats.letters).toHaveLength(2);
  });

  it("starts the next session on the new level", () => {
    const harness = learningHarness([...PASSING, "dk", "kd"]);
    startLearning(harness);
    harness.press("fjfjf jfjfj ");
    expect(startLearning(harness).learning).toMatchObject({ level: 2, focus: ["d", "k"] });
  });
});

describe("GetLearningState", () => {
  it("describes the first level of a layout never practised", () => {
    const harness = learningHarness();
    const state = harness.getLearningState.execute("qwerty");
    expect(state).toStrictEqual({ layout: "qwerty", level: 1, levelCount: 16, unlocked: ["f", "j"], focus: ["f", "j"] });
  });

  it("describes the stored level", () => {
    const harness = learningHarness();
    harness.learningStore.data = { version: 1, levels: { ergol: 3 } };
    expect(harness.getLearningState.execute("ergol")).toMatchObject({
      level: 3,
      unlocked: ["n", "r", "e", "t", "s", "i"],
      focus: ["s", "i"],
    });
    expect(harness.getLearningState.execute("azerty").level).toBe(1);
  });

  it("gives plain copies, not the arrays of the domain", () => {
    const harness = learningHarness();
    const state = harness.getLearningState.execute("azerty");
    expect(Object.isFrozen(state.unlocked)).toBe(false);
    expect(state.focus).not.toBe(harness.curricula.azerty.lesson(1).focus);
  });

  it("falls back to level 1 when the store throws", () => {
    const harness = learningHarness();
    harness.learningStore.load = () => {
      throw new Error("storage is broken");
    };
    expect(harness.getLearningState.execute("azerty").level).toBe(1);
  });
});

describe("SetLearningLevel", () => {
  it("saves the level of the layout and returns the new state", () => {
    const harness = learningHarness();
    harness.learningStore.data = { version: 1, levels: { qwerty: 4 } };
    const state = harness.setLearningLevel.execute("azerty", 3);
    expect(state).toMatchObject({ layout: "azerty", level: 3, focus: ["s", "l"] });
    expect(harness.learningStore.saved).toEqual([{ version: 1, levels: { qwerty: 4, azerty: 3 } }]);
    expect(harness.getLearningState.execute("azerty").level).toBe(3);
  });

  it.each([
    [0, 1],
    [-5, 1],
    [17, 16],
    [Number.NaN, 1],
    [2.7, 2],
  ])("bounds level %d to %d", (asked, level) => {
    const harness = learningHarness();
    expect(harness.setLearningLevel.execute("azerty", asked).level).toBe(level);
    expect(harness.learningStore.saved).toEqual([{ version: 1, levels: { azerty: level } }]);
  });

  it("never throws when saving does, and reports the level as it stands", () => {
    const harness = learningHarness();
    harness.learningStore.data = { version: 1, levels: { azerty: 2 } };
    harness.learningStore.save = () => {
      throw new Error("quota exceeded");
    };
    expect(harness.setLearningLevel.execute("azerty", 5).level).toBe(2);
  });

  it("never throws when the whole store does", () => {
    const harness = learningHarness();
    const broken = () => {
      throw new Error("storage is broken");
    };
    harness.learningStore.load = broken;
    harness.learningStore.save = broken;
    expect(harness.setLearningLevel.execute("azerty", 5).level).toBe(1);
  });

  it("leaves the session in progress on its lesson", () => {
    const harness = learningHarness();
    startLearning(harness);
    harness.setLearningLevel.execute("azerty", 6);
    expect(harness.view()?.learning?.level).toBe(1);
    expect(harness.press("fjfjf ")?.learning?.level).toBe(1);
  });
});
