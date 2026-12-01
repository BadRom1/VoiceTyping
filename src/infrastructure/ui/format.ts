/** A ratio in [0, 1] as a whole percentage, with the French non-breaking space. */
export function percent(ratio: number): string {
  return `${Math.round(ratio * 100)}\u00a0%`;
}

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}
