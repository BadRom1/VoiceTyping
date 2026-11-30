import type { PacingDecision, TypingSession } from "../domain";

export interface ActiveSession {
  readonly session: TypingSession;
  /** Pacing decision for the session's current word. */
  decision: PacingDecision;
}

/** In-memory holder of the session in progress, shared by the use cases. */
export class SessionStore {
  current: ActiveSession | undefined = undefined;
}
