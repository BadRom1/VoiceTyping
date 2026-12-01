import type { LearningStateView, LetterStatsView, SessionView, StartSessionRequest, WordFocusView } from "../../application";
import type { LayoutId } from "../../domain";
import type { AppMode } from "../config/options";
import type { AppView } from "./app-view";
import type { LevelStep } from "./learning-home";
import { InputTranslator } from "./input-translator";

export interface TypingAppDeps {
  readonly view: AppView;
  readonly startSession: { execute(request?: StartSessionRequest): SessionView };
  readonly onKeystroke: { execute(key: string): SessionView | undefined };
  readonly getLetterStats: { execute(): LetterStatsView };
  readonly resetLetterStats: { execute(): void };
  readonly getLearningState: { execute(layout: LayoutId): LearningStateView };
  readonly setLearningLevel: { execute(layout: LayoutId, level: number): LearningStateView };
  /** The letters a dictation favours, named on the home screen; absent when the draw is not adaptive. */
  readonly getWordFocus?: { execute(): WordFocusView };
  /** Mode the page opens in. */
  readonly mode: AppMode;
  /** Keyboard layout the learning mode opens with. */
  readonly layout: LayoutId;
  /** Called when the user picks another mode, to remember it. */
  readonly onModeChange?: (mode: AppMode) => void;
  /** Called when the user picks another layout, to remember it. */
  readonly onLayoutChange?: (layout: LayoutId) => void;
  /** Called with the new set when the user toggles an excluded letter, to remember it and apply it. */
  readonly onExcludedLettersChange?: (letters: string[]) => void;
  /** Asks the user to confirm; `window.confirm` in the browser. */
  readonly confirm: (message: string) => boolean;
  readonly wordCount: number;
  /** Called from the Enter key press, a user gesture that lets the browser play audio. */
  readonly unlock: () => void;
  /** Silences the word being spoken and the ones waiting. */
  readonly cancelSpeech: () => void;
  /** Where Enter, Escape, clicks and focus are watched. */
  readonly document: Document;
}

/** Clicking these keeps the focus where the browser puts it. */
const INTERACTIVE = "a, button, summary, input, select, textarea, label, .debug";

/** Enter activates these: on them it is theirs, not the shortcut that starts a session. */
const ENTER_ACTIVATED = "a, button, summary";

const RESET_CONFIRMATION = "Effacer les statistiques par lettre ?";

type State = "home" | "typing" | "finished";

/**
 * Drives the page: Enter starts a session, typed keys go to the use cases, Escape abandons.
 * The view only changes on a key, so it is rendered after each one: there is no render loop.
 */
export class TypingApp {
  private readonly deps: TypingAppDeps;
  private state: State = "home";
  private mode: AppMode;
  private layout: LayoutId;
  private readonly abort = new AbortController();
  private translator: InputTranslator | undefined = undefined;

  constructor(deps: TypingAppDeps) {
    this.deps = deps;
    this.mode = deps.mode;
    this.layout = deps.layout;
  }

  start(): void {
    const { view, document } = this.deps;
    const { input } = view;
    const options = { signal: this.abort.signal };
    this.translator = new InputTranslator(input, (key) => this.onKey(key));
    document.addEventListener("keydown", (event) => this.onKeyDown(event), options);
    // The hidden input needs the focus to receive the keyboard, but must not trap it: the
    // checkbox stays reachable with Tab, and text stays selectable.
    document.addEventListener("click", (event) => this.onClick(event), options);
    document.addEventListener("change", () => this.onOptionChange(), options);
    input.addEventListener("blur", () => setTimeout(() => this.onFocusLost(), 0), options);
    view.onResetLetterStats(() => this.resetLetterStats());
    view.onModeChange((mode) => this.changeMode(mode));
    view.onLayoutChange((layout) => this.changeLayout(layout));
    view.onLevelStep((step) => this.stepLevel(step));
    view.onExcludedLettersChange((letters) => this.changeExcludedLetters(letters));
    this.showHome();
    input.focus();
  }

  /** Detaches every listener. */
  stop(): void {
    this.abort.abort();
    this.translator?.dispose();
    this.state = "home";
  }

  private onClick(event: MouseEvent): void {
    const { target } = event;
    if (target instanceof Element && target.closest(INTERACTIVE) !== null) {
      // A button clicked with the pointer (`detail` counts the clicks; 0 means the keyboard) has
      // done its job: the keyboard goes back to the input, so that Enter starts a session again.
      if (event.detail > 0 && target.closest(ENTER_ACTIVATED) !== null) {
        this.deps.view.input.focus();
      }
      return;
    }
    if (this.deps.document.getSelection()?.isCollapsed === false) {
      return;
    }
    this.deps.view.input.focus();
  }

  /** During a session, toggling the option must not leave the keyboard on the checkbox. */
  private onOptionChange(): void {
    if (this.state === "typing") {
      this.deps.view.input.focus();
    }
  }

  /** Only when the focus went nowhere: an element the user focused on purpose keeps it. */
  private onFocusLost(): void {
    const { document, view } = this.deps;
    const active = document.activeElement;
    if (!this.abort.signal.aborted && (active === null || active === document.body)) {
      view.input.focus();
    }
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (event.isComposing) {
      return;
    }
    if (event.key === "Enter" && this.state !== "typing") {
      if (event.target instanceof Element && event.target.closest(ENTER_ACTIVATED) !== null) {
        return;
      }
      event.preventDefault();
      this.begin();
    } else if (event.key === "Escape" && this.state !== "home") {
      event.preventDefault();
      this.abandon();
    }
  }

  private begin(): void {
    const { unlock, cancelSpeech, startSession, wordCount, view } = this.deps;
    unlock();
    // Whatever the previous session was still saying must not overlap the new one.
    cancelSpeech();
    view.input.focus();
    this.state = "typing";
    const learning = this.mode === "learn" ? { layout: this.layout } : undefined;
    this.show(startSession.execute({ wordCount, ...(learning !== undefined && { learning }) }));
  }

  /** No use case needed: the session is simply left alone, and replaced by the next one. */
  private abandon(): void {
    this.deps.cancelSpeech();
    this.state = "home";
    this.showHome();
    // Escape may come from a button of the screen that has just been hidden.
    this.deps.view.input.focus();
  }

  private showHome(): void {
    const { view, getLetterStats, getLearningState, getWordFocus, wordCount } = this.deps;
    const { mode, layout } = this;
    const learning = mode === "learn" ? getLearningState.execute(layout) : undefined;
    const wordFocus = mode === "dictation" ? getWordFocus?.execute() : undefined;
    view.showHome(getLetterStats.execute(), {
      mode,
      layout,
      wordCount,
      ...(learning !== undefined && { learning }),
      ...(wordFocus !== undefined && { wordFocus }),
    });
  }

  /** The mode, the layout and the level are only offered on the home screen; the focus stays where it is. */
  private canChangeLearning(): boolean {
    return !this.abort.signal.aborted && this.state === "home";
  }

  private changeMode(mode: AppMode): void {
    if (!this.canChangeLearning()) {
      return;
    }
    this.mode = mode;
    this.deps.onModeChange?.(mode);
    this.showHome();
  }

  private changeLayout(layout: LayoutId): void {
    if (!this.canChangeLearning()) {
      return;
    }
    this.layout = layout;
    this.deps.onLayoutChange?.(layout);
    this.showHome();
  }

  private stepLevel(step: LevelStep): void {
    if (!this.canChangeLearning()) {
      return;
    }
    const { getLearningState, setLearningLevel } = this.deps;
    setLearningLevel.execute(this.layout, getLearningState.execute(this.layout).level + step);
    this.showHome();
  }

  /** Like the mode: only from the home screen, a session keeps the words it was started with. */
  private changeExcludedLetters(letters: string[]): void {
    if (!this.canChangeLearning()) {
      return;
    }
    this.deps.view.setExcludedLetters(letters);
    this.deps.onExcludedLettersChange?.(letters);
  }

  private resetLetterStats(): void {
    const { confirm, resetLetterStats, view } = this.deps;
    if (this.abort.signal.aborted || !confirm(RESET_CONFIRMATION)) {
      return;
    }
    resetLetterStats.execute();
    this.showHome();
    // The button has just disappeared with the statistics.
    view.input.focus();
  }

  private onKey(key: string): void {
    if (this.state !== "typing") {
      return;
    }
    const view = this.deps.onKeystroke.execute(key);
    if (view !== undefined) {
      this.show(view);
    }
  }

  private show(view: SessionView): void {
    this.deps.view.render(view);
    if (view.finished) {
      this.state = "finished";
    }
  }
}
