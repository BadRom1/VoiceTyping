import type { Lesson } from "./curriculum";
import type { LetterStats } from "./letter-stats";

/** Accuracy to reach, over the session and on each new letter, for a level to be passed. */
export const LESSON_PASS_ACCURACY = 0.9;
/** Attempts a new letter needs for its accuracy to mean something. */
export const LESSON_MIN_ATTEMPTS = 5;
/** Errors forgiven on a new letter whatever its accuracy: with few attempts, one slip would weigh too much. */
export const LESSON_TOLERATED_ERRORS = 1;

export interface BlockingLetter {
  readonly letter: string;
  /** Ratio in [0, 1]; 1 for a letter that never appeared. */
  readonly accuracy: number;
  readonly attempts: number;
  /** What it lacks: enough attempts first, then enough accuracy. */
  readonly reason: "attempts" | "accuracy";
}

export interface LessonEvaluation {
  readonly passed: boolean;
  /** Whether the accuracy of the session reached the threshold. */
  readonly accuracyReached: boolean;
  /** The new letters that keep the level from being passed, in the order of the lesson. */
  readonly blocking: BlockingLetter[];
  /**
   * Accents level only, when the new letters got fewer attempts altogether than the minimum:
   * that number of attempts.
   */
  readonly groupAttempts?: number;
}

/**
 * Tells whether a session passed its lesson. Attempts are the aligned keystrokes counted by
 * `LetterStats`.
 *
 * A level of keys is passed when the session is accurate enough and each new letter has enough
 * attempts and is accurate enough: at most the tolerated number of errors, or the accuracy to
 * reach. The accents level has too many letters for all of them to show up in one session: only
 * those that appeared are judged, with the same tolerance but without a minimum each, and the
 * group needs the minimum of attempts as a whole.
 */
export function evaluateLesson(lesson: Lesson, sessionLetterStats: LetterStats, sessionAccuracy: number): LessonEvaluation {
  const accuracyReached = sessionAccuracy >= LESSON_PASS_ACCURACY;
  const perLetterMinimum = lesson.kind === "accents" ? 1 : LESSON_MIN_ATTEMPTS;
  const blocking: BlockingLetter[] = [];
  let groupAttempts = 0;
  for (const letter of lesson.focus) {
    const { attempts = 0, errors = 0 } = sessionLetterStats.get(letter) ?? {};
    const accuracy = sessionLetterStats.accuracy(letter);
    groupAttempts += attempts;
    if (lesson.kind === "accents" && attempts === 0) {
      continue;
    }
    if (attempts < perLetterMinimum) {
      blocking.push({ letter, accuracy, attempts, reason: "attempts" });
    } else if (errors > LESSON_TOLERATED_ERRORS && accuracy < LESSON_PASS_ACCURACY) {
      blocking.push({ letter, accuracy, attempts, reason: "accuracy" });
    }
  }
  const groupTooShort = lesson.kind === "accents" && groupAttempts < LESSON_MIN_ATTEMPTS;
  return {
    passed: accuracyReached && blocking.length === 0 && !groupTooShort,
    accuracyReached,
    blocking,
    ...(groupTooShort && { groupAttempts }),
  };
}
