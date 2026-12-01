export { Word, type WordOptions } from "./word";
export {
  CHARS_PER_STANDARD_WORD,
  MS_PER_MINUTE,
  durationMs,
  netChars,
  netWpm,
  rawChars,
  rawWpm,
  wpm,
  type WordResult,
} from "./word-result";
export { DEFAULT_PACING_CONFIG, PacingPolicy, type PacingConfig, type PacingDecision } from "./pacing-policy";
export { DEFAULT_WORD_COUNT, TypingSession, assertValidWordCount } from "./typing-session";
export type { Keystroke } from "./keystroke";
export {
  GOOD_LETTER_ACCURACY,
  LETTER_STATS_VERSION,
  LetterStats,
  MAX_TIMED_GAP_MS,
  WEAK_LETTER_MIN_ATTEMPTS,
  compareLetters,
  isWeakLetter,
  type LetterStat,
  type LetterStatsSnapshot,
} from "./letter-stats";
export {
  KEYBOARD_LAYOUTS,
  LAYOUT_IDS,
  isBaseLetter,
  isLayoutId,
  type KeyboardLayout,
  type KeyboardRows,
  type LayoutId,
} from "./keyboard-layout";
export { Curriculum, Lesson, accentedLettersOf, buildCurricula, type LessonKind } from "./curriculum";
export { LessonWordPicker, type LessonItem } from "./lesson-word-picker";
export {
  AdaptiveWordPicker,
  COVERAGE_TARGET,
  FOCUS_SHARE,
  letterTargets,
  type LetterTarget,
  type TargetReason,
} from "./adaptive-word-picker";
export { alphabetOf, excludableLetters, withoutLetters, type ExcludableLetter } from "./word-list";
export {
  LESSON_MIN_ATTEMPTS,
  LESSON_PASS_ACCURACY,
  evaluateLesson,
  type BlockingLetter,
  type LessonEvaluation,
} from "./lesson-evaluation";
export { LearningProgress, type LearningProgressSnapshot } from "./learning-progress";
