import type { LayoutId } from "../domain";
import type { ApplicationContext } from "./context";
import { loadLearningProgress } from "./learning-progress";
import { toLearningStateView, type LearningStateView } from "./learning-view";

type Context = Pick<ApplicationContext, "curricula" | "learningProgress">;

/** The level reached on a layout and what it unlocks; level 1 when nothing usable is stored. */
export class GetLearningState {
  private readonly context: Context;

  constructor(context: Context) {
    this.context = context;
  }

  execute(layout: LayoutId): LearningStateView {
    const level = loadLearningProgress(this.context).levelOf(layout);
    return toLearningStateView(this.context.curricula[layout], level);
  }
}
