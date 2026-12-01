// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { DebugPanel } from "./debug-panel";

function rows(parent: HTMLElement): Record<string, string | null> {
  const terms = Array.from(parent.querySelectorAll("dt"), (term) => term.textContent ?? "");
  const values = Array.from(parent.querySelectorAll("dd"), (value) => value.textContent);
  return Object.fromEntries(terms.map((term, index) => [term, values[index] ?? null]));
}

describe("DebugPanel", () => {
  it("shows the adapter and placeholders before the first measure", () => {
    const parent = document.createElement("div");
    new DebugPanel(parent).update("synth", { count: 0, last: undefined, average: undefined, max: undefined, averageQueue: undefined });
    expect(rows(parent)).toEqual({
      adaptateur: "synth",
      "dernière latence": "–",
      moyenne: "–",
      max: "–",
      "attente de file (moy.)": "–",
      mesures: "0",
    });
  });

  it("shows the rounded latency figures", () => {
    const parent = document.createElement("div");
    const panel = new DebugPanel(parent);
    panel.update("piper (fr_FR-siwis-medium)", { count: 3, last: 12.4, average: 20.5, max: 41.6, averageQueue: 7.5 });
    expect(rows(parent)).toEqual({
      adaptateur: "piper (fr_FR-siwis-medium)",
      "dernière latence": "12 ms",
      moyenne: "21 ms",
      max: "42 ms",
      "attente de file (moy.)": "8 ms",
      mesures: "3",
    });
  });
});
