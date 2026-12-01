export { Word } from "./word";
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
  LETTER_STATS_VERSION,
  LetterStats,
  MAX_TIMED_GAP_MS,
  compareLetters,
  type LetterStat,
  type LetterStatsSnapshot,
} from "./letter-stats";
