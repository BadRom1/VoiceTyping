import { DEFAULT_WORD_COUNT, TypingSession, Word, assertValidWordCount, type LayoutId, type LessonItem } from "../domain";
import { announceUpcomingIfDue } from "./announce-upcoming";
import type { ApplicationContext } from "./context";
import { loadLearningProgress } from "./learning-progress";
import type { ActiveSession, LearningSession } from "./session-store";
import { toSessionView, type SessionView } from "./session-view";

export interface StartSessionRequest {
  readonly wordCount?: number;
  /** Makes it a learning session: the words only use the letters unlocked on this layout. */
  readonly learning?: { readonly layout: LayoutId };
}

function toWord({ text, spoken }: LessonItem): Word {
  return Word.of(text, { spoken });
}

/**
 * Starts a new session, replacing any session in progress, and speaks its first word. A learning
 * session practises the lesson of the level reached on its layout, for its whole length.
 */
export class StartSession {
  private readonly context: ApplicationContext;

  constructor(context: ApplicationContext) {
    this.context = context;
  }

  execute({ wordCount = DEFAULT_WORD_COUNT, learning: request }: StartSessionRequest = {}): SessionView {
    const { store, policy, speech, words, lessonWords } = this.context;
    assertValidWordCount(wordCount);
    const learning = request === undefined ? undefined : this.learningSession(request.layout);
    const lesson = learning?.lesson;
    const drawWord = lesson === undefined ? () => Word.of(words.next()) : () => toWord(lessonWords.next(lesson));
    // Everything that can fail happens before the first side effect.
    const firstWord = drawWord();
    const upcoming = wordCount > 1 ? drawWord() : undefined;

    const session = TypingSession.start(firstWord, wordCount);
    if (upcoming !== undefined) {
      session.setUpcoming(upcoming);
    }
    const active: ActiveSession = {
      session,
      decision: policy.decide(firstWord, session.history),
      letterStats: undefined,
      drawWord,
      learning,
    };
    store.current = active;
    if (firstWord.spoken) {
      speech.speak(firstWord.text);
    }
    announceUpcomingIfDue(active, speech);
    return toSessionView(active, policy);
  }

  private learningSession(layout: LayoutId): LearningSession {
    const { curricula } = this.context;
    const level = loadLearningProgress(this.context).levelOf(layout);
    return { layout, lesson: curricula[layout].lesson(level), outcome: undefined };
  }
}
