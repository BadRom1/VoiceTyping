import { describe, expect, it } from "vitest";
import { loadLayout, loadMode, saveLayout, saveMode } from "./learning-preference";
import type { StorageLike } from "./safe-storage";

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

const brokenStorage: StorageLike = {
  getItem() {
    throw new Error("SecurityError");
  },
  setItem() {
    throw new Error("QuotaExceededError");
  },
};

describe("mode preference", () => {
  it("defaults to the dictation", () => {
    expect(loadMode(memoryStorage(), undefined)).toBe("dictation");
    expect(loadMode(undefined, undefined)).toBe("dictation");
  });

  it("remembers the choice", () => {
    const storage = memoryStorage();
    saveMode(storage, "learn");
    expect(storage.data).toEqual({ "voicetyping.mode": "learn" });
    expect(loadMode(storage, undefined)).toBe("learn");
    saveMode(storage, "dictation");
    expect(loadMode(storage, undefined)).toBe("dictation");
  });

  it("lets the URL win over the stored choice", () => {
    const storage = memoryStorage({ "voicetyping.mode": "learn" });
    expect(loadMode(storage, "dictation")).toBe("dictation");
    expect(loadMode(memoryStorage(), "learn")).toBe("learn");
  });

  it("ignores a stored value it does not know", () => {
    expect(loadMode(memoryStorage({ "voicetyping.mode": "zen" }), undefined)).toBe("dictation");
  });

  it("never throws on a broken storage", () => {
    expect(loadMode(brokenStorage, undefined)).toBe("dictation");
    expect(() => saveMode(brokenStorage, "learn")).not.toThrow();
    expect(() => saveMode(undefined, "learn")).not.toThrow();
  });
});

describe("layout preference", () => {
  it("defaults to AZERTY", () => {
    expect(loadLayout(memoryStorage(), undefined)).toBe("azerty");
    expect(loadLayout(undefined, undefined)).toBe("azerty");
  });

  it("remembers the choice", () => {
    const storage = memoryStorage();
    saveLayout(storage, "ergol");
    expect(storage.data).toEqual({ "voicetyping.layout": "ergol" });
    expect(loadLayout(storage, undefined)).toBe("ergol");
  });

  it("lets the URL win over the stored choice", () => {
    expect(loadLayout(memoryStorage({ "voicetyping.layout": "ergol" }), "qwerty")).toBe("qwerty");
  });

  it("ignores a stored value it does not know", () => {
    expect(loadLayout(memoryStorage({ "voicetyping.layout": "bepo" }), undefined)).toBe("azerty");
  });

  it("never throws on a broken storage", () => {
    expect(loadLayout(brokenStorage, undefined)).toBe("azerty");
    expect(() => saveLayout(brokenStorage, "qwerty")).not.toThrow();
    expect(() => saveLayout(undefined, "qwerty")).not.toThrow();
  });
});
