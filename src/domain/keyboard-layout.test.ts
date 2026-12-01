import { describe, expect, it } from "vitest";
import { KEYBOARD_LAYOUTS, LAYOUT_IDS, isBaseLetter, isLayoutId } from "./keyboard-layout";

describe("keyboard layouts", () => {
  it("registers QWERTY, AZERTY and Ergo-L under their ids", () => {
    expect(LAYOUT_IDS).toEqual(["qwerty", "azerty", "ergol"]);
    expect(LAYOUT_IDS.map((id) => KEYBOARD_LAYOUTS[id].id)).toEqual(["qwerty", "azerty", "ergol"]);
    expect(LAYOUT_IDS.map((id) => KEYBOARD_LAYOUTS[id].name)).toEqual(["QWERTY", "AZERTY", "Ergo-L"]);
  });

  it.each(LAYOUT_IDS)("gives %s three rows of ten keys holding the 26 letters once each", (id) => {
    const { rows } = KEYBOARD_LAYOUTS[id];
    for (const row of [rows.top, rows.home, rows.bottom]) {
      expect(row).toHaveLength(10);
    }
    const letters = [...rows.top, ...rows.home, ...rows.bottom].filter(isBaseLetter).sort();
    expect(letters.join("")).toBe("abcdefghijklmnopqrstuvwxyz");
  });

  it("puts the index fingers of each layout on its home keys", () => {
    const indexKeys = (id: (typeof LAYOUT_IDS)[number]) => [KEYBOARD_LAYOUTS[id].rows.home[3], KEYBOARD_LAYOUTS[id].rows.home[6]];
    expect(indexKeys("qwerty")).toEqual(["f", "j"]);
    expect(indexKeys("azerty")).toEqual(["f", "j"]);
    expect(indexKeys("ergol")).toEqual(["n", "r"]);
  });

  it("describes the base layer of Ergo-L, not its shifted punctuation", () => {
    const { rows } = KEYBOARD_LAYOUTS.ergol;
    expect(rows.top.join(" ")).toBe("q c o p w j m d ★ y");
    expect(rows.home.join(" ")).toBe("a s e n f l r t i u");
    expect(rows.bottom.join(" ")).toBe("z x - v b . h g , k");
  });

  it("is immutable", () => {
    expect(Object.isFrozen(KEYBOARD_LAYOUTS)).toBe(true);
    expect(Object.isFrozen(KEYBOARD_LAYOUTS.azerty)).toBe(true);
    expect(Object.isFrozen(KEYBOARD_LAYOUTS.azerty.rows)).toBe(true);
    expect(Object.isFrozen(KEYBOARD_LAYOUTS.azerty.rows.home)).toBe(true);
  });

  it.each([
    ["a", true],
    ["z", true],
    ["A", false],
    ["é", false],
    [";", false],
    ["★", false],
    ["ab", false],
    ["", false],
  ])("tells whether %j is a base letter", (key, expected) => {
    expect(isBaseLetter(key)).toBe(expected);
  });

  it.each([
    ["azerty", true],
    ["qwerty", true],
    ["ergol", true],
    ["AZERTY", false],
    ["bepo", false],
    ["toString", false],
    [undefined, false],
    [3, false],
  ])("tells whether %j is a layout id", (value, expected) => {
    expect(isLayoutId(value)).toBe(expected);
  });
});
