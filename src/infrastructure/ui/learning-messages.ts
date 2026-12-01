import type { BlockingLetterView, LearningSummaryView, SessionLearningView, SessionSummary } from "../../application";
import { percent } from "./format";

export const DRILL_NOTE = "suite de lettres (non dictée)";

function attempts(count: number): string {
  return `${count} essai${count > 1 ? "s" : ""}`;
}

export function levelLabel(level: number, levelCount: number): string {
  return `Niveau ${level} / ${levelCount}`;
}

/** The discreet line of the typing screen. */
export function lessonReminder({ level, levelCount, focus }: SessionLearningView): string {
  return `${levelLabel(level, levelCount)} · nouvelles lettres : ${focus.join(" ")}`;
}

function blockingText(letter: BlockingLetterView, { targetAccuracy, minAttempts }: LearningSummaryView): string {
  return letter.reason === "attempts"
    ? `${letter.letter} ${attempts(letter.attempts)} (minimum ${minAttempts})`
    : `${letter.letter} ${percent(letter.accuracy)} (objectif ${percent(targetAccuracy)})`;
}

function passedText({ playedLevel, level, levelCount, leveledUp, newLetters = [] }: LearningSummaryView): string {
  const passed = `Niveau ${playedLevel} réussi — `;
  if (leveledUp) {
    return `${passed}nouvelles lettres : ${newLetters.join(" ")}`;
  }
  if (playedLevel >= levelCount) {
    return `${passed}c'était le dernier : toutes les lettres sont débloquées`;
  }
  // Raised meanwhile from another tab, or not saved at all.
  return level > playedLevel ? `${passed}tu es déjà au niveau ${level}` : `${passed}le niveau suivant n'a pas pu être enregistré`;
}

/**
 * What the summary screen says of the lesson; undefined for a session that was not a learning one.
 * Percentages are written by `percent`, like everywhere else: rounded down, so that an accuracy
 * below the target never reads as the target.
 */
export function lessonResult(summary: SessionSummary): string | undefined {
  const { learning } = summary;
  if (learning === undefined) {
    return undefined;
  }
  if (learning.passed) {
    return passedText(learning);
  }
  const reasons = [
    ...(learning.accuracyReached ? [] : [`précision ${percent(summary.accuracy)} (objectif ${percent(learning.targetAccuracy)})`]),
    ...learning.blocking.map((letter) => blockingText(letter, learning)),
    ...(learning.groupAttempts === undefined
      ? []
      : [`lettres accentuées ${attempts(learning.groupAttempts)} (minimum ${learning.minAttempts})`]),
  ];
  return `Encore un effort : ${reasons.join(", ")}`;
}
