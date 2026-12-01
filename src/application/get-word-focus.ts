import { LetterStats, letterTargets, type TargetReason } from "../domain";
import type { ApplicationContext } from "./context";

/** The letters a dictation aims at, for the UI: the heaviest first in each list. */
export interface WordFocusView {
  /** Letters not typed enough yet. */
  readonly unseen: string[];
  /** Letters with more faults than the others. */
  readonly weak: string[];
}

/**
 * Which letters of the word list the lifetime statistics make a dictation aim at: the very targets
 * of the draw, as the domain names them. Both lists are empty when there is none.
 */
export class GetWordFocus {
  private readonly context: Pick<ApplicationContext, "letterStats" | "wordAlphabet">;

  constructor(context: Pick<ApplicationContext, "letterStats" | "wordAlphabet">) {
    this.context = context;
  }

  execute(): WordFocusView {
    const { letterStats, wordAlphabet } = this.context;
    const targets = letterTargets(LetterStats.fromSnapshot(letterStats.load()), [], wordAlphabet);
    const lettersFor = (reason: TargetReason) => targets.filter((target) => target.reason === reason).map((target) => target.letter);
    return { unseen: lettersFor("unseen"), weak: lettersFor("weak") };
  }
}
