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
 * Announces the upcoming word once enough of the current word is typed, as set by the pacing
 * decision. Progress in the word is the only trigger: time passing never announces anything.
 */
export function announceUpcomingIfDue(active: ActiveSession, speech: SpeechPort): void {
  if (active.session.typedCount >= active.decision.announceAtTypedCount) {
    announceUpcoming(active, speech);
  }
}
