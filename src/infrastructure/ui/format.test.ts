import { describe, expect, it } from "vitest";
import { percent } from "./format";

describe("percent", () => {
  it.each([
    [1, "100\u00a0%"],
    [0, "0\u00a0%"],
    [0.9, "90\u00a0%"],
    [0.57, "57\u00a0%"],
    [0.29, "29\u00a0%"],
    [7 / 8, "87\u00a0%"],
    [2 / 3, "66\u00a0%"],
  ])("writes %d as %s", (ratio, text) => {
    expect(percent(ratio)).toBe(text);
  });

  it("rounds down, so that what is below a threshold never reads as having reached it", () => {
    expect(percent(0.896)).toBe("89\u00a0%");
    expect(percent(0.8999)).toBe("89\u00a0%");
    expect(percent(0.9999)).toBe("99\u00a0%");
    expect(percent(0.949)).toBe("94\u00a0%");
  });
});
