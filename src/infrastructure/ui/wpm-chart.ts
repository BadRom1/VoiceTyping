export interface ChartGeometry {
  readonly width: number;
  readonly height: number;
  /** Margin kept around the plotted area. */
  readonly padding: number;
}

export interface ChartPoint {
  readonly x: number;
  readonly y: number;
}

export interface WpmChart {
  readonly points: ChartPoint[];
  readonly min: number;
  readonly max: number;
}

/**
 * Places a series of values in the plotted area: evenly spread from left to right, the lowest
 * value at the bottom and the highest at the top. A single point is centered, and a flat series
 * is drawn at mid-height.
 */
export function chartPoints(series: readonly number[], { width, height, padding }: ChartGeometry): WpmChart {
  if (series.length === 0) {
    return { points: [], min: 0, max: 0 };
  }
  const values = series.map((value) => (Number.isFinite(value) ? value : 0));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const innerWidth = width - 2 * padding;
  const innerHeight = height - 2 * padding;
  const step = values.length > 1 ? innerWidth / (values.length - 1) : 0;
  const left = values.length > 1 ? padding : width / 2;
  const points = values.map((value, index) => ({
    x: left + index * step,
    y: max === min ? height / 2 : height - padding - ((value - min) / (max - min)) * innerHeight,
  }));
  return { points, min, max };
}

const SVG_NS = "http://www.w3.org/2000/svg";
const GEOMETRY: ChartGeometry = { width: 600, height: 180, padding: 12 };
/** Room left of the plotted area for the minimum and maximum labels. */
const LABEL_WIDTH = 40;

function svgElement(name: string, attributes: Record<string, string | number>): SVGElement {
  const element = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, String(value));
  }
  return element;
}

/** Inline SVG curve of the WPM of each word: a polyline, two minimal axes, the extreme values. */
export function renderWpmChart(series: readonly number[]): SVGElement {
  const { width, height, padding } = GEOMETRY;
  const { points, min, max } = chartPoints(series, GEOMETRY);
  const totalWidth = width + LABEL_WIDTH;
  const svg = svgElement("svg", {
    viewBox: `${-LABEL_WIDTH} 0 ${totalWidth} ${height}`,
    role: "img",
    "aria-label": "Vitesse en mots par minute pour chaque mot",
    class: "chart",
  });
  svg.append(
    svgElement("line", { x1: 0, y1: padding / 2, x2: 0, y2: height, class: "chart-axis" }),
    svgElement("line", { x1: 0, y1: height, x2: width, y2: height, class: "chart-axis" }),
  );
  if (points.length === 0) {
    return svg;
  }
  const label = (value: number, y: number, className: string) => {
    const text = svgElement("text", { x: -8, y, "text-anchor": "end", "dominant-baseline": "middle", class: className });
    text.textContent = String(Math.round(value));
    return text;
  };
  const top = Math.min(...points.map((point) => point.y));
  const bottom = Math.max(...points.map((point) => point.y));
  svg.append(label(max, top, "chart-label chart-max"));
  if (bottom !== top) {
    svg.append(label(min, bottom, "chart-label chart-min"));
  }
  if (points.length === 1) {
    const [point] = points as [ChartPoint];
    svg.append(svgElement("circle", { cx: point.x, cy: point.y, r: 4, class: "chart-dot" }));
  } else {
    const path = points.map((point) => `${round(point.x)},${round(point.y)}`).join(" ");
    svg.append(svgElement("polyline", { points: path, fill: "none", class: "chart-line" }));
  }
  return svg;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
