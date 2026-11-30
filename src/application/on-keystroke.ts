import { Word } from "../domain";
import { announceUpcoming, announceUpcomingIfDue } from "./announce-upcoming";
import type { ApplicationContext } from "./context";
import type { ActiveSession } from "./session-store";
import { toSessionView, type SessionView } from "./session-view";

export const VALIDATE_KEY = " ";
export const BACKSPACE_KEY = "Backspace";

/**
 * Handles one key: space validates the current word, Backspace erases, anything else is typed.
 * Returns undefined when no session was ever started.
 *
 * The caller must only pass " ", "Backspace" or text that was actually entered: never key names
 * such as "Dead", "Shift" or "Enter", and a non-breaking space must be converted to " " first.
 */
export class OnKeystroke {
  private readonly context: ApplicationContext;

  constructor(context: ApplicationContext) {
    this.context = context;
  }

  execute(key: string): SessionView | undefined {
    const { store, policy, speech, clock } = this.context;
    const active = store.current;
    if (active === undefined) {
      return undefined;
    }
    const { session } = active;
    if (!session.isFinished && key !== "") {
      const now = clock.now();
      if (key === VALIDATE_KEY) {
        this.validate(active, now);
      } else if (key === BACKSPACE_KEY) {
        session.backspace();
      } else {
        session.type(key, now);
        announceUpcomingIfDue(active, speech, now);
      }
    }
    return toSessionView(active, policy);
  }

  private validate(active: ActiveSession, now: number): void {
    const { policy, speech, words } = this.context;
    const { session } = active;
    if (session.typedCount === 0) {
      return;
    }
    // Drawn before any state change, so that a failing source leaves the word unvalidated and retryable.
    const wordsLeftAfterThisOne = session.wordCount - session.completedCount - 1;
    const followingWord = wordsLeftAfterThisOne >= 2 ? Word.of(words.next()) : undefined;

    // Safety net: a word cut short may be validated before either announce trigger has fired.
    announceUpcoming(active, speech);
    session.validate(now);
    const nextWord = session.currentWord;
    if (nextWord === undefined) {
      return;
    }
    if (followingWord !== undefined) {
      session.setUpcoming(followingWord);
    }
    active.decision = policy.decide(nextWord, session.history);
    announceUpcomingIfDue(active, speech, now);
  }
}
