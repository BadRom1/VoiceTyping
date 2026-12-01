// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import type { LetterStatView, LetterStatsView, SessionView } from "../../application";
import { AppView } from "./app-view";

function typingView(overrides: Partial<SessionView> = {}): SessionView {
  return {
    currentWord: "été",
    typed: "",
    charStates: [],
    upcomingWord: "cœur",
    upcomingAnnounced: false,
    completedCount: 0,
    wordCount: 30,
    liveWpm: 0,
    accuracy: 1,
    finished: false,
    ...overrides,
  };
}

const E_ACUTE: LetterStatView = { letter: "é", attempts: 40, errors: 4, accuracy: 0.9, level: "fair", averageMs: 250 };
const T: LetterStatView = { letter: "t", attempts: 30, errors: 0, accuracy: 1, level: "good", averageMs: 120 };
const Z: LetterStatView = { letter: "z", attempts: 8, errors: 4, accuracy: 0.5, level: "weak" };
const LIFETIME: LetterStatsView = { letters: [E_ACUTE, T, Z], toWorkOn: [Z, E_ACUTE] };
const NO_LETTERS: LetterStatsView = { letters: [], toWorkOn: [] };

const SESSION_E_ACUTE: LetterStatView = { letter: "é", attempts: 6, errors: 3, accuracy: 0.5, level: "weak", averageMs: 310 };
const SESSION_LETTERS: LetterStatsView = {
  letters: [SESSION_E_ACUTE, { letter: "t", attempts: 3, errors: 0, accuracy: 1, level: "good", averageMs: 140 }],
  toWorkOn: [SESSION_E_ACUTE],
};

const FINISHED: SessionView = {
  typed: "",
  charStates: [],
  upcomingAnnounced: false,
  completedCount: 3,
  wordCount: 3,
  liveWpm: 48,
  accuracy: 0.9,
  finished: true,
  summary: {
    averageWpm: 41.6,
    accuracy: 0.876,
    wpmSeries: [30, 50, 45],
    letterStats: SESSION_LETTERS,
    lifetimeLetterStats: LIFETIME,
  },
};

describe("AppView", () => {
  let root: HTMLElement;
  const query = (selector: string) => root.querySelector<HTMLElement>(selector) as HTMLElement;
  const visibleScreens = () =>
    Array.from(root.querySelectorAll<HTMLElement>(".screen"))
      .filter((screen) => !screen.hidden)
      .map((screen) => screen.dataset.screen);
  const chars = () =>
    Array.from(root.querySelectorAll<HTMLElement>(".word > *"), (node) =>
      node.classList.contains("caret") ? "|" : `${node.textContent}:${node.className.replace("char ", "")}`,
    );

  beforeEach(() => {
    document.body.replaceChildren();
    root = document.createElement("main");
    document.body.append(root);
  });

  describe("home", () => {
    it("starts on the home screen, inviting to press Enter", () => {
      new AppView(root, { showNext: false });
      expect(visibleScreens()).toEqual(["home"]);
      expect(query('[data-screen="home"]').textContent).toContain("Appuie sur Entrée pour commencer");
    });

    it("comes back to the home screen", () => {
      const view = new AppView(root, { showNext: false });
      view.render(typingView());
      view.showHome();
      expect(visibleScreens()).toEqual(["home"]);
    });

    it("shows a notice, hidden until there is one", () => {
      const view = new AppView(root, { showNext: false });
      expect(query(".notice").hidden).toBe(true);
      view.showNotice("Clips absents : lance `pnpm generate-clips`.");
      expect(query(".notice").hidden).toBe(false);
      expect(query(".notice").textContent).toBe("Clips absents : lance `pnpm generate-clips`.");
    });

    it("places the input before the option, so that Tab reaches the checkbox", () => {
      const { input } = new AppView(root, { showNext: false });
      const checkbox = query(".show-next input");
      expect(input.compareDocumentPosition(checkbox) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(checkbox.tabIndex).toBe(0);
      expect(input.tabIndex).toBe(0);
    });

    it("provides an input that does not help with the typing", () => {
      const { input } = new AppView(root, { showNext: false });
      expect(root.contains(input)).toBe(true);
      expect(input.getAttribute("autocomplete")).toBe("off");
      expect(input.getAttribute("autocapitalize")).toBe("off");
      expect(input.getAttribute("spellcheck")).toBe("false");
      expect(input.getAttribute("aria-label")).toBe("Saisie du mot dicté");
    });
  });

  describe("typing screen", () => {
    it("shows the current word, not typed yet, with the caret first", () => {
      const view = new AppView(root, { showNext: false });
      view.render(typingView());
      expect(visibleScreens()).toEqual(["typing"]);
      expect(chars()).toEqual(["|", "é:pending", "t:pending", "é:pending"]);
    });

    it("colors the typed characters and moves the caret", () => {
      const view = new AppView(root, { showNext: false });
      view.render(
        typingView({
          typed: "ér",
          charStates: [
            { char: "é", correct: true },
            { char: "r", correct: false },
          ],
        }),
      );
      expect(chars()).toEqual(["é:correct", "t:wrong", "|", "é:pending"]);
      expect(query(".wrong").dataset.typed).toBe("r");
    });

    it("shows the characters typed in excess after the word", () => {
      const view = new AppView(root, { showNext: false });
      view.render(
        typingView({
          currentWord: "le",
          typed: "lexy",
          charStates: [
            { char: "l", correct: true },
            { char: "e", correct: true },
            { char: "x", correct: false },
            { char: "y", correct: false },
          ],
        }),
      );
      expect(chars()).toEqual(["l:correct", "e:correct", "x:extra", "y:extra", "|"]);
    });

    it("is idempotent: rendering the same view twice keeps the same nodes", () => {
      const view = new AppView(root, { showNext: true });
      const state = typingView({ typed: "é", charStates: [{ char: "é", correct: true }] });
      view.render(state);
      const caret = query(".caret");
      const html = root.innerHTML;
      view.render({ ...state });
      expect(root.innerHTML).toBe(html);
      expect(query(".caret")).toBe(caret);
    });

    it("replaces the word when the next one comes", () => {
      const view = new AppView(root, { showNext: false });
      view.render(typingView({ typed: "é", charStates: [{ char: "é", correct: true }] }));
      view.render(typingView({ currentWord: "cœur", upcomingWord: "noël", completedCount: 1 }));
      expect(chars()).toEqual(["|", "c:pending", "œ:pending", "u:pending", "r:pending"]);
    });

    it("shows the live WPM, the accuracy and the progress", () => {
      const view = new AppView(root, { showNext: false });
      view.render(typingView({ liveWpm: 47.6, accuracy: 0.934, completedCount: 4, wordCount: 30 }));
      expect(query(".stat-wpm").textContent).toBe("48");
      expect(query(".stat-accuracy").textContent).toBe("93 %");
      expect(query(".stat-progress").textContent).toBe("4 / 30");
    });
  });

  describe("upcoming word", () => {
    it("is hidden by default, and absent from the page", () => {
      const view = new AppView(root, { showNext: false });
      view.render(typingView());
      expect(query(".upcoming").hidden).toBe(true);
      expect(root.textContent).not.toContain("cœur");
      expect(query(".show-next input")).toHaveProperty("checked", false);
    });

    it("is shown when the option is on", () => {
      const view = new AppView(root, { showNext: true });
      view.render(typingView());
      expect(query(".upcoming").hidden).toBe(false);
      expect(query(".upcoming").textContent).toBe("cœur");
      expect(query(".show-next input")).toHaveProperty("checked", true);
      expect(query(".show-next").textContent).toBe("afficher le mot à venir");
    });

    it("tells whether it has been announced", () => {
      const view = new AppView(root, { showNext: true });
      view.render(typingView());
      expect(query(".upcoming").classList.contains("announced")).toBe(false);
      view.render(typingView({ upcomingAnnounced: true }));
      expect(query(".upcoming").classList.contains("announced")).toBe(true);
    });

    it("shows nothing on the last word", () => {
      const view = new AppView(root, { showNext: true });
      const { upcomingWord: _none, ...lastWord } = typingView();
      view.render(lastWord);
      expect(query(".upcoming").hidden).toBe(true);
      expect(query(".upcoming").textContent).toBe("");
    });

    it("follows the checkbox at once and reports the change", () => {
      const changes: boolean[] = [];
      const view = new AppView(root, { showNext: false, onShowNextChange: (value) => changes.push(value) });
      view.render(typingView());
      const checkbox = query(".show-next input") as HTMLInputElement;

      checkbox.click();
      expect(query(".upcoming").textContent).toBe("cœur");
      checkbox.click();
      expect(query(".upcoming").hidden).toBe(true);
      expect(root.textContent).not.toContain("cœur");
      expect(changes).toEqual([true, false]);
    });
  });

  describe("summary screen", () => {
    it("shows the average WPM, the accuracy, the curve and how to restart", () => {
      const view = new AppView(root, { showNext: false });
      view.render(FINISHED);
      expect(visibleScreens()).toEqual(["summary"]);
      expect(query(".results").getAttribute("aria-live")).toBe("polite");
      expect(query(".result-wpm").textContent).toBe("42");
      expect(query(".result-accuracy").textContent).toBe("88 %");
      expect(root.querySelector(".chart polyline")?.getAttribute("points")?.split(" ")).toHaveLength(3);
      expect(query('[data-screen="summary"]').textContent).toContain("Entrée pour recommencer");
    });

    it("does not redraw the curve when rendered again", () => {
      const view = new AppView(root, { showNext: false });
      view.render(FINISHED);
      const chart = root.querySelector(".chart");
      view.render({ ...FINISHED });
      expect(root.querySelector(".chart")).toBe(chart);
      expect(root.querySelectorAll(".chart")).toHaveLength(1);
    });

    it("redraws the curve for another session", () => {
      const view = new AppView(root, { showNext: false });
      view.render(FINISHED);
      view.render({
        ...FINISHED,
        summary: { averageWpm: 60, accuracy: 1, wpmSeries: [60, 60], letterStats: NO_LETTERS, lifetimeLetterStats: NO_LETTERS },
      });
      expect(root.querySelectorAll(".chart")).toHaveLength(1);
      expect(query(".result-wpm").textContent).toBe("60");
      expect(root.querySelector(".chart polyline")?.getAttribute("points")?.split(" ")).toHaveLength(2);
    });

    it("goes back to typing for a new session", () => {
      const view = new AppView(root, { showNext: false });
      view.render(FINISHED);
      view.render(typingView());
      expect(visibleScreens()).toEqual(["typing"]);
    });
  });

  describe("letter statistics on the summary screen", () => {
    const letters = (scope: ParentNode = root) =>
      Array.from(scope.querySelectorAll(".letter-tile .tile-letter"), (node) => node.textContent);
    const scopeButtons = () => Array.from(root.querySelectorAll<HTMLButtonElement>(".letters .scope-button"));
    const pressed = () => scopeButtons().map((button) => button.getAttribute("aria-pressed"));

    it("shows a « Lettres » section under the curve, before the restart prompt", () => {
      const view = new AppView(root, { showNext: false });
      view.render(FINISHED);
      const summary = query('[data-screen="summary"]');
      const section = query('[data-screen="summary"] .letters');
      expect(section.querySelector("h3")?.textContent).toBe("Lettres");
      const order = Array.from(summary.children);
      expect(order.indexOf(section)).toBeGreaterThan(order.indexOf(query(".chart-slot")));
      expect(order.indexOf(section)).toBeLessThan(order.indexOf(query('[data-screen="summary"] .prompt')));
    });

    it("starts on the letters of the session", () => {
      const view = new AppView(root, { showNext: false });
      view.render(FINISHED);
      expect(letters(query(".letters"))).toEqual(["é", "t"]);
      expect(query(".letters .letters-weak").textContent).toBe("À travailler : é");
    });

    it("offers a session / lifetime switch made of real buttons that say which one is on", () => {
      const view = new AppView(root, { showNext: false });
      view.render(FINISHED);
      expect(scopeButtons().map((button) => button.textContent)).toEqual(["session", "cumul"]);
      expect(scopeButtons().map((button) => button.type)).toEqual(["button", "button"]);
      expect(scopeButtons().map((button) => button.tabIndex)).toEqual([0, 0]);
      expect(pressed()).toEqual(["true", "false"]);
      expect(query(".letters .scope").getAttribute("role")).toBe("group");
      expect(query(".letters .scope").getAttribute("aria-label")).toBe("Période des statistiques");
    });

    it("switches to the lifetime letters and back", () => {
      const view = new AppView(root, { showNext: false });
      view.render(FINISHED);
      scopeButtons()[1]?.click();
      expect(pressed()).toEqual(["false", "true"]);
      expect(letters(query(".letters"))).toEqual(["é", "t", "z"]);
      expect(query(".letters .letters-weak").textContent).toBe("À travailler : z, é");
      scopeButtons()[0]?.click();
      expect(pressed()).toEqual(["true", "false"]);
      expect(letters(query(".letters"))).toEqual(["é", "t"]);
    });

    it("keeps the chosen scope when the same summary is rendered again", () => {
      const view = new AppView(root, { showNext: false });
      view.render(FINISHED);
      scopeButtons()[1]?.click();
      const grid = root.querySelector(".letters .letter-grid");
      view.render({ ...FINISHED });
      expect(pressed()).toEqual(["false", "true"]);
      expect(root.querySelector(".letters .letter-grid")).toBe(grid);
    });

    it("comes back to the session scope for another session", () => {
      const view = new AppView(root, { showNext: false });
      view.render(FINISHED);
      scopeButtons()[1]?.click();
      view.render({
        ...FINISHED,
        summary: {
          averageWpm: 60,
          accuracy: 1,
          wpmSeries: [60],
          letterStats: { letters: [{ letter: "k", attempts: 3, errors: 0, accuracy: 1, level: "good" }], toWorkOn: [] },
          lifetimeLetterStats: LIFETIME,
        },
      });
      expect(pressed()).toEqual(["true", "false"]);
      expect(letters(query(".letters"))).toEqual(["k"]);
    });
  });

  describe("letter statistics on the home screen", () => {
    const details = () => query('[data-screen="home"] details.letters-home') as HTMLDetailsElement;

    it("shows nothing while there are no lifetime statistics", () => {
      const view = new AppView(root, { showNext: false });
      expect(details().hidden).toBe(true);
      view.showHome();
      expect(details().hidden).toBe(true);
      view.showHome(NO_LETTERS);
      expect(details().hidden).toBe(true);
    });

    it("shows the lifetime grid folded in a details element", () => {
      const view = new AppView(root, { showNext: false });
      view.showHome(LIFETIME);
      expect(details().hidden).toBe(false);
      expect(details().open).toBe(false);
      expect(details().querySelector("summary .summary-label")?.textContent).toBe("Statistiques par lettre");
      expect(Array.from(details().querySelectorAll(".tile-letter"), (node) => node.textContent)).toEqual(["é", "t", "z"]);
      expect(details().querySelector(".letters-weak")?.textContent).toBe("À travailler : z, é");
    });

    it("keeps the fold marker of the details away from screen readers", () => {
      new AppView(root, { showNext: false });
      const marker = details().querySelector("summary .summary-marker");
      expect(marker?.getAttribute("aria-hidden")).toBe("true");
    });

    it("hides it again once the statistics are gone", () => {
      const view = new AppView(root, { showNext: false });
      view.showHome(LIFETIME);
      view.showHome(NO_LETTERS);
      expect(details().hidden).toBe(true);
      expect(details().querySelectorAll(".letter-tile")).toHaveLength(0);
    });

    it("has a reset button that calls the registered handler", () => {
      const view = new AppView(root, { showNext: false });
      view.showHome(LIFETIME);
      const button = details().querySelector<HTMLButtonElement>("button.reset-stats") as HTMLButtonElement;
      expect(button.textContent).toBe("Réinitialiser");
      expect(button.type).toBe("button");
      button.click();
      let calls = 0;
      view.onResetLetterStats(() => {
        calls += 1;
      });
      button.click();
      expect(calls).toBe(1);
    });
  });
});
