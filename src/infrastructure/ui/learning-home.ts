import type { LearningStateView, WordFocusView } from "../../application";
import {
  KEYBOARD_LAYOUTS,
  LAYOUT_IDS,
  LESSON_MIN_ATTEMPTS,
  LESSON_PASS_ACCURACY,
  isBaseLetter,
  type KeyboardLayout,
  type KeyboardRows,
  type LayoutId,
} from "../../domain";
import { DEFAULT_LAYOUT, DEFAULT_MODE, type AppMode } from "../config/options";
import { element, percent } from "./format";
import { levelLabel } from "./learning-messages";

/** What the home screen shows of the mode: `learning` is the state of the layout, in learning mode only. */
export interface HomeState {
  readonly mode: AppMode;
  readonly layout: LayoutId;
  readonly learning?: LearningStateView;
  /** Words of the session that Enter would start; a short one cannot pass a level. */
  readonly wordCount?: number;
  /** The letters a dictation favours; absent when the draw is not adaptive. Shown in dictation only. */
  readonly wordFocus?: WordFocusView;
}

export const DEFAULT_HOME_STATE: HomeState = { mode: DEFAULT_MODE, layout: DEFAULT_LAYOUT };

export type LevelStep = -1 | 1;

type KeyState = "new" | "unlocked" | "locked" | "none";

const MODE_CHOICES: readonly (readonly [AppMode, string])[] = [
  ["dictation", "Dictée"],
  ["learn", "Apprentissage"],
];

const ACCENTS_HINT = "Ces lettres ne sont pas sur le schéma : leur saisie dépend de la disposition.";
const LESSON_RULE =
  `Un niveau se valide sur une session : ${percent(LESSON_PASS_ACCURACY)} de précision et chaque nouvelle lettre ` +
  `tapée au moins ${LESSON_MIN_ATTEMPTS} fois (une faute tolérée).`;
const SHORT_SESSION_WARNING = "Session courte : trop peu de frappes pour valider un niveau.";
/** Below this many words, a session rarely gives each new letter its attempts. */
const SHORT_SESSION_WORDS = 15;

const ROWS: readonly (readonly [keyof KeyboardRows, string])[] = [
  ["top", "la rangée du haut"],
  ["home", "la rangée de repos"],
  ["bottom", "la rangée du bas"],
];

function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) {
    node.textContent = text;
  }
}

function plural(count: number, noun: string, adjective: string): string {
  const mark = count > 1 ? "s" : "";
  return `${count} ${noun}${mark} ${adjective}${mark}`;
}

/**
 * What the diagram adds to the text around it: how much of the keyboard is unlocked, and where
 * the new keys are.
 */
function keyboardLabel(layout: KeyboardLayout, learning: LearningStateView): string {
  const keys = ROWS.flatMap(([row]) => layout.rows[row]).filter(isBaseLetter);
  const unlocked = keys.filter((key) => learning.unlocked.includes(key)).length;
  const newKeys = ROWS.flatMap(([row, name]) => {
    const found = learning.focus.filter((letter) => layout.rows[row].includes(letter));
    return found.length === 0 ? [] : [`${found.length > 1 ? "nouvelles touches" : "nouvelle touche"} ${found.join(" et ")} sur ${name}`];
  });
  const where = newKeys.length === 0 ? "les nouvelles lettres ne sont pas sur le schéma" : newKeys.join(", ");
  return `Clavier ${layout.name} : ${plural(unlocked, "touche", "débloquée")} sur ${keys.length}, ${where}`;
}

interface RadioGroup<T extends string> {
  readonly fieldset: HTMLFieldSetElement;
  readonly radios: ReadonlyMap<T, HTMLInputElement>;
}

/** A fieldset of native radio buttons: the arrow keys and Tab work as in any form. */
function radioGroup<T extends string>(
  className: string,
  legend: string,
  name: string,
  choices: readonly (readonly [T, string])[],
  onChange: (value: T) => void,
): RadioGroup<T> {
  const fieldset = element("fieldset", `choice ${className}`);
  fieldset.append(element("legend", "choice-legend", legend));
  const radios = new Map<T, HTMLInputElement>();
  for (const [value, text] of choices) {
    const label = element("label", "choice-option");
    const radio = element("input", "");
    radio.type = "radio";
    radio.name = name;
    radio.value = value;
    radio.addEventListener("change", () => {
      if (radio.checked) {
        onChange(value);
      }
    });
    label.append(radio, element("span", "choice-text", text));
    fieldset.append(label);
    radios.set(value, radio);
  }
  return { fieldset, radios };
}

function check<T extends string>(group: RadioGroup<T>, selected: T): void {
  for (const [value, radio] of group.radios) {
    radio.checked = value === selected;
  }
}

function keyState(key: string, { unlocked, focus }: LearningStateView): KeyState {
  if (!isBaseLetter(key)) {
    return "none";
  }
  if (focus.includes(key)) {
    return "new";
  }
  return unlocked.includes(key) ? "unlocked" : "locked";
}

function letterLine(label: string, letters: readonly string[], letterClass: string): Array<Node | string> {
  return [label, ...letters.flatMap((letter, index) => [index === 0 ? "" : " ", element("span", letterClass, letter)])];
}

/**
 * The home-screen controls of the mode: the choice of mode, and in learning mode the choice of
 * layout, the level with its two step buttons, the letters and a diagram of the keyboard. It only
 * displays the state it is given and reports what the user asks for. Everything is written with
 * `textContent`.
 */
export class LearningHome {
  readonly modeChoice: HTMLFieldSetElement;
  readonly layoutChoice: HTMLFieldSetElement;
  readonly panel: HTMLElement;
  onModeChange: (mode: AppMode) => void = () => {};
  onLayoutChange: (layout: LayoutId) => void = () => {};
  onLevelStep: (step: LevelStep) => void = () => {};
  private readonly modes: RadioGroup<AppMode>;
  private readonly layouts: RadioGroup<LayoutId>;
  private readonly level: HTMLElement;
  private readonly announcement: HTMLElement;
  private readonly shortSession: HTMLElement;
  private readonly previous: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private readonly newLetters: HTMLElement;
  private readonly unlockedLetters: HTMLElement;
  private readonly accentsHint: HTMLElement;
  private readonly keyboard: HTMLElement;
  private readonly focusFallback: HTMLElement;

  /** `focusFallback` takes the focus when a step button that had it gets disabled, and no other can. */
  constructor(focusFallback: HTMLElement) {
    this.focusFallback = focusFallback;
    this.modes = radioGroup("mode-choice", "Mode", "mode", MODE_CHOICES, (mode) => this.onModeChange(mode));
    this.layouts = radioGroup(
      "layout-choice",
      "Disposition du clavier",
      "layout",
      LAYOUT_IDS.map((id) => [id, KEYBOARD_LAYOUTS[id].name] as const),
      (layout) => this.onLayoutChange(layout),
    );
    this.modeChoice = this.modes.fieldset;
    this.layoutChoice = this.layouts.fieldset;

    this.level = element("p", "level-label");
    // Read out when the level changes: the level and its new letters in one sentence, out of sight.
    this.announcement = element("p", "level-announcement visually-hidden");
    this.announcement.setAttribute("aria-live", "polite");
    this.previous = this.stepButton(-1, "Niveau précédent");
    this.next = this.stepButton(1, "Niveau suivant");
    const levelBar = element("div", "level-bar");
    levelBar.append(this.previous, this.level, this.next);

    this.newLetters = element("p", "lesson-new");
    this.unlockedLetters = element("p", "lesson-unlocked");
    this.accentsHint = element("p", "lesson-hint", ACCENTS_HINT);
    this.keyboard = element("div", "keyboard");
    this.keyboard.setAttribute("role", "img");

    this.panel = element("section", "learning-home");
    this.panel.setAttribute("aria-label", "Progression de l'apprentissage");
    this.shortSession = element("p", "lesson-short", SHORT_SESSION_WARNING);
    this.panel.append(
      levelBar,
      this.announcement,
      this.newLetters,
      this.unlockedLetters,
      this.accentsHint,
      this.keyboard,
      element("p", "lesson-rule", LESSON_RULE),
      this.shortSession,
    );
    this.update(DEFAULT_HOME_STATE);
  }

  update({ mode, layout, learning, wordCount }: HomeState): void {
    check(this.modes, mode);
    check(this.layouts, layout);
    this.layoutChoice.hidden = mode !== "learn";
    this.panel.hidden = mode !== "learn" || learning === undefined;
    if (learning === undefined) {
      return;
    }
    const keyboardLayout = KEYBOARD_LAYOUTS[learning.layout];
    setText(this.level, levelLabel(learning.level, learning.levelCount));
    // Only touched when it changes: a live region is read again each time its content is set.
    setText(
      this.announcement,
      `Niveau ${learning.level} sur ${learning.levelCount}. Nouvelles lettres : ${learning.focus.join(", ")}.`,
    );
    this.shortSession.hidden = wordCount === undefined || wordCount >= SHORT_SESSION_WORDS;
    this.setStepEnabled(learning.level > 1, learning.level < learning.levelCount);
    this.newLetters.replaceChildren(...letterLine("Nouvelles lettres : ", learning.focus, "new-letter"));
    this.unlockedLetters.replaceChildren(...letterLine("Lettres débloquées : ", learning.unlocked, "unlocked-letter"));
    this.accentsHint.hidden = learning.focus.every(isBaseLetter);
    this.renderKeyboard(keyboardLayout, learning);
  }

  private stepButton(step: LevelStep, text: string): HTMLButtonElement {
    const button = element("button", "level-step", text);
    button.type = "button";
    button.dataset.step = String(step);
    button.addEventListener("click", () => this.onLevelStep(step));
    return button;
  }

  /**
   * A disabled button that keeps the focus swallows the keyboard in some browsers: the focus moves
   * to the other step button, or to the fallback.
   */
  private setStepEnabled(previous: boolean, next: boolean): void {
    const focused = this.panel.ownerDocument.activeElement;
    this.previous.disabled = !previous;
    this.next.disabled = !next;
    const stranded = (focused === this.previous && !previous) || (focused === this.next && !next);
    if (stranded) {
      const other = focused === this.previous ? this.next : this.previous;
      (other.disabled ? this.focusFallback : other).focus();
    }
  }

  private renderKeyboard(layout: KeyboardLayout, learning: LearningStateView): void {
    const rows = ROWS.map(([name]) => {
      const keys = layout.rows[name];
      const row = element("div", "keyboard-row");
      row.append(
        ...keys.map((key) => {
          const node = element("span", "key", key);
          node.dataset.state = keyState(key, learning);
          return node;
        }),
      );
      return row;
    });
    // The diagram is one image for assistive technologies: its label says what the keys show.
    this.keyboard.setAttribute("aria-label", keyboardLabel(layout, learning));
    this.keyboard.replaceChildren(...rows);
  }
}
