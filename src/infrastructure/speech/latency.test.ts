import { describe, expect, it } from "vitest";
import { LatencyStats, notifyLatency, type LatencyMeasure } from "./latency";

describe("LatencyStats", () => {
  it("starts empty", () => {
    expect(new LatencyStats().snapshot()).toEqual({
      count: 0,
      last: undefined,
      average: undefined,
      max: undefined,
      averageQueue: undefined,
    });
  });

  it("aggregates the last, average and maximum latency, and the average queue wait", () => {
    const stats = new LatencyStats();
    stats.record({ totalMs: 10, queueMs: 0 });
    stats.record({ totalMs: 40, queueMs: 30 });
    stats.record({ totalMs: 25, queueMs: 15 });
    expect(stats.snapshot()).toEqual({ count: 3, last: 25, average: 25, max: 40, averageQueue: 15 });
  });

  it("counts a zero latency", () => {
    const stats = new LatencyStats();
    stats.record({ totalMs: 0, queueMs: 0 });
    expect(stats.snapshot()).toEqual({ count: 1, last: 0, average: 0, max: 0, averageQueue: 0 });
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -1])("ignores the invalid total %s", (totalMs) => {
    const stats = new LatencyStats();
    stats.record({ totalMs: 12, queueMs: 2 });
    stats.record({ totalMs, queueMs: 5 });
    expect(stats.snapshot()).toEqual({ count: 1, last: 12, average: 12, max: 12, averageQueue: 2 });
  });

  it("counts an invalid queue wait as zero", () => {
    const stats = new LatencyStats();
    stats.record({ totalMs: 12, queueMs: Number.NaN });
    stats.record({ totalMs: 12, queueMs: -4 });
    expect(stats.snapshot().averageQueue).toBe(0);
  });
});

describe("notifyLatency", () => {
  const measure: LatencyMeasure = { totalMs: 12, queueMs: 0, word: "mot" };

  it("calls every listener with the measure", () => {
    const seen: LatencyMeasure[] = [];
    notifyLatency([(m) => seen.push(m), (m) => seen.push(m)], measure);
    expect(seen).toEqual([measure, measure]);
  });

  it("reports a listener that throws and still calls the others", () => {
    const seen: string[] = [];
    const errors: unknown[] = [];
    const boom = new Error("boom");
    expect(() =>
      notifyLatency(
        [
          () => {
            throw boom;
          },
          () => seen.push("second"),
        ],
        measure,
        (error) => errors.push(error),
      ),
    ).not.toThrow();
    expect(seen).toEqual(["second"]);
    expect(errors).toEqual([boom]);
  });
});
