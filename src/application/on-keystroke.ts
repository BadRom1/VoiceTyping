import { LetterStats, evaluateLesson } from "../domain";
import { announceUpcoming, announceUpcomingIfDue } from "./announce-upcoming";
import type { ApplicationContext } from "./context";
import { loadLearningProgress } from "./learning-progress";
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
        session.backspace(now);
      } else {
        session.type(key, now);
        announceUpcomingIfDue(active, speech);
      }
    }
    return toSessionView(active, policy);
  }

  private validate(active: ActiveSession, now: number): void {
    const { policy, speech } = this.context;
    const { session } = active;
    if (session.typedCount === 0) {
      return;
    }
    // Drawn before any state change, so that a failing source leaves the word unvalidated and retryable.
    const wordsLeftAfterThisOne = session.wordCount - session.completedCount - 1;
    const followingWord = wordsLeftAfterThisOne >= 2 ? active.drawWord() : undefined;

    // Safety net: a word cut short may be validated before its announce threshold is reached.
    announceUpcoming(active, speech);
    session.validate(now);
    const nextWord = session.currentWord;
    if (nextWord === undefined) {
      this.recordLetterStats(active);
      this.recordLearning(active);
      return;
    }
    if (followingWord !== undefined) {
      session.setUpcoming(followingWord);
    }
    active.decision = policy.decide(nextWord, session.history);
    announceUpcomingIfDue(active, speech);
  }

  /**
   * Runs once per session, when its last word is validated: an abandoned session leaves no trace.
   * The store is not supposed to throw, but the end of the session must be shown even if it does:
   * the lifetime stats are then, at worst, those of this session alone, and are not kept.
   */
  private recordLetterStats(active: ActiveSession): void {
    const { letterStats } = this.context;
    const session = LetterStats.fromKeystrokes(active.session.keystrokes);
    active.letterStats = { session, lifetime: session };
    try {
      const lifetime = LetterStats.fromSnapshot(letterStats.load()).merge(session);
      active.letterStats = { session, lifetime };
      letterStats.save(lifetime.toSnapshot());
    } catch {
      // See above.
    }
  }

  /**
   * Runs once per learning session, after its letter statistics are known: a passed lesson
   * unlocks the next level, unless it was the last one. The stored level is read again at that
   * moment and never lowered: another tab may have raised it since the session started. Like the
   * letter statistics, a store that throws must not hide the end of the session: the level then
   * simply stays where it was.
   */
  private recordLearning(active: ActiveSession): void {
    const { learning, letterStats, session } = active;
    if (learning === undefined || letterStats === undefined) {
      return;
    }
    const { curricula, learningProgress } = this.context;
    const { layout, lesson } = learning;
    const evaluation = evaluateLesson(lesson, letterStats.session, session.accuracy);
    learning.outcome = { evaluation, level: lesson.level, leveledUp: false, newLetters: [] };
    if (!evaluation.passed || lesson.level >= lesson.levelCount) {
      return;
    }
    try {
      const curriculum = curricula[layout];
      const next = curriculum.lesson(lesson.level + 1);
      const progress = loadLearningProgress(this.context);
      const level = Math.max(curriculum.lesson(progress.levelOf(layout)).level, next.level);
      learningProgress.save(progress.withLevel(layout, level).toSnapshot());
      const leveledUp = level === next.level;
      learning.outcome = { evaluation, level, leveledUp, newLetters: leveledUp ? next.focus : [] };
    } catch {
      // See above.
    }
  }
}
