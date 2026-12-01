import { describe, expect, it } from "vitest";
import type { StorageLike } from "./safe-storage";
import { loadShowNext, saveShowNext } from "./show-next-preference";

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

describe("show-next preference", () => {
  it("hides the upcoming word by default", () => {
    expect(loadShowNext(memoryStorage(), undefined)).toBe(false);
    expect(loadShowNext(undefined, undefined)).toBe(false);
  });

  it("remembers the choice", () => {
    const storage = memoryStorage();
    saveShowNext(storage, true);
    expect(loadShowNext(storage, undefined)).toBe(true);
    saveShowNext(storage, false);
    expect(loadShowNext(storage, undefined)).toBe(false);
  });

  it("lets the URL override the stored choice, both ways", () => {
    const storage = memoryStorage();
    saveShowNext(storage, false);
    expect(loadShowNext(storage, true)).toBe(true);
    saveShowNext(storage, true);
    expect(loadShowNext(storage, false)).toBe(false);
  });

  it("ignores a stored value it does not understand", () => {
    expect(loadShowNext(memoryStorage({ "voicetyping.showNext": "maybe" }), undefined)).toBe(false);
  });

  it("survives a storage that throws or is missing", () => {
    expect(loadShowNext(brokenStorage, undefined)).toBe(false);
    expect(() => saveShowNext(brokenStorage, true)).not.toThrow();
    expect(() => saveShowNext(undefined, true)).not.toThrow();
  });
});
