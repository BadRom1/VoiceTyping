import { LetterStats } from "../domain";
import type { ApplicationContext } from "./context";
import { toLetterStatsView, type LetterStatsView } from "./letter-stat-view";

/** Lifetime letter statistics; without any letter when nothing was recorded yet. */
export class GetLetterStats {
  private readonly context: Pick<ApplicationContext, "letterStats">;

  constructor(context: Pick<ApplicationContext, "letterStats">) {
    this.context = context;
  }

  execute(): LetterStatsView {
    return toLetterStatsView(LetterStats.fromSnapshot(this.context.letterStats.load()));
  }
}
