import type { LayoutId } from "../domain";
import type { ApplicationContext } from "./context";
import { loadLearningProgress } from "./learning-progress";
import { toLearningStateView, type LearningStateView } from "./learning-view";

type Context = Pick<ApplicationContext, "curricula" | "learningProgress">;

/**
 * Sets the level of a layout by hand, bounded to the levels it has. The session in progress, if
 * any, keeps its lesson. Returns the state read back from the store afterwards, so that what is
 * shown is what the next session will use.
 */
export class SetLearningLevel {
  private readonly context: Context;

  constructor(context: Context) {
    this.context = context;
  }

  execute(layout: LayoutId, level: number): LearningStateView {
    const { curricula, learningProgress } = this.context;
    const curriculum = curricula[layout];
    try {
      const bounded = curriculum.lesson(level).level;
      learningProgress.save(loadLearningProgress(this.context).withLevel(layout, bounded).toSnapshot());
    } catch {
      // A store is not supposed to throw; should one do, the state read back below tells what was kept.
    }
    return toLearningStateView(curriculum, loadLearningProgress(this.context).levelOf(layout));
  }
}
