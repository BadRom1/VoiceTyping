// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { LetterLevel, LetterStatView, LetterStatsView } from "../../application";
import { LetterStatsPanel } from "./letter-stats-panel";

function stat(letter: string, attempts: number, errors: number, level: LetterLevel, averageMs?: number): LetterStatView {
  return { letter, attempts, errors, accuracy: (attempts - errors) / attempts, level, ...(averageMs !== undefined && { averageMs }) };
}

const A = stat("a", 10, 1, "fair");
const E = stat("e", 40, 0, "good", 131.6);
const E_ACUTE = stat("é", 10, 2, "weak", 240);
const Z = stat("z", 4, 3, "weak", 512.4);
const STATS: LetterStatsView = { letters: [A, E, E_ACUTE, Z], toWorkOn: [E_ACUTE, A] };

function panelFor(stats: LetterStatsView): HTMLElement {
  const panel = new LetterStatsPanel();
  panel.update(stats);
  return panel.element;
}

const tiles = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>(".letter-tile"));
const text = (root: HTMLElement, selector: string) => root.querySelector(selector)?.textContent;

describe("LetterStatsPanel", () => {
  it("shows one tile per letter, in the order it is given", () => {
    const panel = panelFor(STATS);
    expect(panel.querySelector(".letter-grid")?.tagName).toBe("UL");
    expect(tiles(panel).map((tile) => text(tile, ".tile-letter"))).toEqual(["a", "e", "é", "z"]);
    const reversed = panelFor({ letters: [Z, A], toWorkOn: [] });
    expect(tiles(reversed).map((tile) => text(tile, ".tile-letter"))).toEqual(["z", "a"]);
  });

  it("writes the accuracy as a percentage on each tile, not only as a color", () => {
    expect(tiles(panelFor(STATS)).map((tile) => text(tile, ".tile-accuracy"))).toEqual([
      "90\u00a0%",
      "100\u00a0%",
      "80\u00a0%",
      "25\u00a0%",
    ]);
  });

  it("tints each tile with the level it is given, without rating anything itself", () => {
    expect(tiles(panelFor(STATS)).map((tile) => tile.dataset.level)).toEqual(["fair", "good", "weak", "weak"]);
    const odd = panelFor({ letters: [{ ...E, level: "weak" }], toWorkOn: [] });
    expect(tiles(odd)[0]?.dataset.level).toBe("weak");
  });

  it("shows the average time in whole milliseconds when there is one", () => {
    const [a, e, eAcute, z] = tiles(panelFor(STATS));
    expect(a?.querySelector(".tile-time")).toBeNull();
    expect(text(e as HTMLElement, ".tile-time")).toBe("132\u00a0ms");
    expect(text(eAcute as HTMLElement, ".tile-time")).toBe("240\u00a0ms");
    expect(text(z as HTMLElement, ".tile-time")).toBe("512\u00a0ms");
  });

  it("gives each tile a complete accessible name", () => {
    const labels = tiles(panelFor(STATS)).map((tile) => tile.getAttribute("aria-label"));
    expect(labels).toEqual([
      "lettre a, 90\u00a0%, 10 essais, 1 erreur",
      "lettre e, 100\u00a0%, 40 essais, 0 erreur, 132\u00a0ms en moyenne",
      "lettre é, 80\u00a0%, 10 essais, 2 erreurs, 240\u00a0ms en moyenne",
      "lettre z, 25\u00a0%, 4 essais, 3 erreurs, 512\u00a0ms en moyenne",
    ]);
    expect(tiles(panelFor({ letters: [stat("q", 1, 0, "good")], toWorkOn: [] }))[0]?.getAttribute("aria-label")).toBe(
      "lettre q, 100\u00a0%, 1 essai, 0 erreur",
    );
  });

  it("details the attempts and errors of a tile on hover", () => {
    const [a, , , z] = tiles(panelFor(STATS));
    expect(a?.title).toBe("10 essais, 1 erreur");
    expect(z?.title).toBe("4 essais, 3 erreurs");
  });

  it("names the letters to work on, as it is given them", () => {
    const weak = panelFor(STATS).querySelector<HTMLElement>(".letters-weak");
    expect(weak?.hidden).toBe(false);
    expect(weak?.textContent).toBe("À travailler : é, a");
    expect(Array.from(weak?.querySelectorAll(".weak-letter") ?? [], (node) => node.textContent)).toEqual(["é", "a"]);
  });

  it("hides that line when there is no letter to work on, even with weak-looking tiles", () => {
    const weak = panelFor({ letters: [Z, E], toWorkOn: [] }).querySelector<HTMLElement>(".letters-weak");
    expect(weak?.hidden).toBe(true);
    expect(weak?.textContent).toBe("");
  });

  it("replaces its content on update", () => {
    const panel = new LetterStatsPanel();
    panel.update(STATS);
    const k = stat("k", 8, 2, "weak");
    panel.update({ letters: [k], toWorkOn: [k] });
    expect(tiles(panel.element).map((tile) => text(tile, ".tile-letter"))).toEqual(["k"]);
    expect(text(panel.element, ".letters-weak")).toBe("À travailler : k");
    expect(panel.element.querySelectorAll(".letter-grid")).toHaveLength(1);
  });

  it("shows no tile for empty stats", () => {
    const panel = panelFor({ letters: [], toWorkOn: [] });
    expect(tiles(panel)).toEqual([]);
    expect(panel.querySelector<HTMLElement>(".letters-weak")?.hidden).toBe(true);
  });

  it("writes letters as text, never as markup", () => {
    const lt = stat("<", 6, 6, "weak");
    const panel = panelFor({ letters: [stat("&", 3, 0, "good"), lt], toWorkOn: [lt] });
    expect(panel.querySelector("img, script, b")).toBeNull();
    expect(tiles(panel).map((tile) => text(tile, ".tile-letter"))).toEqual(["&", "<"]);
    expect(text(panel, ".letters-weak")).toBe("À travailler : <");
  });
});
