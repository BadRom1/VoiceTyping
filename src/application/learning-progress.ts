import { LearningProgress } from "../domain";
import type { ApplicationContext } from "./context";

/**
 * The stored progress. The store is not supposed to throw, but nothing here may depend on it:
 * whatever goes wrong, every layout is simply back on its first level.
 */
export function loadLearningProgress({ learningProgress }: Pick<ApplicationContext, "learningProgress">): LearningProgress {
  try {
    return LearningProgress.fromSnapshot(learningProgress.load());
  } catch {
    return LearningProgress.empty();
  }
}
