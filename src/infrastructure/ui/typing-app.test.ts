// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHarness, type Harness } from "../../application/test-fakes";
import { AppView } from "./app-view";
import { TypingApp } from "./typing-app";

describe("TypingApp", () => {
  let root: HTMLElement;
  let harness: Harness;
  let view: AppView;
  let unlocks: number;
  let cancels: number;
  let app: TypingApp;

  const press = (key: string) => document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  const type = (text: string) => {
    for (const char of text) {
      view.input.dispatchEvent(new InputEvent("input", { inputType: "insertText", data: char }));
    }
  };
  const screen = () => root.querySelector<HTMLElement>(".screen:not([hidden])")?.dataset.screen;
  const wordText = () => Array.from(root.querySelectorAll(".word .char"), (node) => node.textContent).join("");

  function start(wordCount = 2): void {
    app = new TypingApp({
      view,
      startSession: harness.startSession,
      onKeystroke: harness.onKeystroke,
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
});
