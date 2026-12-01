import { describe, expect, it } from "vitest";
import { LetterStats, type LetterStatsSnapshot } from "../../domain";
import { LETTER_STATS_STORAGE_KEY, LocalStorageLetterStatsStore, type StatsStorage } from "./local-storage-letter-stats-store";

function memoryStorage(initial: Record<string, string> = {}): StatsStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

const brokenStorage: StatsStorage = {
  getItem() {
    throw new Error("SecurityError");
  },
  setItem() {
    throw new Error("QuotaExceededError");
  },
};

const SNAPSHOT: LetterStatsSnapshot = {
  version: 1,
  letters: { é: { attempts: 3, errors: 1, timedHits: 2, totalMs: 450 } },
};

describe("LocalStorageLetterStatsStore", () => {
  it("uses a versioned key", () => {
    expect(LETTER_STATS_STORAGE_KEY).toBe("voicetyping.letterStats.v1");
  });

  it("loads nothing from an empty storage", () => {
    expect(new LocalStorageLetterStatsStore(memoryStorage()).load()).toBeUndefined();
  });

  it("saves the snapshot as JSON under its key", () => {
    const storage = memoryStorage();
    new LocalStorageLetterStatsStore(storage).save(SNAPSHOT);
    expect(Object.keys(storage.data)).toEqual(["voicetyping.letterStats.v1"]);
    expect(JSON.parse(storage.data["voicetyping.letterStats.v1"] ?? "")).toEqual(SNAPSHOT);
  });

  it("loads back what was saved, across instances", () => {
    const storage = memoryStorage();
    new LocalStorageLetterStatsStore(storage).save(SNAPSHOT);
    const loaded = new LocalStorageLetterStatsStore(storage).load();
    expect(loaded).toEqual(SNAPSHOT);
    expect(LetterStats.fromSnapshot(loaded).get("é")?.attempts).toBe(3);
  });

  it("replaces the previous snapshot", () => {
    const storage = memoryStorage();
    const store = new LocalStorageLetterStatsStore(storage);
    store.save(SNAPSHOT);
    store.save({ version: 1, letters: {} });
    expect(store.load()).toEqual({ version: 1, letters: {} });
  });

  it.each(["", "{", "not json", "undefined"])("loads nothing from the corrupted content %j", (content) => {
    const store = new LocalStorageLetterStatsStore(memoryStorage({ [LETTER_STATS_STORAGE_KEY]: content }));
    expect(store.load()).toBeUndefined();
  });

  it("hands over valid JSON of an unexpected shape as it is, for the domain to reject", () => {
    const store = new LocalStorageLetterStatsStore(memoryStorage({ [LETTER_STATS_STORAGE_KEY]: '{"version":7}' }));
    expect(store.load()).toEqual({ version: 7 });
    expect(LetterStats.fromSnapshot(store.load()).letters()).toEqual([]);
  });

  it("loads nothing and saves silently when the storage throws", () => {
    const store = new LocalStorageLetterStatsStore(brokenStorage);
    expect(store.load()).toBeUndefined();
    expect(() => store.save(SNAPSHOT)).not.toThrow();
  });

  it("loads nothing and saves silently without any storage", () => {
    const store = new LocalStorageLetterStatsStore(undefined);
    expect(store.load()).toBeUndefined();
    expect(() => store.save(SNAPSHOT)).not.toThrow();
  });
});
