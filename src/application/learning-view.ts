import {
  LESSON_MIN_ATTEMPTS,
  LESSON_PASS_ACCURACY,
  type Curriculum,
  type LayoutId,
  type Lesson,
} from "../domain";
import type { LearningOutcome, LearningSession } from "./session-store";

/** Where a layout stands, for the home screen. */
export interface LearningStateView {
  readonly layout: LayoutId;
  /** From 1 to `levelCount`. */
  readonly level: number;
  readonly levelCount: number;
  /** Every letter available at this level, in the order they were introduced. */
  readonly unlocked: string[];
  /** The letters this level introduces. */
  readonly focus: string[];
}

/** The lesson of the session in progress. */
export interface SessionLearningView {
  readonly layout: LayoutId;
  readonly level: number;
  readonly levelCount: number;
  readonly unlocked: string[];
  readonly focus: string[];
}

export interface BlockingLetterView {
  readonly letter: string;
  /** Ratio in [0, 1]. */
  readonly accuracy: number;
  readonly attempts: number;
  /** What the letter lacks: `attempts` below `minAttempts`, or `accuracy` below `targetAccuracy`. */
  readonly reason: "attempts" | "accuracy";
}

/** How the lesson of a finished session went. */
export interface LearningSummaryView {
  readonly passed: boolean;
  /** Whether the session unlocked a new level. */
  readonly leveledUp: boolean;
  /** Level of the lesson the session practised. */
  readonly playedLevel: number;
  /**
   * Level of the layout after the session: the next one when `leveledUp`. It can be further when
   * the level was raised elsewhere meanwhile; it is then left as it is.
   */
  readonly level: number;
  readonly levelCount: number;
  /** False when the accuracy of the session is what kept the lesson from being passed. */
  readonly accuracyReached: boolean;
  /** The new letters that kept the lesson from being passed. */
  readonly blocking: BlockingLetterView[];
  /** The letters unlocked by the new level; present only when `leveledUp`. */
  readonly newLetters?: string[];
  /** Accents level only: attempts on the accented letters altogether, when below `minAttempts`. */
  readonly groupAttempts?: number;
  /** The accuracy to reach, as a ratio. */
  readonly targetAccuracy: number;
  /** The attempts a new letter needs. */
  readonly minAttempts: number;
}

export function toLearningStateView(curriculum: Curriculum, level: number): LearningStateView {
  const lesson = curriculum.lesson(level);
  return {
    layout: curriculum.layout.id,
    level: lesson.level,
    levelCount: lesson.levelCount,
    unlocked: [...lesson.unlocked],
    focus: [...lesson.focus],
  };
}

export function toSessionLearningView({ layout, lesson }: LearningSession): SessionLearningView {
  return {
    layout,
    level: lesson.level,
    levelCount: lesson.levelCount,
    unlocked: [...lesson.unlocked],
    focus: [...lesson.focus],
  };
}

export function toLearningSummaryView(lesson: Lesson, outcome: LearningOutcome): LearningSummaryView {
  const { evaluation, level, leveledUp, newLetters } = outcome;
  return {
    passed: evaluation.passed,
    leveledUp,
    playedLevel: lesson.level,
    level,
    levelCount: lesson.levelCount,
    accuracyReached: evaluation.accuracyReached,
    blocking: evaluation.blocking.map((letter) => ({ ...letter })),
    ...(leveledUp && { newLetters: [...newLetters] }),
    ...(evaluation.groupAttempts !== undefined && { groupAttempts: evaluation.groupAttempts }),
    targetAccuracy: LESSON_PASS_ACCURACY,
    minAttempts: LESSON_MIN_ATTEMPTS,
  };
}
