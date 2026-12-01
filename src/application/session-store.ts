import type { LayoutId, Lesson, LessonEvaluation, LetterStats, PacingDecision, TypingSession, Word } from "../domain";

export interface ActiveSession {
  readonly session: TypingSession;
  /** Pacing decision for the session's current word. */
  decision: PacingDecision;
  /** Set once, when the session finishes. */
  letterStats: FinalLetterStats | undefined;
  /** Draws the next word of this session, from the source the session was started with. */
  readonly drawWord: () => Word;
  /** Present for a learning session only. */
  readonly learning: LearningSession | undefined;
}

export interface LearningSession {
  readonly layout: LayoutId;
  /** The lesson being practised, fixed for the whole session. */
  readonly lesson: Lesson;
  /** Set once, when the session finishes. */
  outcome: LearningOutcome | undefined;
}

export interface LearningOutcome {
  readonly evaluation: LessonEvaluation;
  /** Level of the layout once the session is evaluated. */
  readonly level: number;
  /** Whether this session moved the layout to the level after its lesson. */
  readonly leveledUp: boolean;
  /** The letters the new level introduces; empty without a new level. */
  readonly newLetters: readonly string[];
}

export interface FinalLetterStats {
  /** Of the session alone. */
  readonly session: LetterStats;
  /** Of every finished session, this one included. */
  readonly lifetime: LetterStats;
}

/** In-memory holder of the session in progress, shared by the use cases. */
export class SessionStore {
  current: ActiveSession | undefined = undefined;
}
