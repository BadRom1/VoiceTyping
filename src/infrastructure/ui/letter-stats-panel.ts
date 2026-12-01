import type { LetterStatView, LetterStatsView } from "../../application";
import { element, percent } from "./format";

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count > 1 ? "s" : ""}`;
}

function tile(stat: LetterStatView): HTMLLIElement {
  const node = element("li", "letter-tile");
  const accuracy = percent(stat.accuracy);
  const counts = `${plural(stat.attempts, "essai")}, ${plural(stat.errors, "erreur")}`;
  const time = stat.averageMs === undefined ? undefined : `${Math.round(stat.averageMs)}\u00a0ms`;
  // The tint is only a reinforcement: the percentage is always written on the tile.
  node.dataset.level = stat.level;
  node.title = counts;
  node.setAttribute("aria-label", `lettre ${stat.letter}, ${accuracy}, ${counts}${time === undefined ? "" : `, ${time} en moyenne`}`);
  node.append(element("span", "tile-letter", stat.letter), element("span", "tile-accuracy", accuracy));
  if (time !== undefined) {
    node.append(element("span", "tile-time", time));
  }
  return node;
}

/**
 * A grid of one tile per letter and the line naming the letters to work on. It only displays what
 * the application decided: order, level and selection all come with the view. Everything is
 * written with `textContent`: a letter is never interpreted as markup.
 */
export class LetterStatsPanel {
  readonly element: HTMLElement;
  private readonly grid: HTMLUListElement;
  private readonly weak: HTMLElement;

  constructor() {
    this.grid = element("ul", "letter-grid");
    this.weak = element("p", "letters-weak");
    this.weak.hidden = true;
    this.element = element("div", "letters-panel");
    this.element.append(this.grid, this.weak);
  }

  update({ letters, toWorkOn }: LetterStatsView): void {
    this.grid.replaceChildren(...letters.map(tile));
    const nodes: Array<Node | string> = [];
    toWorkOn.forEach((stat, index) => {
      nodes.push(index === 0 ? "À travailler : " : ", ", element("span", "weak-letter", stat.letter));
    });
    this.weak.replaceChildren(...nodes);
    this.weak.hidden = toWorkOn.length === 0;
  }
}
