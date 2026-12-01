import type { SpeechPort } from "./ports";
import type { ActiveSession } from "./session-store";

/**
 * Speaks the upcoming word unless there is none or it was already announced. A word that is not
 * dictated (a sequence of letters) is marked as announced without a sound.
 */
export function announceUpcoming({ session }: ActiveSession, speech: SpeechPort): void {
  if (session.upcoming === undefined || session.upcomingAnnounced) {
    return;
  }
  if (session.upcoming.spoken) {
    speech.speak(session.upcoming.text);
  }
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
