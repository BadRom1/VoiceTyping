import { DEFAULT_WORD_COUNT, TypingSession, Word, assertValidWordCount } from "../domain";
import { announceUpcomingIfDue } from "./announce-upcoming";
import type { ApplicationContext } from "./context";
import type { ActiveSession } from "./session-store";
import { toSessionView, type SessionView } from "./session-view";

export interface StartSessionRequest {
  readonly wordCount?: number;
}

/** Starts a new session, replacing any session in progress, and speaks its first word. */
export class StartSession {
  private readonly context: ApplicationContext;

  constructor(context: ApplicationContext) {
    this.context = context;
  }

  execute({ wordCount = DEFAULT_WORD_COUNT }: StartSessionRequest = {}): SessionView {
    const { store, policy, speech, words } = this.context;
    assertValidWordCount(wordCount);
    // Everything that can fail happens before the first side effect.
    const firstWord = Word.of(words.next());
    const upcoming = wordCount > 1 ? Word.of(words.next()) : undefined;

    const session = TypingSession.start(firstWord, wordCount);
    if (upcoming !== undefined) {
      session.setUpcoming(upcoming);
    }
    const active: ActiveSession = {
      session,
      decision: policy.decide(firstWord, session.history),
      letterStats: undefined,
    };
    store.current = active;
    speech.speak(firstWord.text);
    announceUpcomingIfDue(active, speech);
    return toSessionView(active, policy);
  }
}
