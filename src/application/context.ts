import type { Curriculum, LayoutId, PacingPolicy } from "../domain";
import type {
  ClockPort,
  LearningProgressPort,
  LessonWordSourcePort,
  LetterStatsStorePort,
  SpeechPort,
  WordSourcePort,
} from "./ports";
import type { SessionStore } from "./session-store";

/** Dependencies shared by every use case. */
export interface ApplicationContext {
  readonly store: SessionStore;
  readonly policy: PacingPolicy;
  readonly speech: SpeechPort;
  readonly clock: ClockPort;
  readonly words: WordSourcePort;
  readonly letterStats: LetterStatsStorePort;
  /** Words of the learning sessions. */
  readonly lessonWords: LessonWordSourcePort;
  readonly learningProgress: LearningProgressPort;
  /** The progression of each layout. */
  readonly curricula: Readonly<Record<LayoutId, Curriculum>>;
  /** The letters of the dictation word list: the only ones whose words can be favoured. */
  readonly wordAlphabet: readonly string[];
}
