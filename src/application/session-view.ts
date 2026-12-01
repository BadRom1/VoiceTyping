import type { PacingPolicy, TypingSession } from "../domain";
import { toLetterStatsView, type LetterStatsView } from "./letter-stat-view";
import type { ActiveSession, FinalLetterStats } from "./session-store";

export interface CharState {
  readonly char: string;
  readonly correct: boolean;
}

export interface SessionSummary {
  /** Net WPM over the whole session. */
  readonly averageWpm: number;
  /** Ratio in [0, 1]. */
  readonly accuracy: number;
  /** Net WPM of each word, in order. */
  readonly wpmSeries: number[];
  /** Letters typed during the session. */
  readonly letterStats: LetterStatsView;
  /** Letters of every finished session, this one included. */
  readonly lifetimeLetterStats: LetterStatsView;
}

/** Plain, serializable snapshot of the session for the UI. */
export interface SessionView {
  /** Absent once the session is finished. */
  readonly currentWord?: string;
  readonly typed: string;
  /** One entry per typed character of the current word. */
  readonly charStates: CharState[];
  /** Absent on the last word. */
  readonly upcomingWord?: string;
  readonly upcomingAnnounced: boolean;
  readonly completedCount: number;
  readonly wordCount: number;
  /** Raw WPM actually typed over the recent words (unclamped); 0 while no validated word is usable. */
  readonly liveWpm: number;
  /** Ratio in [0, 1]. */
  readonly accuracy: number;
  readonly finished: boolean;
  /** Present only once the session is finished. */
  readonly summary?: SessionSummary;
}

export function toSessionView(active: ActiveSession, policy: PacingPolicy): SessionView {
  const { session } = active;
  const word = session.currentWord;
  return {
    ...(word !== undefined && { currentWord: word.text }),
    typed: session.buffer,
    charStates: Array.from(session.buffer, (char, index) => ({ char, correct: char === word?.charAt(index) })),
    ...(session.upcoming !== undefined && { upcomingWord: session.upcoming.text }),
    upcomingAnnounced: session.upcomingAnnounced,
    completedCount: session.completedCount,
    wordCount: session.wordCount,
    liveWpm: policy.measuredWpm(session.history),
    accuracy: session.accuracy,
    finished: session.isFinished,
    // Both are set by the validation that finishes the session.
    ...(session.isFinished && active.letterStats !== undefined && { summary: toSummary(session, active.letterStats) }),
  };
}

function toSummary(session: TypingSession, letterStats: FinalLetterStats): SessionSummary {
  return {
    averageWpm: session.netWpm,
    accuracy: session.accuracy,
    wpmSeries: session.netWpmSeries,
    letterStats: toLetterStatsView(letterStats.session),
    lifetimeLetterStats: toLetterStatsView(letterStats.lifetime),
  };
}
