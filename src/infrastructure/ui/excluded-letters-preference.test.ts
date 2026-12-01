import { describe, expect, it } from "vitest";
import { DEFAULT_EXCLUDED_LETTERS, loadExcludedLetters, saveExcludedLetters, saveExcludedLettersAndReload } from "./excluded-letters-preference";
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

const KEY = "voicetyping.excludedLetters";
/** The letters of the list that may be excluded. */
const EXCLUDABLE = ["à", "é", "ï", "œ"];

describe("excluded letters preference", () => {
  it("excludes « œ » by default", () => {
    expect(DEFAULT_EXCLUDED_LETTERS).toEqual(["œ"]);
    expect(loadExcludedLetters(memoryStorage(), undefined, EXCLUDABLE)).toEqual(["œ"]);
    expect(loadExcludedLetters(undefined, undefined, EXCLUDABLE)).toEqual(["œ"]);
    expect(loadExcludedLetters(brokenStorage, undefined, EXCLUDABLE)).toEqual(["œ"]);
  });

  it("does not exclude by default a letter the list does not hold", () => {
    expect(loadExcludedLetters(memoryStorage(), undefined, ["é"])).toEqual([]);
  });

  it("reads the stored choice, an empty one too", () => {
    expect(loadExcludedLetters(memoryStorage({ [KEY]: "ïé" }), undefined, EXCLUDABLE)).toEqual(["é", "ï"]);
    expect(loadExcludedLetters(memoryStorage({ [KEY]: "" }), undefined, EXCLUDABLE)).toEqual([]);
  });

  it("lets the URL win over the stored choice, an empty one too", () => {
    const storage = memoryStorage({ [KEY]: "ï" });
    expect(loadExcludedLetters(storage, ["à"], EXCLUDABLE)).toEqual(["à"]);
    expect(loadExcludedLetters(storage, [], EXCLUDABLE)).toEqual([]);
  });

  it("only keeps the letters that may be excluded, once each, in the order of the list", () => {
    expect(loadExcludedLetters(memoryStorage({ [KEY]: "œe ïzœ<" }), undefined, EXCLUDABLE)).toEqual(["ï", "œ"]);
    expect(loadExcludedLetters(undefined, ["k", "œ", "à", "œ"], EXCLUDABLE)).toEqual(["à", "œ"]);
  });

  it("reads a stored choice whatever its normalization form", () => {
    expect(loadExcludedLetters(memoryStorage({ [KEY]: "é" }), undefined, EXCLUDABLE)).toEqual(["é"]);
  });

  it("saves the choice, and survives a storage that cannot be written", () => {
    const storage = memoryStorage();
    saveExcludedLetters(storage, ["é", "œ"]);
    expect(storage.data[KEY]).toBe("éœ");
    expect(loadExcludedLetters(storage, undefined, EXCLUDABLE)).toEqual(["é", "œ"]);
    saveExcludedLetters(storage, []);
    expect(storage.data[KEY]).toBe("");
    expect(() => saveExcludedLetters(brokenStorage, ["é"])).not.toThrow();
    expect(() => saveExcludedLetters(undefined, ["é"])).not.toThrow();
  });

  describe("saveExcludedLettersAndReload", () => {
    function fakeLocation(search: string) {
      return { search, reloads: 0, reload() {
        this.reloads += 1;
      } };
    }

    it("saves the choice, then reloads the page", () => {
      const storage = memoryStorage();
      const location = fakeLocation("?speech=piper");
      saveExcludedLettersAndReload(storage, ["ï"], location);
      expect(storage.data[KEY]).toBe("ï");
      expect(location.reloads).toBe(1);
      expect(location.search).toBe("?speech=piper");
    });

    it("drops an exclude parameter of the URL, which would win over the choice just made", () => {
      const storage = memoryStorage();
      const location = fakeLocation("?speech=piper&exclude=%C5%93&words=50");
      saveExcludedLettersAndReload(storage, [], location);
      expect(storage.data[KEY]).toBe("");
      // Assigning `search` is what loads the page again.
      expect(location.search).toBe("speech=piper&words=50");
      expect(location.reloads).toBe(0);
    });
  });
});
