import { describe, expect, it } from "vitest";
import { LearningProgress } from "./learning-progress";

describe("LearningProgress", () => {
  it("starts every layout at level 1", () => {
    const progress = LearningProgress.empty();
    expect(progress.levelOf("azerty")).toBe(1);
    expect(progress.levelOf("qwerty")).toBe(1);
    expect(progress.levelOf("ergol")).toBe(1);
    expect(progress.toSnapshot()).toEqual({ version: 1, levels: {} });
  });

  it("keeps a level per layout, without touching the original", () => {
    const empty = LearningProgress.empty();
    const progress = empty.withLevel("azerty", 4).withLevel("ergol", 7);
    expect(progress.levelOf("azerty")).toBe(4);
    expect(progress.levelOf("ergol")).toBe(7);
    expect(progress.levelOf("qwerty")).toBe(1);
    expect(empty.levelOf("azerty")).toBe(1);
    expect(progress.toSnapshot()).toEqual({ version: 1, levels: { azerty: 4, ergol: 7 } });
  });

  it.each([0, -2, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("stores level %d as level 1", (level) => {
    expect(LearningProgress.empty().withLevel("azerty", level).levelOf("azerty")).toBe(1);
  });

  it("survives a round trip through JSON", () => {
    const progress = LearningProgress.empty().withLevel("qwerty", 3).withLevel("azerty", 9);
    const restored = LearningProgress.fromSnapshot(JSON.parse(JSON.stringify(progress.toSnapshot())));
    expect(restored.toSnapshot()).toEqual(progress.toSnapshot());
  });

  it.each([
    ["nothing", undefined],
    ["null", null],
    ["a string", "level 3"],
    ["an array", [1, 2]],
    ["another version", { version: 2, levels: { azerty: 5 } }],
    ["no version", { levels: { azerty: 5 } }],
    ["levels that are not an object", { version: 1, levels: [5] }],
  ])("reads %s as no progress, without throwing", (_label, data) => {
    expect(LearningProgress.fromSnapshot(data).toSnapshot()).toEqual({ version: 1, levels: {} });
  });

  it("drops the invalid entries alone", () => {
    const progress = LearningProgress.fromSnapshot({
      version: 1,
      levels: { azerty: 5, qwerty: "3", ergol: 0, bepo: 4, toString: 2 },
    });
    expect(progress.toSnapshot()).toEqual({ version: 1, levels: { azerty: 5 } });
    expect(LearningProgress.fromSnapshot({ version: 1, levels: { azerty: 2.5, ergol: -1, qwerty: 6 } }).toSnapshot()).toEqual({
      version: 1,
      levels: { qwerty: 6 },
    });
  });

  it("never throws on hostile data", () => {
    const hostile = new Proxy(
      {},
      {
        get() {
          throw new Error("boom");
        },
      },
    );
    expect(LearningProgress.fromSnapshot(hostile).levelOf("azerty")).toBe(1);
  });
});
