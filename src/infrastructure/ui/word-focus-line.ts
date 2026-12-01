import type { WordFocusView } from "../../application";

/** Letters named for each kind; the others are summed up by an ellipsis. */
const MAX_LETTERS = 5;

function list(letters: readonly string[]): string {
  const shown = letters.slice(0, MAX_LETTERS);
  return (letters.length > MAX_LETTERS ? [...shown, "…"] : shown).join(", ");
}

/** The line of the home screen naming the letters a dictation aims at; undefined when there is none. */
export function wordFocusLine({ unseen, weak }: WordFocusView): string | undefined {
  const parts: string[] = [];
  if (unseen.length > 0) {
    parts.push(`pas encore tapées : ${list(unseen)}`);
  }
  if (weak.length > 0) {
    parts.push(`plus de fautes : ${list(weak)}`);
  }
  return parts.length === 0 ? undefined : `Mots favorisés — ${parts.join(" · ")}`;
}
