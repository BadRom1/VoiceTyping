import type { LatencySnapshot } from "../speech/latency";

function formatMs(value: number | undefined): string {
  return value === undefined ? "–" : `${Math.round(value)} ms`;
}

/**
 * Small overlay showing the announce → sound latency, enabled with `?debug=1`: from the `speak()`
 * call to the estimated start of the sound, and the part of it spent waiting behind the previous word.
 */
export class DebugPanel {
  private readonly values: Record<"adapter" | "last" | "average" | "max" | "queue" | "count", HTMLElement>;

  constructor(parent: HTMLElement) {
    const panel = document.createElement("aside");
    panel.className = "debug";
    panel.setAttribute("aria-label", "Latence audio");
    const row = (label: string): HTMLElement => {
      const term = document.createElement("dt");
      term.textContent = label;
      const value = document.createElement("dd");
      list.append(term, value);
      return value;
    };
    const list = document.createElement("dl");
    this.values = {
      adapter: row("adaptateur"),
      last: row("dernière latence"),
      average: row("moyenne"),
      max: row("max"),
      queue: row("attente de file (moy.)"),
      count: row("mesures"),
    };
    panel.append(list);
    parent.append(panel);
  }

  update(adapterName: string, snapshot: LatencySnapshot): void {
    this.values.adapter.textContent = adapterName;
    this.values.last.textContent = formatMs(snapshot.last);
    this.values.average.textContent = formatMs(snapshot.average);
    this.values.max.textContent = formatMs(snapshot.max);
    this.values.queue.textContent = formatMs(snapshot.averageQueue);
    this.values.count.textContent = String(snapshot.count);
  }
}
