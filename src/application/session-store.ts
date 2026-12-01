import type { LetterStats, PacingDecision, TypingSession } from "../domain";

export interface ActiveSession {
  readonly session: TypingSession;
  /** Pacing decision for the session's current word. */
  decision: PacingDecision;
  /** Set once, when the session finishes. */
  letterStats: FinalLetterStats | undefined;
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
