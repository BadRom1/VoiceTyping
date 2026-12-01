// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import type { SessionView } from "../../application";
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

const FINISHED: SessionView = {
  typed: "",
  charStates: [],
  upcomingAnnounced: false,
  completedCount: 3,
  wordCount: 3,
  liveWpm: 48,
  accuracy: 0.9,
  finished: true,
  summary: { averageWpm: 41.6, accuracy: 0.876, wpmSeries: [30, 50, 45] },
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
      view.render({ ...FINISHED, summary: { averageWpm: 60, accuracy: 1, wpmSeries: [60, 60] } });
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
});
