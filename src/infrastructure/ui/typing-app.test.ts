// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHarness, type Harness } from "../../application/test-fakes";
import { PacingPolicy, type LayoutId, type LessonItem } from "../../domain";
import type { AppMode } from "../config/options";
import { AppView } from "./app-view";
import { TypingApp } from "./typing-app";

describe("TypingApp", () => {
  let root: HTMLElement;
  let harness: Harness;
  let view: AppView;
  let unlocks: number;
  let cancels: number;
  let app: TypingApp;
  let confirmations: string[];
  let confirmAnswer: boolean;
  let savedModes: AppMode[];
  let savedLayouts: LayoutId[];
  /** False for a page opened with the adaptive draw turned off. */
  let adaptive: boolean;
  let excludedChanges: string[][];

  const press = (key: string) => document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  const type = (text: string) => {
    for (const char of text) {
      view.input.dispatchEvent(new InputEvent("input", { inputType: "insertText", data: char }));
    }
  };
  const screen = () => root.querySelector<HTMLElement>(".screen:not([hidden])")?.dataset.screen;
  const wordText = () => Array.from(root.querySelectorAll(".word .char"), (node) => node.textContent).join("");

  function start(wordCount = 2, mode: AppMode = "dictation", layout: LayoutId = "azerty"): void {
    app = new TypingApp({
      view,
      startSession: harness.startSession,
      onKeystroke: harness.onKeystroke,
      getLetterStats: harness.getLetterStats,
      resetLetterStats: harness.resetLetterStats,
      getLearningState: harness.getLearningState,
      setLearningLevel: harness.setLearningLevel,
      ...(adaptive && { getWordFocus: harness.getWordFocus }),
      mode,
      layout,
      onModeChange: (changed) => savedModes.push(changed),
      onLayoutChange: (changed) => savedLayouts.push(changed),
      onExcludedLettersChange: (letters) => excludedChanges.push(letters),
      confirm: (message) => {
        confirmations.push(message);
        return confirmAnswer;
      },
      wordCount,
      unlock: () => {
        unlocks += 1;
      },
      cancelSpeech: () => {
        cancels += 1;
      },
      document,
    });
    app.start();
  }

  beforeEach(() => {
    document.body.replaceChildren();
    root = document.createElement("main");
    document.body.append(root);
    harness = createHarness(["le", "été", "cœur", "noël", "où", "déjà"]);
    view = new AppView(root, { showNext: false });
    unlocks = 0;
    cancels = 0;
    confirmations = [];
    confirmAnswer = true;
    savedModes = [];
    savedLayouts = [];
    adaptive = true;
    excludedChanges = [];
  });

  afterEach(() => {
    app.stop();
  });

  it("stops listening once stopped", () => {
    start();
    app.stop();
    press("Enter");
    expect(screen()).toBe("home");
    expect(unlocks).toBe(0);
  });

  it("waits on the home screen, with the input focused and nothing spoken", () => {
    start();
    expect(screen()).toBe("home");
    expect(document.activeElement).toBe(view.input);
    expect(harness.speech.spoken).toEqual([]);
  });

  it("unlocks the audio then starts the session on Enter", () => {
    start();
    harness.speech.onSpeak = () => expect(unlocks).toBe(1);
    press("Enter");
    expect(unlocks).toBe(1);
    expect(screen()).toBe("typing");
    expect(wordText()).toBe("le");
    expect(harness.speech.spoken[0]).toBe("le");
    expect(root.querySelector(".stat-progress")?.textContent).toBe("0 / 2");
  });

  it("ignores typing before the session starts", () => {
    start();
    type("le ");
    expect(screen()).toBe("home");
  });

  it("forwards the typed text and the validation", () => {
    start();
    press("Enter");
    type("l");
    expect(root.querySelector(".word .correct")?.textContent).toBe("l");
    type("e ");
    expect(wordText()).toBe("été");
    expect(root.querySelector(".stat-progress")?.textContent).toBe("1 / 2");
  });

  it("forwards Backspace", () => {
    start();
    press("Enter");
    type("lx");
    view.input.dispatchEvent(new InputEvent("beforeinput", { inputType: "deleteContentBackward" }));
    expect(Array.from(root.querySelectorAll(".word .char"), (node) => node.className)).toEqual(["char correct", "char pending"]);
  });

  it("announces the upcoming word from the progress in the word, never from the time spent", () => {
    harness = createHarness(["bonjour", "été", "cœur"]);
    start(3);
    press("Enter");
    type("b");
    harness.clock.advance(60_000);
    type("onjo");
    expect(harness.speech.spoken).toEqual(["bonjour"]);
    expect(root.querySelector(".stat-progress")?.textContent).toBe("0 / 3");
    type("u");
    expect(harness.speech.spoken).toEqual(["bonjour", "été"]);
  });

  it("ignores Enter while typing", () => {
    start();
    press("Enter");
    type("l");
    press("Enter");
    expect(unlocks).toBe(1);
    expect(root.querySelector(".word .correct")?.textContent).toBe("l");
  });

  it("shows the summary at the end of the session", () => {
    start();
    press("Enter");
    harness.clock.advance(1000);
    type("le ");
    harness.clock.advance(1000);
    type("été ");
    expect(screen()).toBe("summary");
    expect(root.querySelector(".result-accuracy")?.textContent).toBe("100 %");
  });

  it("restarts a session on Enter from the summary", () => {
    start(1);
    press("Enter");
    type("le ");
    expect(screen()).toBe("summary");
    press("Enter");
    expect(screen()).toBe("typing");
    expect(wordText()).toBe("été");
    expect(unlocks).toBe(2);
  });

  it("abandons on Escape: back home, keys ignored", () => {
    start();
    press("Enter");
    type("l");
    press("Escape");
    expect(screen()).toBe("home");
    const spoken = harness.speech.spoken.length;
    type("e ");
    expect(screen()).toBe("home");
    expect(harness.speech.spoken.length).toBe(spoken);
  });

  it("goes back home on Escape from the summary", () => {
    start(1);
    press("Enter");
    type("le ");
    press("Escape");
    expect(screen()).toBe("home");
  });

  it("starts afresh after an abandon", () => {
    start();
    press("Enter");
    type("l");
    press("Escape");
    press("Enter");
    expect(screen()).toBe("typing");
    expect(root.querySelector(".word .correct")).toBeNull();
    expect(root.querySelector(".stat-progress")?.textContent).toBe("0 / 2");
  });

  it("ignores Enter and Escape that belong to a composition", () => {
    start();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true }));
    expect(screen()).toBe("home");
  });

  describe("speech cancellation", () => {
    it("silences the previous session before starting, then speaks the first word", () => {
      start();
      harness.speech.onSpeak = () => expect(cancels).toBe(1);
      press("Enter");
      expect(cancels).toBe(1);
      expect(harness.speech.spoken).toHaveLength(1);
    });

    it("silences the speech on Escape", () => {
      start();
      press("Enter");
      press("Escape");
      expect(cancels).toBe(2);
    });

    it("lets the last words be heard at the natural end of a session", () => {
      start(1);
      press("Enter");
      type("le ");
      expect(screen()).toBe("summary");
      expect(cancels).toBe(1);
    });

    it("silences the speech again when restarting from the summary", () => {
      start(1);
      press("Enter");
      type("le ");
      press("Enter");
      expect(cancels).toBe(2);
    });
  });

  describe("focus", () => {
    const checkbox = () => root.querySelector<HTMLInputElement>(".show-next input") as HTMLInputElement;
    const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

    it("takes the focus back when the page background is clicked", () => {
      start();
      view.input.blur();
      root.click();
      expect(document.activeElement).toBe(view.input);
    });

    it("takes the focus back when it is lost to nothing", async () => {
      start();
      view.input.blur();
      await tick();
      expect(document.activeElement).toBe(view.input);
    });

    it("leaves the focus on the checkbox reached with the keyboard, on the home screen", async () => {
      start();
      checkbox().focus();
      await tick();
      expect(document.activeElement).toBe(checkbox());
    });

    it("leaves the focus on the checkbox when it is clicked outside a session", async () => {
      start();
      checkbox().focus();
      checkbox().click();
      await tick();
      expect(checkbox().checked).toBe(true);
      expect(document.activeElement).toBe(checkbox());
    });

    it("leaves the focus on the checkbox on the summary screen", async () => {
      start(1);
      press("Enter");
      type("le ");
      checkbox().focus();
      checkbox().click();
      await tick();
      expect(document.activeElement).toBe(checkbox());
    });

    it("gives the focus back to the input when the checkbox changes during a session", () => {
      start();
      press("Enter");
      checkbox().focus();
      checkbox().click();
      expect(checkbox().checked).toBe(true);
      expect(document.activeElement).toBe(view.input);
    });

    it("focuses the input when a session starts from the checkbox", () => {
      start();
      checkbox().focus();
      press("Enter");
      expect(document.activeElement).toBe(view.input);
    });

    it("does not steal the focus from a click in the debug panel", () => {
      start();
      const panel = document.createElement("aside");
      panel.className = "debug";
      const value = document.createElement("dd");
      panel.append(value);
      document.body.append(panel);
      view.input.blur();
      value.click();
      expect(document.activeElement).not.toBe(view.input);
    });

    it("does not steal the focus while text is selected", () => {
      start();
      const text = document.createElement("p");
      text.textContent = "à copier";
      root.append(text);
      view.input.blur();
      document.getSelection()?.selectAllChildren(text);
      text.click();
      expect(document.activeElement).not.toBe(view.input);
      document.getSelection()?.removeAllRanges();
    });
  });

  describe("letter statistics", () => {
    const STORED = {
      version: 1,
      letters: {
        z: { attempts: 8, errors: 4, timedHits: 0, totalMs: 0 },
        e: { attempts: 20, errors: 0, timedHits: 10, totalMs: 1500 },
      },
    };
    const details = () => root.querySelector<HTMLDetailsElement>("details.letters-home") as HTMLDetailsElement;
    const homeLetters = () => Array.from(details().querySelectorAll(".tile-letter"), (node) => node.textContent);
    const summaryLetters = () =>
      Array.from(root.querySelectorAll('[data-screen="summary"] .tile-letter'), (node) => node.textContent);
    const scopeButton = (index: number) =>
      root.querySelectorAll<HTMLButtonElement>(".letters .scope-button")[index] as HTMLButtonElement;
    const resetButton = () => root.querySelector<HTMLButtonElement>("button.reset-stats") as HTMLButtonElement;
    const enterOn = (target: Element) => {
      const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event;
    };
    const pointerClick = (target: Element) => target.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));

    function finishSession(): void {
      press("Enter");
      type("le ");
    }

    it("shows no statistics on the home screen before any finished session", () => {
      start();
      expect(details().hidden).toBe(true);
    });

    it("shows the stored lifetime statistics on the home screen", () => {
      harness.letterStatsStore.data = STORED;
      start();
      expect(details().hidden).toBe(false);
      expect(homeLetters()).toEqual(["e", "z"]);
    });

    it("shows the letters of the session on the summary, and the lifetime ones on demand", () => {
      harness.letterStatsStore.data = STORED;
      start(1);
      finishSession();
      expect(summaryLetters()).toEqual(["e", "l"]);
      scopeButton(1).click();
      expect(summaryLetters()).toEqual(["e", "l", "z"]);
    });

    it("brings the new total to the home screen after a session", () => {
      start(1);
      finishSession();
      press("Escape");
      expect(screen()).toBe("home");
      expect(details().hidden).toBe(false);
      expect(homeLetters()).toEqual(["e", "l"]);
    });

    it("does not record a session abandoned with Escape", () => {
      start();
      press("Enter");
      type("le é");
      press("Escape");
      expect(details().hidden).toBe(true);
      expect(harness.letterStatsStore.saved).toEqual([]);
    });

    it("does not restart the session when Enter activates a scope button", () => {
      start(1);
      finishSession();
      scopeButton(1).focus();
      const event = enterOn(scopeButton(1));
      // Left alone, so that the browser turns it into a click on the button.
      expect(event.defaultPrevented).toBe(false);
      expect(screen()).toBe("summary");
      expect(unlocks).toBe(1);
      expect(harness.speech.spoken).toEqual(["le"]);
      expect(document.activeElement).toBe(scopeButton(1));
    });

    it("keeps the focus on a scope button activated from the keyboard", () => {
      start(1);
      finishSession();
      scopeButton(1).focus();
      // A click with a detail of 0 is what Enter or Space produce on a button.
      scopeButton(1).dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 0 }));
      expect(scopeButton(1).getAttribute("aria-pressed")).toBe("true");
      expect(document.activeElement).toBe(scopeButton(1));
    });

    it("gives the keyboard back to the input after a pointer click on a scope button, so that Enter restarts", () => {
      start(1);
      finishSession();
      scopeButton(1).focus();
      pointerClick(scopeButton(1));
      expect(scopeButton(1).getAttribute("aria-pressed")).toBe("true");
      expect(document.activeElement).toBe(view.input);
      enterOn(view.input);
      expect(screen()).toBe("typing");
      expect(unlocks).toBe(2);
    });

    it("still leaves the summary with Escape from a scope button", () => {
      start(1);
      finishSession();
      scopeButton(0).focus();
      scopeButton(0).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      expect(screen()).toBe("home");
    });

    it("gives the keyboard back to the input on Escape, so that Enter starts a session again", () => {
      start(1);
      finishSession();
      scopeButton(1).focus();
      enterOn(scopeButton(1));
      scopeButton(1).dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 0 }));
      expect(document.activeElement).toBe(scopeButton(1));
      scopeButton(1).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      expect(screen()).toBe("home");
      expect(document.activeElement).toBe(view.input);
      // Enter goes wherever the focus is: it must not land on the button of a hidden screen.
      enterOn(document.activeElement as Element);
      expect(screen()).toBe("typing");
      expect(unlocks).toBe(2);
    });

    it("does not start a session when Enter folds or unfolds the statistics", () => {
      harness.letterStatsStore.data = STORED;
      start();
      const summary = details().querySelector("summary") as HTMLElement;
      summary.focus();
      expect(enterOn(summary).defaultPrevented).toBe(false);
      expect(screen()).toBe("home");
      expect(unlocks).toBe(0);
    });

    it("does not start a session when Enter activates the reset button", () => {
      harness.letterStatsStore.data = STORED;
      start();
      resetButton().focus();
      expect(enterOn(resetButton()).defaultPrevented).toBe(false);
      expect(screen()).toBe("home");
      expect(unlocks).toBe(0);
    });

    it("still starts a session with Enter from the checkbox", () => {
      start();
      const checkbox = root.querySelector<HTMLInputElement>(".show-next input") as HTMLInputElement;
      checkbox.focus();
      enterOn(checkbox);
      expect(screen()).toBe("typing");
    });

    it("resets the lifetime statistics once confirmed", () => {
      harness.letterStatsStore.data = STORED;
      start();
      details().open = true;
      resetButton().focus();
      resetButton().click();
      expect(confirmations).toEqual(["Effacer les statistiques par lettre ?"]);
      expect(harness.letterStatsStore.data).toEqual({ version: 1, letters: {} });
      expect(details().hidden).toBe(true);
      expect(document.activeElement).toBe(view.input);
      expect(screen()).toBe("home");
    });

    it("keeps the statistics when the reset is not confirmed", () => {
      harness.letterStatsStore.data = STORED;
      confirmAnswer = false;
      start();
      resetButton().click();
      expect(confirmations).toHaveLength(1);
      expect(harness.letterStatsStore.saved).toEqual([]);
      expect(details().hidden).toBe(false);
      expect(homeLetters()).toEqual(["e", "z"]);
    });

    it("no longer resets anything once stopped", () => {
      harness.letterStatsStore.data = STORED;
      start();
      app.stop();
      resetButton().click();
      expect(confirmations).toEqual([]);
      expect(harness.letterStatsStore.saved).toEqual([]);
    });
  });

  describe("excluded letters", () => {
    const toggles = () => Array.from(root.querySelectorAll<HTMLButtonElement>("button.excluded-letter"));
    const pressed = () => toggles().map((button) => button.getAttribute("aria-pressed"));

    beforeEach(() => {
      const choices = [
        { letter: "ï", wordCount: 1 },
        { letter: "œ", wordCount: 6 },
      ];
      view = new AppView(root, { showNext: false, excludedLetters: { choices, excluded: ["œ"] } });
    });

    it("reports a toggled letter with the whole new set, and shows it", () => {
      start();
      toggles()[0]?.click();
      expect(excludedChanges).toEqual([["ï", "œ"]]);
      expect(pressed()).toEqual(["true", "true"]);
      toggles()[1]?.click();
      expect(excludedChanges).toEqual([["ï", "œ"], ["ï"]]);
      expect(pressed()).toEqual(["true", "false"]);
    });

    it("does not start a session when Enter is pressed on a toggle", () => {
      start();
      const button = toggles()[0] as HTMLButtonElement;
      button.focus();
      const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
      button.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(screen()).toBe("home");
    });

    it("ignores a toggle during a session and on the summary screen", () => {
      start(1);
      press("Enter");
      toggles()[0]?.click();
      type("le ");
      expect(screen()).toBe("summary");
      toggles()[0]?.click();
      expect(excludedChanges).toEqual([]);
      expect(pressed()).toEqual(["false", "true"]);
    });

    it("ignores a toggle once stopped", () => {
      start();
      app.stop();
      toggles()[0]?.click();
      expect(excludedChanges).toEqual([]);
    });
  });

  describe("favoured letters", () => {
    const line = () => root.querySelector<HTMLElement>(".word-focus") as HTMLElement;
    const stat = (attempts: number, errors = 0) => ({ attempts, errors, timedHits: 0, totalMs: 0 });

    it("names the letters the dictation favours on the home screen", () => {
      harness = createHarness(["le", "été"]);
      harness.letterStatsStore.data = { version: 1, letters: { e: stat(40, 8), é: stat(40), l: stat(40), t: stat(1) } };
      start();
      expect(line().hidden).toBe(false);
      expect(line().textContent).toBe("Mots favorisés — pas encore tapées : t · plus de fautes : e");
    });

    it("shows nothing when the adaptive draw is off", () => {
      adaptive = false;
      start();
      expect(line().hidden).toBe(true);
    });

    it("shows nothing in learning mode", () => {
      start(2, "learn");
      expect(line().hidden).toBe(true);
    });

    it("is brought up to date by a finished session and by a reset", () => {
      harness = createHarness(["le", "le"]);
      harness.letterStatsStore.data = { version: 1, letters: { e: stat(1), l: stat(1) } };
      start(1);
      expect(line().textContent).toBe("Mots favorisés — pas encore tapées : e, l");
      press("Enter");
      type("le ");
      press("Escape");
      expect(screen()).toBe("home");
      expect(line().hidden).toBe(true);
      root.querySelector<HTMLButtonElement>("button.reset-stats")?.click();
      expect(line().textContent).toBe("Mots favorisés — pas encore tapées : e, l");
    });
  });

  describe("learning mode", () => {
    /** AZERTY level 1 (f, j): two flawless sequences give 5 attempts to each letter. */
    const PASSING = ["fjfjf", "jfjfj"];
    const learningHarness = (lessonScript: readonly (string | LessonItem)[] = PASSING) =>
      createHarness(["le", "été", "cœur"], new PacingPolicy(), lessonScript);
    const radio = (name: "mode" | "layout", value: string) =>
      root.querySelector<HTMLInputElement>(`input[type="radio"][name="${name}"][value="${value}"]`) as HTMLInputElement;
    const choose = (name: "mode" | "layout", value: string) => {
      const target = radio(name, value);
      target.focus();
      target.checked = true;
      target.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const panel = () => root.querySelector<HTMLElement>(".learning-home") as HTMLElement;
    const levelLabel = () => root.querySelector(".level-label")?.textContent;
    const stepButton = (step: -1 | 1) =>
      root.querySelector<HTMLButtonElement>(`.level-step[data-step="${step}"]`) as HTMLButtonElement;
    const keysIn = (state: string) => Array.from(root.querySelectorAll(`.key[data-state="${state}"]`), (node) => node.textContent);
    const enterOn = (target: Element) => {
      const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event;
    };
    const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

    beforeEach(() => {
      harness = learningHarness();
    });

    it("opens in dictation by default, without anything of the learning mode but the choice of mode", () => {
      start();
      expect(radio("mode", "dictation").checked).toBe(true);
      expect(radio("mode", "learn").checked).toBe(false);
      expect(panel().hidden).toBe(true);
      expect((root.querySelector(".layout-choice") as HTMLElement).hidden).toBe(true);
      expect(harness.learningStore.loads).toBe(0);
    });

    it("keeps the dictation as it was: Enter starts a session of plain words", () => {
      start();
      press("Enter");
      expect(wordText()).toBe("le");
      expect(harness.lessonSource.calls).toBe(0);
      expect((root.querySelector(".learning-status") as HTMLElement).hidden).toBe(true);
      type("le été ");
      expect(screen()).toBe("summary");
      expect((root.querySelector(".lesson-result") as HTMLElement).hidden).toBe(true);
      expect(harness.learningStore.saved).toEqual([]);
    });

    it("opens in the learning mode with the stored level of the layout", () => {
      harness.learningStore.data = { version: 1, levels: { azerty: 3 } };
      start(2, "learn", "azerty");
      expect(radio("mode", "learn").checked).toBe(true);
      expect(radio("layout", "azerty").checked).toBe(true);
      expect(panel().hidden).toBe(false);
      expect(levelLabel()).toBe("Niveau 3 / 16");
      expect(keysIn("new")).toEqual(["s", "l"]);
      expect(keysIn("unlocked")).toEqual(["d", "f", "j", "k"]);
      expect(document.activeElement).toBe(view.input);
    });

    it("switches to the learning mode from the radio, remembers it, and leaves the focus on the radio", () => {
      start();
      choose("mode", "learn");
      expect(savedModes).toEqual(["learn"]);
      expect(panel().hidden).toBe(false);
      expect(levelLabel()).toBe("Niveau 1 / 16");
      expect(screen()).toBe("home");
      expect(unlocks).toBe(0);
      expect(document.activeElement).toBe(radio("mode", "learn"));
      choose("mode", "dictation");
      expect(savedModes).toEqual(["learn", "dictation"]);
      expect(panel().hidden).toBe(true);
    });

    it("switches layout from the radio, remembers it and shows the level of that layout", () => {
      harness.learningStore.data = { version: 1, levels: { ergol: 2 } };
      start(2, "learn", "azerty");
      choose("layout", "ergol");
      expect(savedLayouts).toEqual(["ergol"]);
      expect(levelLabel()).toBe("Niveau 2 / 16");
      expect(keysIn("new")).toEqual(["e", "t"]);
      expect(screen()).toBe("home");
      expect(document.activeElement).toBe(radio("layout", "ergol"));
    });

    it("does nothing else when an arrow key is pressed on a radio", () => {
      start(2, "learn");
      radio("mode", "learn").focus();
      for (const key of ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"]) {
        const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
        radio("mode", "learn").dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
      }
      expect(screen()).toBe("home");
      expect(unlocks).toBe(0);
      expect(document.activeElement).toBe(radio("mode", "learn"));
    });

    it("starts a learning session with Enter from a radio, like from the checkbox", () => {
      start(2, "learn");
      radio("layout", "azerty").focus();
      expect(enterOn(radio("layout", "azerty")).defaultPrevented).toBe(true);
      expect(screen()).toBe("typing");
      expect(wordText()).toBe("fjfjf");
      expect(document.activeElement).toBe(view.input);
    });

    it("leaves the focus on a radio clicked with the pointer, and on one reached with the keyboard", async () => {
      start(2, "learn");
      const target = radio("layout", "qwerty");
      target.focus();
      target.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
      await tick();
      expect(document.activeElement).toBe(target);
    });

    it("starts the session on the layout chosen on the home screen", () => {
      harness = learningHarness(["nrnr", "rnrn"]);
      start(2, "learn", "azerty");
      choose("layout", "ergol");
      press("Enter");
      expect(harness.lessonSource.lessons[0]).toBe(harness.curricula.ergol.lesson(1));
      expect(root.querySelector(".lesson-reminder")?.textContent).toBe("Niveau 1 / 16 · nouvelles lettres : n r");
    });

    it("sets the level by hand with the step buttons, without starting a session", () => {
      start(2, "learn");
      expect(stepButton(-1).disabled).toBe(true);
      stepButton(1).focus();
      expect(enterOn(stepButton(1)).defaultPrevented).toBe(false);
      expect(screen()).toBe("home");
      stepButton(1).click();
      stepButton(1).click();
      expect(levelLabel()).toBe("Niveau 3 / 16");
      expect(harness.learningStore.saved.at(-1)).toEqual({ version: 1, levels: { azerty: 3 } });
      expect(stepButton(-1).disabled).toBe(false);
      expect(document.activeElement).toBe(stepButton(1));
      stepButton(-1).click();
      expect(levelLabel()).toBe("Niveau 2 / 16");
      expect(unlocks).toBe(0);
    });

    it("moves the focus off a step button that gets disabled, so that the keyboard keeps working", () => {
      harness.learningStore.data = { version: 1, levels: { azerty: 2 } };
      start(2, "learn");
      stepButton(-1).focus();
      stepButton(-1).click();
      expect(levelLabel()).toBe("Niveau 1 / 16");
      expect(stepButton(-1).disabled).toBe(true);
      expect(document.activeElement).toBe(stepButton(1));
    });

    it("gives the keyboard back to the input after a pointer click on a step button, so that Enter starts", () => {
      start(2, "learn");
      stepButton(1).focus();
      stepButton(1).dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
      expect(levelLabel()).toBe("Niveau 2 / 16");
      expect(document.activeElement).toBe(view.input);
    });

    it("keeps every control of the home screen reachable with Tab, after the input", () => {
      start(2, "learn");
      const controls = Array.from(
        root.querySelectorAll<HTMLElement>('[data-screen="home"] input, [data-screen="home"] button:not(:disabled)'),
      ).filter((control) => control.closest("[hidden]") === null);
      expect(controls.length).toBe(2 + 3 + 1);
      for (const control of controls) {
        expect(control.tabIndex).toBe(0);
        expect(view.input.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      }
    });

    it("says during the session which level is practised, and when the word is a sequence of letters", () => {
      harness = learningHarness([{ text: "fjfjf", spoken: false }, "le"]);
      start(2, "learn");
      press("Enter");
      expect((root.querySelector(".learning-status") as HTMLElement).hidden).toBe(false);
      expect(root.querySelector(".lesson-reminder")?.textContent).toBe("Niveau 1 / 16 · nouvelles lettres : f j");
      expect(root.querySelector(".drill-note")?.textContent).toBe("suite de lettres (non dictée)");
      type("fjfjf ");
      expect(wordText()).toBe("le");
      expect(root.querySelector(".drill-note")?.textContent).toBe("");
    });

    it("stays silent on a sequence of letters and speaks the real words", () => {
      harness = learningHarness([{ text: "fjfjf", spoken: false }, "le"]);
      start(2, "learn");
      press("Enter");
      expect(harness.speech.spoken).toEqual([]);
      type("fjfjf ");
      expect(harness.speech.spoken).toEqual(["le"]);
    });

    it("warns on the home screen when the session is too short to pass a level", () => {
      start(2, "learn");
      expect((root.querySelector(".lesson-short") as HTMLElement).hidden).toBe(false);
      app.stop();
      start(30, "learn");
      expect((root.querySelector(".lesson-short") as HTMLElement).hidden).toBe(true);
    });

    it("keeps the hidden input focused while typing a lesson", () => {
      start(2, "learn");
      radio("mode", "learn").focus();
      press("Enter");
      type("fj");
      expect(document.activeElement).toBe(view.input);
    });

    it("announces a passed level on the summary and restarts on the new level with Enter", () => {
      harness = learningHarness([...PASSING, "dkdk", "kdkd"]);
      start(2, "learn");
      press("Enter");
      type("fjfjf jfjfj ");
      expect(screen()).toBe("summary");
      const result = root.querySelector(".lesson-result") as HTMLElement;
      expect(result.hidden).toBe(false);
      expect(result.textContent).toBe("Niveau 1 réussi — nouvelles lettres : d k");
      expect(root.querySelector('[data-screen="summary"]')?.textContent).toContain("Entrée pour recommencer");
      press("Enter");
      expect(screen()).toBe("typing");
      expect(wordText()).toBe("dkdk");
      expect(root.querySelector(".lesson-reminder")?.textContent).toBe("Niveau 2 / 16 · nouvelles lettres : d k");
    });

    it("says what is missing when the level is not passed, and restarts on the same level", () => {
      harness = learningHarness(["fff", "jjfff", "ff", "fj", "jf", "ff"]);
      start(3, "learn");
      press("Enter");
      type("ffx jjfff fx ");
      expect(root.querySelector(".lesson-result")?.textContent).toBe(
        "Encore un effort : précision 69\u00a0% (objectif 90\u00a0%), f 75\u00a0% (objectif 90\u00a0%), j 2 essais (minimum 5)",
      );
      press("Enter");
      expect(root.querySelector(".lesson-reminder")?.textContent).toBe("Niveau 1 / 16 · nouvelles lettres : f j");
    });

    it("shows the new level on the home screen after Escape from the summary", () => {
      start(2, "learn");
      press("Enter");
      type("fjfjf jfjfj ");
      press("Escape");
      expect(screen()).toBe("home");
      expect(levelLabel()).toBe("Niveau 2 / 16");
      expect(document.activeElement).toBe(view.input);
    });

    it("abandons a lesson with Escape without touching the level", () => {
      start(2, "learn");
      press("Enter");
      type("fjfjf jfjf");
      press("Escape");
      expect(screen()).toBe("home");
      expect(levelLabel()).toBe("Niveau 1 / 16");
      expect(harness.learningStore.saved).toEqual([]);
      expect(document.activeElement).toBe(view.input);
    });

    it("ignores the mode, layout and level controls once stopped", () => {
      start(2, "learn");
      app.stop();
      stepButton(1).click();
      choose("mode", "dictation");
      choose("layout", "ergol");
      expect(harness.learningStore.saved).toEqual([]);
      expect(savedModes).toEqual([]);
      expect(savedLayouts).toEqual([]);
    });
  });
});
