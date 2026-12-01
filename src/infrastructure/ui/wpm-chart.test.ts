// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { chartPoints, renderWpmChart, type ChartGeometry } from "./wpm-chart";

const GEOMETRY: ChartGeometry = { width: 120, height: 70, padding: 10 };

describe("chartPoints", () => {
  it("returns no point for an empty series", () => {
    expect(chartPoints([], GEOMETRY)).toEqual({ points: [], min: 0, max: 0 });
  });

  it("centers a single point", () => {
    expect(chartPoints([42], GEOMETRY)).toEqual({ points: [{ x: 60, y: 35 }], min: 42, max: 42 });
  });

  it("spreads the points over the width, the highest value at the top", () => {
    expect(chartPoints([20, 40, 30], GEOMETRY)).toEqual({
      points: [
        { x: 10, y: 60 },
        { x: 60, y: 10 },
        { x: 110, y: 35 },
      ],
      min: 20,
      max: 40,
    });
  });

  it("draws a flat line at mid-height when every value is the same", () => {
    expect(chartPoints([30, 30, 30], GEOMETRY)).toEqual({
      points: [
        { x: 10, y: 35 },
        { x: 60, y: 35 },
        { x: 110, y: 35 },
      ],
      min: 30,
      max: 30,
    });
  });

  it("handles a series of zeros", () => {
    const chart = chartPoints([0, 0], GEOMETRY);
    expect(chart.points.map((point) => point.y)).toEqual([35, 35]);
    expect([chart.min, chart.max]).toEqual([0, 0]);
  });

  it("counts a value that is not finite as zero", () => {
    const chart = chartPoints([Number.NaN, 50, Number.POSITIVE_INFINITY], GEOMETRY);
    expect(chart.points.map((point) => point.y)).toEqual([60, 10, 60]);
    expect([chart.min, chart.max]).toEqual([0, 50]);
  });
});

describe("renderWpmChart", () => {
  it("draws a polyline through the points, with the extreme values", () => {
    const svg = renderWpmChart([20, 40, 30]);
    expect(svg.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(svg.getAttribute("role")).toBe("img");
    const points = svg.querySelector("polyline")?.getAttribute("points")?.split(" ");
    expect(points).toHaveLength(3);
    expect(svg.querySelectorAll("line")).toHaveLength(2);
    expect(svg.querySelector(".chart-max")?.textContent).toBe("40");
    expect(svg.querySelector(".chart-min")?.textContent).toBe("20");
  });

  it("rounds the extreme values", () => {
    const svg = renderWpmChart([20.4, 39.6]);
    expect(svg.querySelector(".chart-max")?.textContent).toBe("40");
    expect(svg.querySelector(".chart-min")?.textContent).toBe("20");
  });

  it("marks a single word with a dot", () => {
    const svg = renderWpmChart([42]);
    expect(svg.querySelectorAll("circle")).toHaveLength(1);
    expect(svg.querySelector(".chart-max")?.textContent).toBe("42");
    expect(svg.querySelector(".chart-min")).toBeNull();
  });

  it("shows a single value when the line is flat", () => {
    const svg = renderWpmChart([30, 30]);
    expect(svg.querySelector(".chart-max")?.textContent).toBe("30");
    expect(svg.querySelector(".chart-min")).toBeNull();
  });

  it("draws only the axes for an empty series", () => {
    const svg = renderWpmChart([]);
    expect(svg.querySelector("polyline")).toBeNull();
    expect(svg.querySelectorAll("circle")).toHaveLength(0);
    expect(svg.querySelectorAll("line")).toHaveLength(2);
  });
});
