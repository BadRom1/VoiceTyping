import type { LetterStatsView, SessionSummary, SessionView } from "../../application";
import type { ExcludableLetter, LayoutId } from "../../domain";
import type { AppMode } from "../config/options";
import { ExcludedLettersPanel } from "./excluded-letters-panel";
import { element, percent } from "./format";
import { DEFAULT_HOME_STATE, LearningHome, type HomeState, type LevelStep } from "./learning-home";
import { DRILL_NOTE, lessonReminder, lessonResult } from "./learning-messages";
import { LetterStatsPanel } from "./letter-stats-panel";
import { voiceCredit } from "./voice-credit";
import { wordFocusLine } from "./word-focus-line";
import { renderWpmChart } from "./wpm-chart";

export interface AppViewOptions {
  /** Initial state of « afficher le mot à venir ». */
  readonly showNext: boolean;
  readonly onShowNextChange?: (showNext: boolean) => void;
  /** The letters that may be left out of the word list, and those that are; without any, no such section. */
  readonly excludedLetters?: { readonly choices: readonly ExcludableLetter[]; readonly excluded: readonly string[] };
}

const DICTATION_HINT = "Écoute le mot, tape-le, puis valide avec espace. Échap pour abandonner.";
const LEARNING_HINT =
  "Tape ce qui est affiché, puis valide avec espace. Les mots sont dictés, les suites de lettres ne le sont pas. Échap pour abandonner.";


type ScreenName = "home" | "typing" | "summary";

function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) {
    node.textContent = text;
  }
}

type StatsScope = "session" | "lifetime";

const SCOPE_LABELS: Record<StatsScope, string> = { session: "session", lifetime: "cumul" };

/**
 * The whole page, built once; `render` then only reflects a `SessionView` into it. Rendering is
 * idempotent: the same view rendered twice leaves the DOM untouched.
 */
export class AppView {
  /** Invisible field capturing the keyboard; the caller keeps it focused. */
  readonly input: HTMLInputElement;
  private readonly screens: Record<ScreenName, HTMLElement>;
  private readonly notice: HTMLElement;
  private readonly word: HTMLElement;
  private readonly upcoming: HTMLElement;
  private readonly wpm: HTMLElement;
  private readonly accuracy: HTMLElement;
  private readonly progress: HTMLElement;
  private readonly resultWpm: HTMLElement;
  private readonly resultAccuracy: HTMLElement;
  private readonly chartSlot: HTMLElement;
  private readonly summaryLetters = new LetterStatsPanel();
  private readonly scopeButtons: Record<StatsScope, HTMLButtonElement>;
  private readonly homeLetters = new LetterStatsPanel();
  private readonly homeDetails: HTMLDetailsElement;
  private readonly homeHint: HTMLElement;
  private readonly wordFocus: HTMLElement;
  private readonly learningHome: LearningHome;
  private readonly excludedLetters: ExcludedLettersPanel | undefined;
  private readonly lessonReminder: HTMLElement;
  private readonly drillNote: HTMLElement;
  private readonly learningStatus: HTMLElement;
  private readonly lessonResult: HTMLElement;
  private resetLetterStats: () => void = () => {};
  private showNext: boolean;
  private lastView: SessionView | undefined = undefined;
  private wordKey: string | undefined = undefined;
  private summaryKey: string | undefined = undefined;

  constructor(root: HTMLElement, options: AppViewOptions) {
    this.showNext = options.showNext;

    this.input = element("input", "capture");
    this.input.type = "text";
    this.input.setAttribute("aria-label", "Saisie du mot affiché");
    this.input.setAttribute("autocomplete", "off");
    this.input.setAttribute("autocapitalize", "off");
    this.input.setAttribute("autocorrect", "off");
    this.input.setAttribute("spellcheck", "false");

    this.notice = element("p", "notice");
    this.notice.hidden = true;
    this.notice.setAttribute("role", "status");

    const home = this.screen("home");
    this.homeHint = element("p", "hint", DICTATION_HINT);
    this.wordFocus = element("p", "word-focus");
    this.wordFocus.hidden = true;
    this.learningHome = new LearningHome(this.input);
    home.append(
      element("h1", "title", "VoiceTyping"),
      element("p", "prompt", "Appuie sur Entrée pour commencer"),
      this.homeHint,
      this.wordFocus,
      this.learningHome.modeChoice,
      this.learningHome.layoutChoice,
      this.learningHome.panel,
    );
    this.homeDetails = element("details", "fold letters-home");
    this.homeDetails.hidden = true;
    const reset = element("button", "reset-stats", "Réinitialiser");
    reset.type = "button";
    reset.addEventListener("click", () => this.resetLetterStats());
    const foldMarker = element("span", "summary-marker", "▸");
    foldMarker.setAttribute("aria-hidden", "true");
    const foldSummary = element("summary", "");
    foldSummary.append(foldMarker, element("span", "summary-label", "Statistiques par lettre"));
    this.homeDetails.append(foldSummary, this.homeLetters.element, reset);
    home.append(this.homeDetails);
    const { choices = [], excluded = [] } = options.excludedLetters ?? {};
    this.excludedLetters = choices.length > 0 ? new ExcludedLettersPanel(choices, excluded) : undefined;
    if (this.excludedLetters !== undefined) {
      home.append(this.excludedLetters.element);
    }
    home.append(voiceCredit());

    const typing = this.screen("typing");
    const stats = element("div", "stats");
    this.wpm = this.stat(stats, "stat-wpm", "mots/min");
    this.accuracy = this.stat(stats, "stat-accuracy", "précision");
    this.progress = this.stat(stats, "stat-progress", "mots");
    this.word = element("div", "word");
    this.word.setAttribute("aria-live", "off");
    this.upcoming = element("div", "upcoming");
    this.upcoming.hidden = true;
    // Both lines keep their place whatever they say, so that the word above does not move.
    this.drillNote = element("p", "drill-note");
    this.lessonReminder = element("p", "lesson-reminder");
    this.learningStatus = element("div", "learning-status");
    this.learningStatus.hidden = true;
    this.learningStatus.append(this.drillNote, this.lessonReminder);
    typing.append(stats, this.word, this.upcoming, this.learningStatus);

    const summary = this.screen("summary");
    const results = element("div", "stats results");
    results.setAttribute("aria-live", "polite");
    this.resultWpm = this.stat(results, "result-wpm", "mots/min en moyenne");
    this.resultAccuracy = this.stat(results, "result-accuracy", "précision");
    this.chartSlot = element("div", "chart-slot");
    const letters = element("section", "letters");
    const scope = element("div", "scope");
    scope.setAttribute("role", "group");
    scope.setAttribute("aria-label", "Période des statistiques");
    this.scopeButtons = { session: this.scopeButton("session"), lifetime: this.scopeButton("lifetime") };
    scope.append(this.scopeButtons.session, this.scopeButtons.lifetime);
    letters.append(element("h3", "letters-title", "Lettres"), scope, this.summaryLetters.element);
    this.lessonResult = element("p", "lesson-result");
    this.lessonResult.hidden = true;
    this.lessonResult.setAttribute("aria-live", "polite");
    summary.append(
      element("h2", "title", "Session terminée"),
      this.lessonResult,
      results,
      this.chartSlot,
      letters,
      element("p", "prompt", "Entrée pour recommencer"),
    );

    this.screens = { home, typing, summary };

    const toggle = element("label", "show-next");
    const checkbox = element("input", "");
    checkbox.type = "checkbox";
    checkbox.checked = this.showNext;
    checkbox.addEventListener("change", () => {
      this.showNext = checkbox.checked;
      options.onShowNextChange?.(this.showNext);
      if (this.lastView !== undefined) {
        this.renderUpcoming(this.lastView);
      }
    });
    toggle.append(checkbox, "afficher le mot à venir");

    // The input comes first, so that Tab goes from the typing to the controls of the screen being
    // shown (mode, layout and level on the home screen), then to the option.
    root.replaceChildren(this.input, this.notice, home, typing, summary, toggle);
    this.show("home");
  }

  /**
   * `lifetimeLetterStats`: the letters of every finished session; without any, the section is hidden.
   * `state`: the mode and, in learning mode, where the chosen layout stands.
   */
  showHome(lifetimeLetterStats: LetterStatsView = { letters: [], toWorkOn: [] }, state: HomeState = DEFAULT_HOME_STATE): void {
    this.learningHome.update(state);
    setText(this.homeHint, state.mode === "learn" ? LEARNING_HINT : DICTATION_HINT);
    const focus = state.mode === "dictation" && state.wordFocus !== undefined ? wordFocusLine(state.wordFocus) : undefined;
    setText(this.wordFocus, focus ?? "");
    this.wordFocus.hidden = focus === undefined;
    this.homeLetters.update(lifetimeLetterStats);
    this.homeDetails.hidden = lifetimeLetterStats.letters.length === 0;
    this.show("home");
  }

  /** Registers what the « Réinitialiser » button does; asking for a confirmation is up to the handler. */
  onResetLetterStats(handler: () => void): void {
    this.resetLetterStats = handler;
  }

  onModeChange(handler: (mode: AppMode) => void): void {
    this.learningHome.onModeChange = handler;
  }

  onLayoutChange(handler: (layout: LayoutId) => void): void {
    this.learningHome.onLayoutChange = handler;
  }

  /** Registers what a toggle of « Lettres exclues » does: it is given the set the click asks for. */
  onExcludedLettersChange(handler: (letters: string[]) => void): void {
    if (this.excludedLetters !== undefined) {
      this.excludedLetters.onChange = handler;
    }
  }

  /** Shows these letters as the excluded ones. */
  setExcludedLetters(letters: readonly string[]): void {
    this.excludedLetters?.setExcluded(letters);
  }

  /** Registers what the « Niveau précédent » and « Niveau suivant » buttons do. */
  onLevelStep(handler: (step: LevelStep) => void): void {
    this.learningHome.onLevelStep = handler;
  }

  showNotice(text: string): void {
    setText(this.notice, text);
    this.notice.hidden = false;
  }

  render(view: SessionView): void {
    this.lastView = view;
    if (view.finished && view.summary !== undefined) {
      this.renderSummary(view.summary);
      this.show("summary");
      return;
    }
    this.renderWord(view);
    this.renderUpcoming(view);
    this.renderLearning(view);
    setText(this.wpm, String(Math.round(view.liveWpm)));
    setText(this.accuracy, percent(view.accuracy));
    setText(this.progress, `${view.completedCount} / ${view.wordCount}`);
    this.show("typing");
  }

  private screen(name: ScreenName): HTMLElement {
    const section = element("section", "screen");
    section.dataset.screen = name;
    return section;
  }

  private scopeButton(scope: StatsScope): HTMLButtonElement {
    const button = element("button", "scope-button", SCOPE_LABELS[scope]);
    button.type = "button";
    button.addEventListener("click", () => this.showScope(scope));
    return button;
  }

  private showScope(scope: StatsScope): void {
    for (const [name, button] of Object.entries(this.scopeButtons)) {
      button.setAttribute("aria-pressed", String(name === scope));
    }
    const summary = this.lastView?.summary;
    if (summary !== undefined) {
      this.summaryLetters.update(scope === "session" ? summary.letterStats : summary.lifetimeLetterStats);
    }
  }

  private stat(parent: HTMLElement, className: string, label: string): HTMLElement {
    const box = element("div", "stat");
    const value = element("span", `stat-value ${className}`);
    box.append(value, element("span", "stat-label", label));
    parent.append(box);
    return value;
  }

  private show(name: ScreenName): void {
    for (const [screenName, section] of Object.entries(this.screens)) {
      const hidden = screenName !== name;
      if (section.hidden !== hidden) {
        section.hidden = hidden;
      }
    }
  }

  private renderWord(view: SessionView): void {
    const expected = Array.from(view.currentWord ?? "");
    const key = `${expected.join("")}\u0000${view.charStates.map((state) => state.char).join("")}`;
    if (key === this.wordKey) {
      return;
    }
    this.wordKey = key;
    const typedCount = view.charStates.length;
    const nodes: HTMLElement[] = [];
    for (let index = 0; index < Math.max(expected.length, typedCount); index += 1) {
      if (index === typedCount) {
        nodes.push(element("span", "caret"));
      }
      const typed = view.charStates[index];
      const wanted = expected[index];
      if (typed === undefined) {
        nodes.push(element("span", "char pending", wanted));
      } else if (typed.correct) {
        nodes.push(element("span", "char correct", typed.char));
      } else if (wanted === undefined) {
        nodes.push(element("span", "char extra", typed.char));
      } else {
        // Like Monkeytype: the expected letter, in the error color.
        const wrong = element("span", "char wrong", wanted);
        wrong.dataset.typed = typed.char;
        nodes.push(wrong);
      }
    }
    if (typedCount >= expected.length) {
      nodes.push(element("span", "caret"));
    }
    this.word.replaceChildren(...nodes);
  }

  private renderUpcoming(view: SessionView): void {
    const word = this.showNext && !view.finished ? view.upcomingWord : undefined;
    setText(this.upcoming, word ?? "");
    const hidden = word === undefined;
    if (this.upcoming.hidden !== hidden) {
      this.upcoming.hidden = hidden;
    }
    // Brighter once the voice has said it: a sequence of letters is never said.
    this.upcoming.classList.toggle("announced", !hidden && view.upcomingAnnounced && view.upcomingWordSpoken !== false);
  }

  private renderLearning({ learning, currentWordSpoken }: SessionView): void {
    const hidden = learning === undefined;
    if (this.learningStatus.hidden !== hidden) {
      this.learningStatus.hidden = hidden;
    }
    setText(this.lessonReminder, learning === undefined ? "" : lessonReminder(learning));
    setText(this.drillNote, currentWordSpoken ? "" : DRILL_NOTE);
  }

  private renderSummary(summary: SessionSummary): void {
    const key = JSON.stringify(summary);
    if (key === this.summaryKey) {
      return;
    }
    this.summaryKey = key;
    setText(this.resultWpm, String(Math.round(summary.averageWpm)));
    setText(this.resultAccuracy, percent(summary.accuracy));
    const result = lessonResult(summary);
    setText(this.lessonResult, result ?? "");
    this.lessonResult.hidden = result === undefined;
    this.lessonResult.dataset.outcome = summary.learning?.passed === true ? "passed" : "retry";
    this.chartSlot.replaceChildren(renderWpmChart(summary.wpmSeries));
    this.showScope("session");
  }
}
