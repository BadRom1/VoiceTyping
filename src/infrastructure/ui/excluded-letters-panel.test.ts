// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { ExcludedLettersPanel } from "./excluded-letters-panel";

const CHOICES = [
  { letter: "ï", wordCount: 1 },
  { letter: "œ", wordCount: 6 },
];

describe("ExcludedLettersPanel", () => {
  const build = (excluded: readonly string[] = ["œ"]) => new ExcludedLettersPanel(CHOICES, excluded);
  const buttons = (panel: ExcludedLettersPanel) => Array.from(panel.element.querySelectorAll<HTMLButtonElement>("button.excluded-letter"));
  const marks = (panel: ExcludedLettersPanel) => buttons(panel).map((button) => button.querySelector<HTMLElement>(".excluded-mark")?.hidden);

  it("is a folded details element named « Lettres exclues », with a line of help", () => {
    const { element } = build();
    expect(element.tagName).toBe("DETAILS");
    expect(element.open).toBe(false);
    expect(element.querySelector("summary .summary-label")?.textContent).toBe("Lettres exclues");
    expect(element.querySelector(".excluded-hint")?.textContent).toBe("Les mots contenant une lettre exclue ne sont plus proposés.");
  });

  it("offers one toggle button per letter, labelled with the number of words it costs", () => {
    const panel = build();
    expect(buttons(panel).map((button) => button.querySelector(".excluded-label")?.textContent)).toEqual(["ï — 1 mot", "œ — 6 mots"]);
    expect(buttons(panel).map((button) => button.type)).toEqual(["button", "button"]);
    expect(buttons(panel).map((button) => button.getAttribute("aria-label"))).toEqual(["ï — 1 mot", "œ — 6 mots"]);
  });

  it("tells which letters are excluded with aria-pressed and a mark, not with color alone", () => {
    const panel = build();
    expect(buttons(panel).map((button) => button.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
    expect(marks(panel)).toEqual([true, false]);
    expect(buttons(panel)[1]?.querySelector(".excluded-mark")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("asks for the new set of excluded letters on a click, without changing by itself", () => {
    const panel = build();
    const asked: string[][] = [];
    panel.onChange = (letters) => asked.push(letters);
    buttons(panel)[0]?.click();
    buttons(panel)[1]?.click();
    expect(asked).toEqual([["ï", "œ"], []]);
    expect(buttons(panel).map((button) => button.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
  });

  it("shows the set it is told", () => {
    const panel = build();
    panel.setExcluded(["ï"]);
    expect(buttons(panel).map((button) => button.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
    expect(marks(panel)).toEqual([false, true]);
    const asked: string[][] = [];
    panel.onChange = (letters) => asked.push(letters);
    buttons(panel)[1]?.click();
    expect(asked).toEqual([["ï", "œ"]]);
  });

  it("writes the letters as text, never as markup", () => {
    const panel = new ExcludedLettersPanel([{ letter: "<b>x</b>", wordCount: 2 }], []);
    expect(panel.element.querySelector("b")).toBeNull();
    expect(buttons(panel)[0]?.textContent).toContain("<b>x</b>");
  });
});
