// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { InputTranslator, textToKeys } from "./input-translator";

describe("textToKeys", () => {
  it("splits the text into one key per character", () => {
    expect(textToKeys("été")).toEqual(["é", "t", "é"]);
  });

  it("turns any space into the validation key", () => {
    expect(textToKeys(" ")).toEqual([" "]);
    expect(textToKeys(" ")).toEqual([" "]);
    expect(textToKeys(" ")).toEqual([" "]);
    expect(textToKeys("\t")).toEqual([" "]);
  });

  it("splits « a b » into a key, a validation and a key", () => {
    expect(textToKeys("a b")).toEqual(["a", " ", "b"]);
    expect(textToKeys("a b")).toEqual(["a", " ", "b"]);
  });

  it("composes a letter followed by a combining accent", () => {
    expect(textToKeys("ê")).toEqual(["ê"]);
  });

  it("keeps characters outside the basic plane whole", () => {
    expect(textToKeys("a😀")).toEqual(["a", "😀"]);
  });

  it("returns nothing for an empty text", () => {
    expect(textToKeys("")).toEqual([]);
  });
});

describe("InputTranslator", () => {
  let input: HTMLInputElement;
  let keys: string[];

  const typeText = (data: string | null, inputType = "insertText", isComposing = false) => {
    input.value += data ?? "";
    input.dispatchEvent(new InputEvent("input", { inputType, data, isComposing }));
  };
  const composition = (type: "compositionstart" | "compositionupdate" | "compositionend", data: string) =>
    input.dispatchEvent(new CompositionEvent(type, { data }));
  const keydown = (key: string, isComposing = false) => input.dispatchEvent(new KeyboardEvent("keydown", { key, isComposing }));
  const beforeInput = (inputType: string) => input.dispatchEvent(new InputEvent("beforeinput", { inputType }));

  beforeEach(() => {
    document.body.replaceChildren();
    input = document.createElement("input");
    document.body.append(input);
    keys = [];
    new InputTranslator(input, (key) => keys.push(key));
  });

  describe("plain typing", () => {
    it("forwards each typed character", () => {
      typeText("a");
      typeText("é");
      expect(keys).toEqual(["a", "é"]);
    });

    it("forwards a space as the validation key", () => {
      typeText(" ");
      expect(keys).toEqual([" "]);
    });

    it("forwards a non-breaking space as the validation key", () => {
      typeText(" ");
      typeText(" ");
      expect(keys).toEqual([" ", " "]);
    });

    it("splits a text entered at once", () => {
      typeText("a b");
      expect(keys).toEqual(["a", " ", "b"]);
    });

    it("empties the input after each character", () => {
      typeText("a");
      expect(input.value).toBe("");
    });

    it("never reads the key names of keydown events", () => {
      keydown("Dead");
      keydown("Shift");
      keydown("a");
      keydown("Enter");
      expect(keys).toEqual([]);
    });

    it.each(["insertFromPaste", "insertFromDrop", "insertReplacementText", "insertLineBreak"])(
      "ignores the %s input type and empties the input",
      (inputType) => {
        typeText("collé", inputType);
        expect(keys).toEqual([]);
        expect(input.value).toBe("");
      },
    );

    it("ignores an input event without data", () => {
      typeText(null);
      expect(keys).toEqual([]);
    });
  });

  describe("dead keys and composition", () => {
    it("forwards the composed text once, in the Chrome order (input before compositionend)", () => {
      keydown("Dead");
      composition("compositionstart", "");
      composition("compositionupdate", "^");
      typeText("^", "insertCompositionText", true);
      composition("compositionupdate", "ê");
      input.value = "";
      typeText("ê", "insertCompositionText", true);
      expect(keys).toEqual([]);
      composition("compositionend", "ê");
      expect(keys).toEqual(["ê"]);
      expect(input.value).toBe("");
    });

    it("forwards the composed text once, in the Firefox order (compositionend before input)", () => {
      keydown("Dead");
      composition("compositionstart", "");
      composition("compositionupdate", "¨");
      composition("compositionend", "ë");
      typeText("ë", "insertCompositionText", false);
      expect(keys).toEqual(["ë"]);
      expect(input.value).toBe("");
    });

    it("forwards a dead key resolved without composition events", () => {
      keydown("Dead");
      typeText("ô");
      expect(keys).toEqual(["ô"]);
    });

    it("does not empty the input in the middle of a composition", () => {
      composition("compositionstart", "");
      typeText("^", "insertCompositionText", true);
      expect(input.value).toBe("^");
    });

    it("ignores text inserted while a composition is in progress", () => {
      composition("compositionstart", "");
      typeText("x", "insertText", true);
      expect(keys).toEqual([]);
      composition("compositionend", "x");
      expect(keys).toEqual(["x"]);
    });

    it("splits a dead key followed by a letter it cannot combine with", () => {
      composition("compositionstart", "");
      composition("compositionend", "^p");
      expect(keys).toEqual(["^", "p"]);
    });

    it("forwards nothing for a cancelled composition", () => {
      composition("compositionstart", "");
      composition("compositionend", "");
      expect(keys).toEqual([]);
    });

    it("resumes plain typing when the focus is lost before the composition ends", () => {
      composition("compositionstart", "");
      typeText("^", "insertCompositionText", true);
      input.dispatchEvent(new FocusEvent("blur"));
      expect(input.value).toBe("");
      typeText("a");
      keydown("Backspace");
      expect(keys).toEqual(["a", "Backspace"]);
    });

    it("resumes plain typing after a composition", () => {
      composition("compositionstart", "");
      composition("compositionend", "ê");
      typeText("t");
      expect(keys).toEqual(["ê", "t"]);
    });
  });

  describe("backspace", () => {
    it("forwards deleteContentBackward as Backspace", () => {
      beforeInput("deleteContentBackward");
      expect(keys).toEqual(["Backspace"]);
    });

    it("forwards the Backspace key even when the empty input reports no deletion", () => {
      keydown("Backspace");
      expect(keys).toEqual(["Backspace"]);
    });

    it("forwards a single Backspace when the key press is followed by its deletion event", () => {
      keydown("Backspace");
      beforeInput("deleteContentBackward");
      expect(keys).toEqual(["Backspace"]);
    });

    it("forwards each repetition of a held Backspace once", () => {
      keydown("Backspace");
      beforeInput("deleteContentBackward");
      keydown("Backspace");
      beforeInput("deleteContentBackward");
      keydown("Backspace");
      expect(keys).toEqual(["Backspace", "Backspace", "Backspace"]);
    });

    it("treats Ctrl+Backspace as a plain Backspace", () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", ctrlKey: true }));
      beforeInput("deleteWordBackward");
      expect(keys).toEqual(["Backspace"]);
      keydown("Backspace");
      beforeInput("deleteContentBackward");
      expect(keys).toEqual(["Backspace", "Backspace"]);
    });

    it("leaves Backspace to the composition in progress", () => {
      composition("compositionstart", "");
      keydown("Backspace", true);
      beforeInput("deleteContentBackward");
      expect(keys).toEqual([]);
    });

    it("ignores the other deletions", () => {
      beforeInput("deleteContentForward");
      beforeInput("insertText");
      expect(keys).toEqual([]);
    });
  });

  it("stops listening once disposed", () => {
    const other: string[] = [];
    const translator = new InputTranslator(input, (key) => other.push(key));
    translator.dispose();
    typeText("a");
    keydown("Backspace");
    expect(other).toEqual([]);
  });
});
