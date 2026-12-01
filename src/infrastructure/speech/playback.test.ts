import { describe, expect, it } from "vitest";
import { catchUpRate, catchUpRateForPending, trimBounds } from "./playback";

describe("catchUpRate", () => {
  it("plays at normal speed without backlog", () => {
    expect(catchUpRate(0)).toBe(1);
    expect(catchUpRate(-50)).toBe(1);
    expect(catchUpRate(Number.NaN)).toBe(1);
  });

  it("grows linearly with the backlog", () => {
    expect(catchUpRate(150)).toBeCloseTo(1.15);
    expect(catchUpRate(300)).toBeCloseTo(1.3);
    expect(catchUpRate(450)).toBeCloseTo(1.45);
  });

  it("is capped at 1.6, reached at 600 ms of backlog", () => {
    expect(catchUpRate(600)).toBeCloseTo(1.6);
    expect(catchUpRate(601)).toBe(1.6);
    expect(catchUpRate(10_000)).toBe(1.6);
    expect(catchUpRate(Number.POSITIVE_INFINITY)).toBe(1.6);
  });
});

describe("catchUpRateForPending", () => {
  it.each([
    [0, 1],
    [1, 1.3],
    [2, 1.6],
    [7, 1.6],
  ])("with %i utterances waiting, speaks at rate %f", (pending, rate) => {
    expect(catchUpRateForPending(pending)).toBe(rate);
  });
});

describe("trimBounds", () => {
  const RATE = 1000; // 1 sample = 1 ms
  const samples = (silentBefore: number, loud: number, silentAfter: number) =>
    Float32Array.from([...Array(silentBefore).fill(0), ...Array(loud).fill(0.5), ...Array(silentAfter).fill(0)]);

  it("cuts the leading and trailing silence, keeping a 10 ms margin", () => {
    const { offset, duration } = trimBounds(samples(200, 300, 400), RATE);
    expect(offset).toBeCloseTo(0.19);
    expect(duration).toBeCloseTo(0.32);
  });

  it("does not go beyond the buffer when the sound starts or ends at its edge", () => {
    expect(trimBounds(samples(0, 300, 0), RATE)).toEqual({ offset: 0, duration: 0.3 });
    const { offset, duration } = trimBounds(samples(5, 300, 3), RATE);
    expect(offset).toBe(0);
    expect(duration).toBeCloseTo(0.308);
  });

  it("uses the amplitude threshold, on both signs", () => {
    const quiet = Float32Array.from([0.005, -0.005, 0.02, 0, -0.02, 0.005, 0.005]);
    const { offset, duration } = trimBounds(quiet, 10_000, 0.01);
    // Loud samples at index 2 to 4; a 10 ms margin is 100 samples, so everything is kept.
    expect(offset).toBe(0);
    expect(duration).toBeCloseTo(0.0007);
    const tight = trimBounds(Float32Array.from([...Array(300).fill(0.005), 0.02, -0.02, ...Array(300).fill(0.005)]), 10_000, 0.01);
    expect(tight.offset).toBeCloseTo(0.02);
    expect(tight.duration).toBeCloseTo(0.0202);
  });

  it("keeps the whole buffer when it is entirely silent", () => {
    expect(trimBounds(samples(500, 0, 0), RATE)).toEqual({ offset: 0, duration: 0.5 });
  });

  it("handles an empty buffer", () => {
    expect(trimBounds(new Float32Array(0), RATE)).toEqual({ offset: 0, duration: 0 });
  });
});
