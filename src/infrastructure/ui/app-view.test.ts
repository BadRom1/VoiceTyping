// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import type { LearningStateView, LearningSummaryView, LetterStatView, LetterStatsView, SessionView } from "../../application";
import { AppView } from "./app-view";

function typingView(overrides: Partial<SessionView> = {}): SessionView {
  return {
    currentWord: "été",
    currentWordSpoken: true,
    typed: "",
    charStates: [],
    upcomingWord: "cœur",
    upcomingWordSpoken: true,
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
  currentWordSpoken: true,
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

    it("ends with the credit of the Piper voice, linking to its dataset and naming the licence", () => {
      new AppView(root, { showNext: false });
      const home = query('[data-screen="home"]');
      const credit = home.querySelector("footer.credit") as HTMLElement;
      expect(home.lastElementChild).toBe(credit);
      expect(credit.textContent).toContain("CC BY 4.0");
      expect(credit.querySelector("a")?.getAttribute("href")).toBe("https://datashare.ed.ac.uk/handle/10283/2353");
    });

    it("keeps the credit last when letters can be excluded", () => {
      new AppView(root, { showNext: false, excludedLetters: { choices: [{ letter: "œ", wordCount: 6 }], excluded: [] } });
      const home = query('[data-screen="home"]');
      expect(home.lastElementChild?.className).toBe("credit");
    });

    it("shows the credit on the home screen only", () => {
      const view = new AppView(root, { showNext: false });
      view.render(typingView());
      expect(Array.from(root.querySelectorAll("footer.credit"), (node) => node.closest(".screen")?.hasAttribute("hidden"))).toEqual([true]);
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
      expect(input.getAttribute("aria-label")).toBe("Saisie du mot affiché");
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
      expect(query(".result-accuracy").textContent).toBe("87 %");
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

  describe("excluded letters on the home screen", () => {
    const CHOICES = [
      { letter: "ï", wordCount: 1 },
      { letter: "œ", wordCount: 6 },
    ];
    const toggles = () => Array.from(root.querySelectorAll<HTMLButtonElement>("button.excluded-letter"));
    const pressed = () => toggles().map((button) => button.getAttribute("aria-pressed"));

    it("has no such section when no letter may be excluded", () => {
      new AppView(root, { showNext: false });
      expect(root.querySelector(".excluded-letters")).toBeNull();
    });

    it("offers the letters at the end of the home screen, just above the credit, in both modes", () => {
      const view = new AppView(root, { showNext: false, excludedLetters: { choices: CHOICES, excluded: ["œ"] } });
      const section = query('[data-screen="home"] > details.excluded-letters');
      expect(section.nextElementSibling).toBe(query('[data-screen="home"]').lastElementChild);
      expect(section.nextElementSibling?.className).toBe("credit");
      expect(pressed()).toEqual(["false", "true"]);
      view.showHome(NO_LETTERS, { mode: "learn", layout: "azerty" });
      expect(section.hidden).toBe(false);
    });

    it("hands a click to the registered handler and shows the set it is then told", () => {
      const view = new AppView(root, { showNext: false, excludedLetters: { choices: CHOICES, excluded: ["œ"] } });
      const asked: string[][] = [];
      view.onExcludedLettersChange((letters) => asked.push(letters));
      toggles()[0]?.click();
      expect(asked).toEqual([["ï", "œ"]]);
      expect(pressed()).toEqual(["false", "true"]);
      view.setExcludedLetters(["ï", "œ"]);
      expect(pressed()).toEqual(["true", "true"]);
    });
  });

  describe("mode and learning controls on the home screen", () => {
    const AZERTY_3: LearningStateView = {
      layout: "azerty",
      level: 3,
      levelCount: 16,
      unlocked: ["f", "j", "d", "k", "s", "l"],
      focus: ["s", "l"],
    };
    const radios = (name: string) => Array.from(root.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${name}"]`));
    const labelOf = (radio: HTMLInputElement) => radio.closest("label")?.textContent;
    const keys = (state: string) => Array.from(root.querySelectorAll(`.key[data-state="${state}"]`), (node) => node.textContent);
    const step = (direction: -1 | 1) => query(`.level-step[data-step="${direction}"]`) as HTMLButtonElement;

    it("offers the mode as two native radio buttons in a fieldset with a legend", () => {
      new AppView(root, { showNext: false });
      const fieldset = query("fieldset.mode-choice");
      expect(fieldset.querySelector("legend")?.textContent).toBe("Mode");
      expect(radios("mode").map(labelOf)).toEqual(["Dictée", "Apprentissage"]);
      expect(radios("mode").map((radio) => radio.checked)).toEqual([true, false]);
      expect(radios("mode").every((radio) => fieldset.contains(radio))).toBe(true);
    });

    it("hides the layout and the progression in dictation", () => {
      const view = new AppView(root, { showNext: false });
      view.showHome(NO_LETTERS, { mode: "dictation", layout: "ergol" });
      expect(query("fieldset.layout-choice").hidden).toBe(true);
      expect(query(".learning-home").hidden).toBe(true);
      expect(query(".hint").textContent).toContain("Écoute le mot");
    });

    describe("favoured letters", () => {
      const FOCUS = { unseen: ["x", "z", "œ"], weak: ["e", "t"] };

      it("names them under the hint in dictation", () => {
        const view = new AppView(root, { showNext: false });
        view.showHome(NO_LETTERS, { mode: "dictation", layout: "azerty", wordFocus: FOCUS });
        const line = query(".word-focus");
        expect(line.hidden).toBe(false);
        expect(line.textContent).toBe("Mots favorisés — pas encore tapées : x, z, œ · plus de fautes : e, t");
        expect(query(".hint").nextElementSibling).toBe(line);
      });

      it("has no line without them, nor when there is nothing to favour", () => {
        const view = new AppView(root, { showNext: false });
        expect(query(".word-focus").hidden).toBe(true);
        view.showHome(NO_LETTERS, { mode: "dictation", layout: "azerty", wordFocus: FOCUS });
        view.showHome(NO_LETTERS, { mode: "dictation", layout: "azerty" });
        expect(query(".word-focus").hidden).toBe(true);
        expect(query(".word-focus").textContent).toBe("");
        view.showHome(NO_LETTERS, { mode: "dictation", layout: "azerty", wordFocus: { unseen: [], weak: [] } });
        expect(query(".word-focus").hidden).toBe(true);
      });

      it("has no line in learning mode", () => {
        const view = new AppView(root, { showNext: false });
        view.showHome(NO_LETTERS, { mode: "learn", layout: "azerty", learning: AZERTY_3, wordFocus: FOCUS });
        expect(query(".word-focus").hidden).toBe(true);
      });

      it("writes the letters as text, never as markup", () => {
        const view = new AppView(root, { showNext: false });
        view.showHome(NO_LETTERS, { mode: "dictation", layout: "azerty", wordFocus: { unseen: [], weak: ["<b>x</b>"] } });
        expect(query(".word-focus").querySelector("b")).toBeNull();
        expect(query(".word-focus").textContent).toContain("<b>x</b>");
      });
    });

    it("offers the three layouts as radio buttons in learning mode", () => {
      const view = new AppView(root, { showNext: false });
      view.showHome(NO_LETTERS, { mode: "learn", layout: "azerty", learning: AZERTY_3 });
      const fieldset = query("fieldset.layout-choice");
      expect(fieldset.hidden).toBe(false);
      expect(fieldset.querySelector("legend")?.textContent).toBe("Disposition du clavier");
      expect(radios("layout").map(labelOf)).toEqual(["QWERTY", "AZERTY", "Ergo-L"]);
      expect(radios("layout").map((radio) => radio.value)).toEqual(["qwerty", "azerty", "ergol"]);
      expect(radios("layout").map((radio) => radio.checked)).toEqual([false, true, false]);
      expect(radios("mode").map((radio) => radio.checked)).toEqual([false, true]);
      expect(query(".hint").textContent).toContain("suites de lettres");
    });

    it("shows the level, the new letters and the unlocked ones", () => {
      const view = new AppView(root, { showNext: false });
      view.showHome(NO_LETTERS, { mode: "learn", layout: "azerty", learning: AZERTY_3 });
      expect(query(".learning-home").hidden).toBe(false);
      expect(query(".level-label").textContent).toBe("Niveau 3 / 16");
      expect(query(".lesson-new").textContent).toBe("Nouvelles lettres : s l");
      expect(Array.from(root.querySelectorAll(".lesson-new .new-letter"), (node) => node.textContent)).toEqual(["s", "l"]);
      expect(query(".lesson-unlocked").textContent).toBe("Lettres débloquées : f j d k s l");
      expect(query(".lesson-hint").hidden).toBe(true);
    });

    it("draws the keyboard as three rows of ten keys telling new, unlocked and locked keys apart", () => {
      const view = new AppView(root, { showNext: false });
      view.showHome(NO_LETTERS, { mode: "learn", layout: "azerty", learning: AZERTY_3 });
      const rows = Array.from(root.querySelectorAll(".keyboard .keyboard-row"));
      expect(rows.map((row) => row.children.length)).toEqual([10, 10, 10]);
      expect(rows.map((row) => row.textContent)).toEqual(["azertyuiop", "qsdfghjklm", "wxcvbn,;:!"]);
      expect(keys("new")).toEqual(["s", "l"]);
      expect(keys("unlocked")).toEqual(["d", "f", "j", "k"]);
      expect(keys("locked")).toHaveLength(20);
      expect(keys("none")).toEqual([",", ";", ":", "!"]);
    });

    it("labels the diagram as one image saying what it shows: how much is unlocked and where the new keys are", () => {
      const view = new AppView(root, { showNext: false });
      const show = (learning: LearningStateView) => view.showHome(NO_LETTERS, { mode: "learn", layout: learning.layout, learning });
      const label = () => query(".keyboard").getAttribute("aria-label");
      show(AZERTY_3);
      expect(query(".keyboard").getAttribute("role")).toBe("img");
      expect(label()).toBe("Clavier AZERTY : 6 touches débloquées sur 26, nouvelles touches s et l sur la rangée de repos");
      show({ ...AZERTY_3, level: 6, unlocked: ["f", "j", "d", "k", "s", "l", "q", "m", "g", "h", "r", "u"], focus: ["r", "u"] });
      expect(label()).toBe("Clavier AZERTY : 12 touches débloquées sur 26, nouvelles touches r et u sur la rangée du haut");
      show({ ...AZERTY_3, level: 11, unlocked: ["f", "v"], focus: ["v"] });
      expect(label()).toBe("Clavier AZERTY : 2 touches débloquées sur 26, nouvelle touche v sur la rangée du bas");
      show({ ...AZERTY_3, level: 1, unlocked: ["f"], focus: ["f"] });
      expect(label()).toBe("Clavier AZERTY : 1 touche débloquée sur 26, nouvelle touche f sur la rangée de repos");
      show({ ...AZERTY_3, level: 16, unlocked: ["f", "j", "é"], focus: ["é"] });
      expect(label()).toBe("Clavier AZERTY : 2 touches débloquées sur 26, les nouvelles lettres ne sont pas sur le schéma");
    });

    it("announces the level and its new letters in a live region, only when they change", () => {
      const view = new AppView(root, { showNext: false });
      const live = query(".level-announcement");
      expect(live.getAttribute("aria-live")).toBe("polite");
      expect(live.textContent).toBe("");
      expect(root.querySelectorAll('[data-screen="home"] [aria-live]')).toHaveLength(1);
      view.showHome(NO_LETTERS, { mode: "learn", layout: "azerty", learning: AZERTY_3 });
      expect(live.textContent).toBe("Niveau 3 sur 16. Nouvelles lettres : s, l.");
      const text = live.firstChild;
      const observer = new MutationObserver(() => {});
      observer.observe(live, { childList: true, characterData: true, subtree: true });
      view.showHome(NO_LETTERS, { mode: "learn", layout: "azerty", learning: { ...AZERTY_3 } });
      expect(observer.takeRecords()).toEqual([]);
      expect(live.firstChild).toBe(text);
      view.showHome(NO_LETTERS, { mode: "learn", layout: "azerty", learning: { ...AZERTY_3, level: 4, focus: ["q", "m"] } });
      expect(live.textContent).toBe("Niveau 4 sur 16. Nouvelles lettres : q, m.");
      observer.disconnect();
    });

    it("says how a level is passed, and warns when the session is too short for it", () => {
      const view = new AppView(root, { showNext: false });
      const show = (wordCount?: number) =>
        view.showHome(NO_LETTERS, { mode: "learn", layout: "azerty", learning: AZERTY_3, ...(wordCount !== undefined && { wordCount }) });
      show(30);
      expect(query(".lesson-rule").textContent).toBe(
        "Un niveau se valide sur une session : 90\u00a0% de précision et chaque nouvelle lettre tapée au moins 5 fois (une faute tolérée).",
      );
      expect(query(".lesson-short").hidden).toBe(true);
      show(15);
      expect(query(".lesson-short").hidden).toBe(true);
      show(14);
      expect(query(".lesson-short").hidden).toBe(false);
      expect(query(".lesson-short").textContent).toBe("Session courte : trop peu de frappes pour valider un niveau.");
      show();
      expect(query(".lesson-short").hidden).toBe(true);
    });

    it("draws the layout of the state it is given", () => {
      const view = new AppView(root, { showNext: false });
      const ergol: LearningStateView = { ...AZERTY_3, layout: "ergol", level: 1, unlocked: ["n", "r"], focus: ["n", "r"] };
      view.showHome(NO_LETTERS, { mode: "learn", layout: "ergol", learning: ergol });
      expect(Array.from(root.querySelectorAll(".keyboard-row"), (row) => row.textContent)).toEqual([
        "qcopwjmd★y",
        "asenflrtiu",
        "zx-vb.hg,k",
      ]);
      expect(keys("new")).toEqual(["n", "r"]);
      expect(keys("none")).toEqual(["★", "-", ".", ","]);
      expect(query(".keyboard").getAttribute("aria-label")).toBe(
        "Clavier Ergo-L : 2 touches débloquées sur 26, nouvelles touches n et r sur la rangée de repos",
      );
    });

    it("says that the accented letters are not on the diagram", () => {
      const view = new AppView(root, { showNext: false });
      const accents: LearningStateView = { ...AZERTY_3, level: 16, focus: ["é", "à"], unlocked: ["f", "j", "é", "à"] };
      view.showHome(NO_LETTERS, { mode: "learn", layout: "azerty", learning: accents });
      expect(query(".lesson-hint").hidden).toBe(false);
      expect(keys("new")).toEqual([]);
    });

    it("has two real step buttons, disabled at the bounds", () => {
      const view = new AppView(root, { showNext: false });
      const show = (level: number) => view.showHome(NO_LETTERS, { mode: "learn", layout: "azerty", learning: { ...AZERTY_3, level } });
      show(3);
      expect(step(-1).tagName).toBe("BUTTON");
      expect(step(-1).type).toBe("button");
      expect(step(-1).textContent).toBe("Niveau précédent");
      expect(step(1).textContent).toBe("Niveau suivant");
      expect([step(-1).disabled, step(1).disabled]).toEqual([false, false]);
      show(1);
      expect([step(-1).disabled, step(1).disabled]).toEqual([true, false]);
      show(16);
      expect([step(-1).disabled, step(1).disabled]).toEqual([false, true]);
    });

    it("reports the mode, the layout and the level steps asked for", () => {
      const view = new AppView(root, { showNext: false });
      const asked: string[] = [];
      view.onModeChange((mode) => asked.push(mode));
      view.onLayoutChange((layout) => asked.push(layout));
      view.onLevelStep((direction) => asked.push(String(direction)));
      view.showHome(NO_LETTERS, { mode: "learn", layout: "azerty", learning: AZERTY_3 });
      const pick = (radio: HTMLInputElement | undefined) => {
        if (radio !== undefined) {
          radio.checked = true;
          radio.dispatchEvent(new Event("change", { bubbles: true }));
        }
      };
      pick(radios("mode")[0]);
      pick(radios("layout")[2]);
      step(1).click();
      step(-1).click();
      expect(asked).toEqual(["dictation", "ergol", "1", "-1"]);
    });

    it("writes letters as text, never as markup", () => {
      const view = new AppView(root, { showNext: false });
      const hostile: LearningStateView = { ...AZERTY_3, focus: ["<b>x</b>"], unlocked: ["<i>y</i>"] };
      view.showHome(NO_LETTERS, { mode: "learn", layout: "azerty", learning: hostile });
      expect(root.querySelector(".learning-home b, .learning-home i")).toBeNull();
      expect(query(".lesson-new").textContent).toBe("Nouvelles lettres : <b>x</b>");
    });

    it("places the input before the controls of the home screen, so that Tab reaches them", () => {
      const { input } = new AppView(root, { showNext: false });
      for (const control of root.querySelectorAll('[data-screen="home"] input, [data-screen="home"] button')) {
        expect(input.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      }
    });
  });

  describe("learning session", () => {
    const LEARNING = { layout: "azerty" as const, level: 3, levelCount: 16, unlocked: ["f", "j", "d", "k", "s", "l"], focus: ["s", "l"] };

    it("shows nothing of it in dictation", () => {
      const view = new AppView(root, { showNext: false });
      view.render(typingView());
      expect(query(".learning-status").hidden).toBe(true);
      expect(query(".drill-note").textContent).toBe("");
      expect(query(".lesson-reminder").textContent).toBe("");
    });

    it("recalls the level and the new letters", () => {
      const view = new AppView(root, { showNext: false });
      view.render(typingView({ currentWord: "sls", learning: LEARNING }));
      expect(query(".learning-status").hidden).toBe(false);
      expect(query(".lesson-reminder").textContent).toBe("Niveau 3 / 16 · nouvelles lettres : s l");
    });

    it("says when the current word is a sequence of letters, which is not dictated", () => {
      const view = new AppView(root, { showNext: false });
      view.render(typingView({ currentWord: "slsl", currentWordSpoken: false, learning: LEARNING }));
      expect(query(".drill-note").textContent).toBe("suite de lettres (non dictée)");
      view.render(typingView({ currentWord: "sel", learning: LEARNING }));
      expect(query(".drill-note").textContent).toBe("");
    });

    it("does not mark an upcoming sequence of letters as announced by the voice", () => {
      const view = new AppView(root, { showNext: true });
      view.render(typingView({ upcomingWord: "slsl", upcomingWordSpoken: false, upcomingAnnounced: true, learning: LEARNING }));
      expect(query(".upcoming").textContent).toBe("slsl");
      expect(query(".upcoming").classList.contains("announced")).toBe(false);
      view.render(typingView({ upcomingWord: "sel", upcomingWordSpoken: true, upcomingAnnounced: true, learning: LEARNING }));
      expect(query(".upcoming").classList.contains("announced")).toBe(true);
    });

    it("hides it again for a dictation session", () => {
      const view = new AppView(root, { showNext: false });
      view.render(typingView({ currentWord: "slsl", currentWordSpoken: false, learning: LEARNING }));
      view.render(typingView());
      expect(query(".learning-status").hidden).toBe(true);
      expect(query(".drill-note").textContent).toBe("");
    });
  });

  describe("lesson result on the summary screen", () => {
    const finished = (learning: LearningSummaryView | undefined, accuracy = 0.876): SessionView => ({
      ...FINISHED,
      summary: {
        averageWpm: 41.6,
        accuracy,
        wpmSeries: [30, 50, 45],
        letterStats: SESSION_LETTERS,
        lifetimeLetterStats: LIFETIME,
        ...(learning !== undefined && { learning }),
      },
    });
    const BASE: LearningSummaryView = {
      passed: false,
      leveledUp: false,
      playedLevel: 3,
      level: 3,
      levelCount: 16,
      accuracyReached: true,
      blocking: [],
      targetAccuracy: 0.9,
      minAttempts: 5,
    };
    const result = () => query(".lesson-result");

    it("is hidden for a dictation", () => {
      const view = new AppView(root, { showNext: false });
      view.render(FINISHED);
      expect(result().hidden).toBe(true);
      expect(result().textContent).toBe("");
    });

    it("announces the passed level and its new letters, above the usual summary", () => {
      const view = new AppView(root, { showNext: false });
      view.render(finished({ ...BASE, passed: true, leveledUp: true, level: 4, newLetters: ["q", "m"] }));
      expect(result().hidden).toBe(false);
      expect(result().textContent).toBe("Niveau 3 réussi — nouvelles lettres : q m");
      expect(result().dataset.outcome).toBe("passed");
      expect(query(".result-wpm").textContent).toBe("42");
      expect(root.querySelector(".chart")).not.toBeNull();
      expect(query('[data-screen="summary"]').textContent).toContain("Entrée pour recommencer");
    });

    it("names the letters that block the level, each with what it lacks", () => {
      const view = new AppView(root, { showNext: false });
      view.render(
        finished({
          ...BASE,
          blocking: [
            { letter: "j", accuracy: 0.829, attempts: 12, reason: "accuracy" },
            { letter: "k", accuracy: 1, attempts: 3, reason: "attempts" },
            { letter: "l", accuracy: 1, attempts: 1, reason: "attempts" },
          ],
        }),
      );
      expect(result().textContent).toBe(
        "Encore un effort : j 82\u00a0% (objectif 90\u00a0%), k 3 essais (minimum 5), l 1 essai (minimum 5)",
      );
      expect(result().dataset.outcome).toBe("retry");
    });

    it("names the accuracy of the session when it is what is missing, never rounded up to the target", () => {
      const view = new AppView(root, { showNext: false });
      view.render(finished({ ...BASE, accuracyReached: false }, 0.899));
      expect(result().textContent).toBe("Encore un effort : précision 89\u00a0% (objectif 90\u00a0%)");
    });

    it("says how few accented letters were typed", () => {
      const view = new AppView(root, { showNext: false });
      view.render(finished({ ...BASE, playedLevel: 16, level: 16, groupAttempts: 3 }));
      expect(result().textContent).toBe("Encore un effort : lettres accentuées 3 essais (minimum 5)");
    });

    it("says so when the last level is passed", () => {
      const view = new AppView(root, { showNext: false });
      view.render(finished({ ...BASE, passed: true, playedLevel: 16, level: 16 }));
      expect(result().textContent).toBe("Niveau 16 réussi — c'était le dernier : toutes les lettres sont débloquées");
    });

    it("says so when the level was already further, raised from elsewhere", () => {
      const view = new AppView(root, { showNext: false });
      view.render(finished({ ...BASE, passed: true, level: 7 }));
      expect(result().textContent).toBe("Niveau 3 réussi — tu es déjà au niveau 7");
    });

    it("writes the accuracies like the letter tiles do", () => {
      const view = new AppView(root, { showNext: false });
      const session: LetterStatsView = {
        letters: [{ letter: "j", accuracy: 0.896, attempts: 29, errors: 3, level: "fair" }],
        toWorkOn: [],
      };
      view.render({
        ...FINISHED,
        summary: {
          averageWpm: 40,
          accuracy: 0.896,
          wpmSeries: [40],
          letterStats: session,
          lifetimeLetterStats: session,
          learning: {
            ...BASE,
            accuracyReached: false,
            blocking: [{ letter: "j", accuracy: 0.896, attempts: 29, reason: "accuracy" }],
          },
        },
      });
      expect(result().textContent).toBe("Encore un effort : précision 89\u00a0% (objectif 90\u00a0%), j 89\u00a0% (objectif 90\u00a0%)");
      expect(query('[data-screen="summary"] .tile-accuracy').textContent).toBe("89\u00a0%");
      expect(query(".result-accuracy").textContent).toBe("89\u00a0%");
    });

    it("says so when the next level could not be saved", () => {
      const view = new AppView(root, { showNext: false });
      view.render(finished({ ...BASE, passed: true }));
      expect(result().textContent).toBe("Niveau 3 réussi — le niveau suivant n'a pas pu être enregistré");
    });

    it("hides the result again for a dictation that follows", () => {
      const view = new AppView(root, { showNext: false });
      view.render(finished({ ...BASE, passed: true, leveledUp: true, level: 4, newLetters: ["q", "m"] }));
      view.render(FINISHED);
      expect(result().hidden).toBe(true);
    });
  });
});
