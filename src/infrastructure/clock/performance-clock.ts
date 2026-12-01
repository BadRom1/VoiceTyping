import type { ClockPort } from "../../application";

/** Monotonic clock backed by `performance.now()`. */
export class PerformanceClock implements ClockPort {
  private readonly source: { now(): number };

  constructor(source: { now(): number } = performance) {
    this.source = source;
  }

  now(): number {
    return this.source.now();
  }
}
