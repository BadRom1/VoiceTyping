/** Absorbs the error of the product: 0.57 × 100 is 56.99999999999999. */
const EPSILON = 1e-9;

/**
 * A ratio in [0, 1] as a whole percentage, with the French non-breaking space. Rounded down, here
 * and nowhere else: 100 % means flawless, and an accuracy below a threshold never reads as having
 * reached it.
 */
export function percent(ratio: number): string {
  return `${Math.floor(ratio * 100 + EPSILON)}\u00a0%`;
}

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}
