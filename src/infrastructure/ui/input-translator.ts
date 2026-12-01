import { BACKSPACE_KEY, VALIDATE_KEY } from "../../application";

/**
 * Splits entered text into the keys the application understands: one key per character, any kind
 * of space (including the non-breaking ones a French layout produces) becoming the validation key.
 */
export function textToKeys(text: string): string[] {
  return Array.from(text.normalize("NFC"), (char) => (/\s/u.test(char) ? VALIDATE_KEY : char));
}

/**
 * Translates the events of a text input into keys. Text comes from the `input` and composition
 * events rather than from `keydown`, so that dead keys (^ ¨ on an AZERTY layout) and input methods
 * yield the character actually entered.
 *
 * Browsers disagree on the order of the last `input` and `compositionend` events: composed text is
 * therefore only read from `compositionend`, and plain text only from `insertText` inputs.
 */
export class InputTranslator {
  private readonly input: HTMLInputElement;
  private readonly onKey: (key: string) => void;
  private readonly abort = new AbortController();
  private composing = false;
  /** True when the Backspace being pressed was already forwarded from its keydown event. */
  private backspaceForwarded = false;

  constructor(input: HTMLInputElement, onKey: (key: string) => void) {
    this.input = input;
    this.onKey = onKey;
    const options = { signal: this.abort.signal };
    input.addEventListener("compositionstart", () => this.onCompositionStart(), options);
    input.addEventListener("compositionend", (event) => this.onCompositionEnd(event), options);
    input.addEventListener("input", (event) => this.onInput(event as InputEvent), options);
    input.addEventListener("beforeinput", (event) => this.onBeforeInput(event), options);
    input.addEventListener("keydown", (event) => this.onKeyDown(event), options);
    // A composition whose end event got lost with the focus must not freeze the typing.
    input.addEventListener("blur", () => this.onBlur(), options);
  }

  dispose(): void {
    this.abort.abort();
  }

  private onCompositionStart(): void {
    this.composing = true;
  }

  private onBlur(): void {
    this.composing = false;
    this.input.value = "";
  }

  private onCompositionEnd(event: CompositionEvent): void {
    this.composing = false;
    this.input.value = "";
    this.forward(event.data ?? "");
  }

  private onInput(event: InputEvent): void {
    if (this.composing || event.isComposing) {
      return;
    }
    this.input.value = "";
    if (event.inputType === "insertText") {
      this.forward(event.data ?? "");
    }
  }

  private onBeforeInput(event: InputEvent): void {
    if (event.inputType !== "deleteContentBackward" || this.composing || event.isComposing) {
      return;
    }
    if (this.backspaceForwarded) {
      this.backspaceForwarded = false;
      return;
    }
    this.onKey(BACKSPACE_KEY);
  }

  /**
   * The input is always empty, and not every browser reports a deletion on an empty input:
   * Backspace is the one key also read from keydown. It is not text, so no layout issue arises.
   */
  private onKeyDown(event: KeyboardEvent): void {
    this.backspaceForwarded = false;
    if (event.key === BACKSPACE_KEY && !this.composing && !event.isComposing) {
      this.backspaceForwarded = true;
      this.onKey(BACKSPACE_KEY);
    }
  }

  private forward(text: string): void {
    textToKeys(text).forEach((key) => this.onKey(key));
  }
}
