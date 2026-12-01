import type { SessionView, StartSessionRequest } from "../../application";
import type { AppView } from "./app-view";
import { InputTranslator } from "./input-translator";

/** `requestAnimationFrame`-like scheduler, injectable for the tests. */
export interface FrameScheduler {
  request(callback: () => void): number;
  cancel(handle: number): void;
}

export interface TypingAppDeps {
  readonly view: AppView;
  readonly startSession: { execute(request?: StartSessionRequest): SessionView };
  readonly onKeystroke: { execute(key: string): SessionView | undefined };
  readonly tick: { execute(): SessionView | undefined };
  readonly wordCount: number;
  /** Called from the Enter key press, a user gesture that lets the browser play audio. */
  readonly unlock: () => void;
  /** Silences the word being spoken and the ones waiting. */
  readonly cancelSpeech: () => void;
  readonly frames: FrameScheduler;
  /** Where Enter, Escape, clicks and focus are watched. */
  readonly document: Document;
}

/** Clicking these keeps the focus where the browser puts it. */
const INTERACTIVE = "a, button, input, select, textarea, label, .debug";

type State = "home" | "typing" | "finished";

/** Drives the page: Enter starts a session, typed keys go to the use cases, Escape abandons. */
export class TypingApp {
  private readonly deps: TypingAppDeps;
  private state: State = "home";
  private frame: number | undefined = undefined;
  private readonly abort = new AbortController();
  private translator: InputTranslator | undefined = undefined;

  constructor(deps: TypingAppDeps) {
    this.deps = deps;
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
    view.showHome();
    input.focus();
  }

  /** Detaches every listener and stops ticking. */
  stop(): void {
    this.abort.abort();
    this.translator?.dispose();
    this.stopFrames();
    this.state = "home";
  }

  private onClick(event: MouseEvent): void {
    const { target } = event;
    if (target instanceof Element && target.closest(INTERACTIVE) !== null) {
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
    this.show(startSession.execute({ wordCount }));
    this.scheduleFrame();
  }

  /** No use case needed: the session is simply left alone, and replaced by the next one. */
  private abandon(): void {
    this.stopFrames();
    this.deps.cancelSpeech();
    this.state = "home";
    this.deps.view.showHome();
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

  private scheduleFrame(): void {
    this.stopFrames();
    if (this.state !== "typing") {
      return;
    }
    this.frame = this.deps.frames.request(() => {
      this.frame = undefined;
      if (this.state !== "typing") {
        return;
      }
      const view = this.deps.tick.execute();
      if (view !== undefined) {
        this.show(view);
      }
      this.scheduleFrame();
    });
  }

  private stopFrames(): void {
    if (this.frame !== undefined) {
      this.deps.frames.cancel(this.frame);
      this.frame = undefined;
    }
  }

  private show(view: SessionView): void {
    this.deps.view.render(view);
    if (view.finished) {
      this.state = "finished";
      this.stopFrames();
    }
  }
}
