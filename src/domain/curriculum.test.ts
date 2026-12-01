import { describe, expect, it } from "vitest";
import { Curriculum, accentedLettersOf, buildCurricula, introductionGroups } from "./curriculum";
import { KEYBOARD_LAYOUTS, type KeyboardLayout } from "./keyboard-layout";

const ACCENTS = ["à", "ç", "é", "è"];
const joined = (groups: readonly (readonly string[])[]) => groups.map((group) => group.join("")).join(", ");

describe("introductionGroups", () => {
  it("orders AZERTY from the index fingers outwards, home row first", () => {
    expect(joined(introductionGroups(KEYBOARD_LAYOUTS.azerty))).toBe("fj, dk, sl, qm, gh, ru, ei, zo, ap, ty, v, c, x, w, bn");
  });

  it("orders QWERTY the same way, skipping its punctuation keys", () => {
    expect(joined(introductionGroups(KEYBOARD_LAYOUTS.qwerty))).toBe("fj, dk, sl, a, gh, ru, ei, wo, qp, ty, vm, c, x, z, bn");
  });

  it("orders Ergo-L from n and r, skipping the dead key", () => {
    expect(joined(introductionGroups(KEYBOARD_LAYOUTS.ergol))).toBe("nr, et, si, au, fl, pm, od, c, qy, wj, vh, g, x, zk, b");
  });

  it("skips a pair of columns without any letter", () => {
    const layout: KeyboardLayout = {
      id: "qwerty",
      name: "Test",
      rows: {
        top: ". . . . . . . . . .".split(" "),
        home: "a . . f . . j . . ;".split(" "),
        bottom: ". . . . . . . . . .".split(" "),
      },
    };
    expect(introductionGroups(layout)).toEqual([["f", "j"], ["a"]]);
  });
});

describe("accentedLettersOf", () => {
  it("lists once each character outside a–z, in French alphabetical order", () => {
    expect(accentedLettersOf(["été", "cœur", "le", "déjà", "garçon", "noël"])).toEqual(["à", "ç", "é", "ë", "œ"]);
  });

  it("works on NFC code points", () => {
    expect(accentedLettersOf(["été"])).toEqual(["é"]);
  });

  it("keeps every other character too, so that the last level allows every word", () => {
    expect(accentedLettersOf(["peut-être", "eau"])).toEqual(["-", "ê"]);
  });

  it("finds nothing in plain words", () => {
    expect(accentedLettersOf(["le", "chat"])).toEqual([]);
  });
});

describe("Curriculum", () => {
  const azerty = Curriculum.of(KEYBOARD_LAYOUTS.azerty, ACCENTS);

  it("ends with the group of accented letters", () => {
    expect(azerty.layout).toBe(KEYBOARD_LAYOUTS.azerty);
    expect(azerty.levelCount).toBe(16);
    expect(azerty.groups).toHaveLength(16);
    expect(azerty.groups.at(-1)).toEqual(ACCENTS);
  });

  it("has no accent group without accented letters", () => {
    const plain = Curriculum.of(KEYBOARD_LAYOUTS.azerty, []);
    expect(plain.levelCount).toBe(15);
    expect(plain.lesson(15).kind).toBe("keys");
  });

  it("ignores duplicates and base letters among the accented letters", () => {
    expect(Curriculum.of(KEYBOARD_LAYOUTS.azerty, ["é", "e", "é", "à"]).groups.at(-1)).toEqual(["é", "à"]);
  });

  it("unlocks the first k groups at level k, the k-th being the focus", () => {
    const first = azerty.lesson(1);
    expect(first).toMatchObject({ level: 1, levelCount: 16, unlocked: ["f", "j"], focus: ["f", "j"], kind: "keys" });
    const third = azerty.lesson(3);
    expect(third.unlocked).toEqual(["f", "j", "d", "k", "s", "l"]);
    expect(third.focus).toEqual(["s", "l"]);
    expect(azerty.lesson(11).focus).toEqual(["v"]);
  });

  it("marks the last level as the accents one and unlocks everything there", () => {
    const last = azerty.lesson(16);
    expect(last.kind).toBe("accents");
    expect(last.focus).toEqual(ACCENTS);
    expect(last.unlocked).toHaveLength(26 + ACCENTS.length);
  });

  it.each([
    [0, 1],
    [-4, 1],
    [17, 16],
    [1000, 16],
    [2.9, 2],
    [Number.NaN, 1],
    [Number.POSITIVE_INFINITY, 16],
  ])("bounds level %d to %d", (asked, level) => {
    expect(azerty.lesson(asked).level).toBe(level);
  });

  it("is immutable", () => {
    expect(Object.isFrozen(azerty)).toBe(true);
    expect(Object.isFrozen(azerty.groups)).toBe(true);
    expect(Object.isFrozen(azerty.groups[0])).toBe(true);
    const lesson = azerty.lesson(2);
    expect(Object.isFrozen(lesson)).toBe(true);
    expect(Object.isFrozen(lesson.unlocked)).toBe(true);
    expect(Object.isFrozen(lesson.focus)).toBe(true);
  });

  it("returns the same lesson for the same level", () => {
    expect(azerty.lesson(4)).toBe(azerty.lesson(4));
  });

  it("builds one curriculum per layout", () => {
    const curricula = buildCurricula(ACCENTS);
    expect(curricula.qwerty.lesson(1).focus).toEqual(["f", "j"]);
    expect(curricula.azerty.lesson(4).focus).toEqual(["q", "m"]);
    expect(curricula.ergol.lesson(1).focus).toEqual(["n", "r"]);
    expect(curricula.ergol.groups.at(-1)).toEqual(ACCENTS);
    expect(Object.isFrozen(curricula)).toBe(true);
  });
});

describe("Lesson", () => {
  const azerty = Curriculum.of(KEYBOARD_LAYOUTS.azerty, ACCENTS);

  it("allows a word made of unlocked letters only", () => {
    const lesson = azerty.lesson(3);
    expect(lesson.allows("sjdf")).toBe(true);
    expect(lesson.allows("fils")).toBe(false);
    expect(lesson.allows("")).toBe(false);
  });

  it("is case sensitive: a capital is another key stroke", () => {
    expect(azerty.lesson(3).allows("Sjdf")).toBe(false);
  });

  it("compares NFC code points", () => {
    expect(azerty.lesson(15).allows("ete")).toBe(true);
    expect(azerty.lesson(15).allows("été")).toBe(false);
    expect(azerty.lesson(16).allows("été")).toBe(true);
  });

  it("tells whether a word contains a new letter", () => {
    const lesson = azerty.lesson(3);
    expect(lesson.hasFocus("sjdf")).toBe(true);
    expect(lesson.hasFocus("fjdk")).toBe(false);
    expect(azerty.lesson(16).hasFocus("déja")).toBe(true);
  });
});
