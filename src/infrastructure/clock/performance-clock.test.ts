import { describe, expect, it } from "vitest";
import { PerformanceClock } from "./performance-clock";

describe("PerformanceClock", () => {
  it("reads the injected time source", () => {
    let time = 12.5;
    const clock = new PerformanceClock({ now: () => time });
    expect(clock.now()).toBe(12.5);
    time = 40;
    expect(clock.now()).toBe(40);
  });

  it("defaults to a monotonic clock", () => {
    const clock = new PerformanceClock();
    const first = clock.now();
    expect(clock.now()).toBeGreaterThanOrEqual(first);
  });
});
