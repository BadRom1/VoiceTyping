import type { PacingPolicy } from "../domain";
import type { ClockPort, LetterStatsStorePort, SpeechPort, WordSourcePort } from "./ports";
import type { SessionStore } from "./session-store";

/** Dependencies shared by every use case. */
export interface ApplicationContext {
  readonly store: SessionStore;
  readonly policy: PacingPolicy;
  readonly speech: SpeechPort;
  readonly clock: ClockPort;
  readonly words: WordSourcePort;
  readonly letterStats: LetterStatsStorePort;
}
