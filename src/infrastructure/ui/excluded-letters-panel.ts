import type { ExcludableLetter } from "../../domain";
import { element } from "./format";

const TITLE = "Lettres exclues";
const HINT = "Les mots contenant une lettre exclue ne sont plus proposés.";

function label({ letter, wordCount }: ExcludableLetter): string {
  return `${letter} — ${wordCount} mot${wordCount > 1 ? "s" : ""}`;
}

interface Toggle {
  readonly letter: string;
  readonly button: HTMLButtonElement;
  readonly mark: HTMLElement;
}

/**
 * A folded section of the home screen with one toggle button per letter that may be left out of
 * the word list. It only asks: `onChange` receives the set a click would give, and the buttons
 * show the set they are told with `setExcluded`. Everything is written with `textContent`.
 */
export class ExcludedLettersPanel {
  readonly element: HTMLDetailsElement;
  /** Called with the excluded letters a click asks for, in the order of the choices. */
  onChange: (letters: string[]) => void = () => {};
  private readonly toggles: Toggle[];
  private excluded: ReadonlySet<string> = new Set();

  constructor(choices: readonly ExcludableLetter[], excluded: readonly string[]) {
    this.element = element("details", "fold excluded-letters");
    const marker = element("span", "summary-marker", "▸");
    marker.setAttribute("aria-hidden", "true");
    const summary = element("summary", "");
    summary.append(marker, element("span", "summary-label", TITLE));
    const group = element("div", "excluded-choices");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", TITLE);
    this.toggles = choices.map((choice) => {
      const button = element("button", "excluded-letter");
      button.type = "button";
      button.setAttribute("aria-label", label(choice));
      // The excluded state does not rely on color alone: a cross, and the label struck through.
      const mark = element("span", "excluded-mark", "✕");
      mark.setAttribute("aria-hidden", "true");
      button.append(mark, element("span", "excluded-label", label(choice)));
      button.addEventListener("click", () => this.ask(choice.letter));
      return { letter: choice.letter, button, mark };
    });
    group.append(...this.toggles.map((toggle) => toggle.button));
    this.element.append(summary, element("p", "excluded-hint", HINT), group);
    this.setExcluded(excluded);
  }

  setExcluded(letters: readonly string[]): void {
    this.excluded = new Set(letters);
    for (const { letter, button, mark } of this.toggles) {
      const excluded = this.excluded.has(letter);
      button.setAttribute("aria-pressed", String(excluded));
      mark.hidden = !excluded;
    }
  }

  private ask(toggled: string): void {
    this.onChange(
      this.toggles.map(({ letter }) => letter).filter((letter) => (letter === toggled) !== this.excluded.has(letter)),
    );
  }
}
