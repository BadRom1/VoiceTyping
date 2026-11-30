import type { SpeechPort } from "./ports";
import type { ActiveSession } from "./session-store";

/** Speaks the upcoming word unless there is none or it was already announced. */
export function announceUpcoming({ session }: ActiveSession, speech: SpeechPort): void {
  if (session.upcoming === undefined || session.upcomingAnnounced) {
    return;
  }
  speech.speak(session.upcoming.text);
  session.markUpcomingAnnounced();
}

/**
 * Announces the upcoming word when either trigger of the pacing decision has fired: enough of the
 * current word is typed (always the case for a one-letter word), or its announce delay has elapsed.
 * The delay only runs once the current word has started, i.e. not before the very first keystroke
 * of the session.
 */
export function announceUpcomingIfDue(active: ActiveSession, speech: SpeechPort, now: number): void {
  const { session, decision } = active;
  const startedAt = session.currentWordStartedAt;
  const typedEnough = session.typedCount >= decision.announceAtTypedCount;
  const delayElapsed = startedAt !== undefined && now - startedAt >= decision.announceAfterMs;
  if (typedEnough || delayElapsed) {
    announceUpcoming(active, speech);
  }
}
