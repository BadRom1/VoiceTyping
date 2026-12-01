import { LetterStats } from "../domain";
import type { ApplicationContext } from "./context";

/** Forgets the lifetime letter statistics. The session in progress, if any, is untouched. */
export class ResetLetterStats {
  private readonly context: Pick<ApplicationContext, "letterStats">;

  constructor(context: Pick<ApplicationContext, "letterStats">) {
    this.context = context;
  }

  execute(): void {
    this.context.letterStats.save(LetterStats.empty().toSnapshot());
  }
}
