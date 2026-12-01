import { describe, expect, it } from "vitest";
import { LearningProgress, type LearningProgressSnapshot } from "../../domain";
import {
  LEARNING_PROGRESS_STORAGE_KEY,
  LocalStorageLearningProgressStore,
  type ProgressStorage,
} from "./local-storage-learning-progress-store";

function memoryStorage(initial: Record<string, string> = {}): ProgressStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

const brokenStorage: ProgressStorage = {
  getItem() {
    throw new Error("SecurityError");
  },
  setItem() {
    throw new Error("QuotaExceededError");
  },
};

const SNAPSHOT: LearningProgressSnapshot = { version: 1, levels: { azerty: 4, ergol: 2 } };

describe("LocalStorageLearningProgressStore", () => {
  it("loads nothing from an empty storage", () => {
    expect(new LocalStorageLearningProgressStore(memoryStorage()).load()).toBeUndefined();
  });

  it("saves the snapshot as JSON under its key", () => {
    const storage = memoryStorage();
    new LocalStorageLearningProgressStore(storage).save(SNAPSHOT);
    expect(Object.keys(storage.data)).toEqual(["voicetyping.learning.v1"]);
    expect(JSON.parse(storage.data["voicetyping.learning.v1"] ?? "")).toEqual(SNAPSHOT);
  });

  it("loads back what was saved, across instances", () => {
    const storage = memoryStorage();
    new LocalStorageLearningProgressStore(storage).save(SNAPSHOT);
    expect(new LocalStorageLearningProgressStore(storage).load()).toEqual(SNAPSHOT);
  });

  it("loads nothing from content that is not JSON, without throwing", () => {
    const storage = memoryStorage({ [LEARNING_PROGRESS_STORAGE_KEY]: "{not json" });
    const store = new LocalStorageLearningProgressStore(storage);
    expect(store.load()).toBeUndefined();
    expect(LearningProgress.fromSnapshot(store.load()).levelOf("azerty")).toBe(1);
  });

  it("hands over valid JSON of any shape unchecked: the domain decides", () => {
    const storage = memoryStorage({ [LEARNING_PROGRESS_STORAGE_KEY]: '{"version":9}' });
    expect(new LocalStorageLearningProgressStore(storage).load()).toEqual({ version: 9 });
  });

  it("never throws without storage, and keeps the progress for the page", () => {
    const store = new LocalStorageLearningProgressStore(undefined);
    expect(store.load()).toBeUndefined();
    expect(() => store.save(SNAPSHOT)).not.toThrow();
    expect(store.load()).toEqual(SNAPSHOT);
  });

  it("never throws on a storage that does, and keeps the progress for the page", () => {
    const store = new LocalStorageLearningProgressStore(brokenStorage);
    expect(store.load()).toBeUndefined();
    expect(() => store.save(SNAPSHOT)).not.toThrow();
    expect(store.load()).toEqual(SNAPSHOT);
  });

  it("prefers what the page last saved when the storage refused it", () => {
    const storage = memoryStorage({ [LEARNING_PROGRESS_STORAGE_KEY]: JSON.stringify({ version: 1, levels: { azerty: 2 } }) });
    const store = new LocalStorageLearningProgressStore({
      getItem: storage.getItem,
      setItem() {
        throw new Error("QuotaExceededError");
      },
    });
    store.save(SNAPSHOT);
    expect(store.load()).toEqual(SNAPSHOT);
  });

  it("reads the storage again once a save went through", () => {
    const storage = memoryStorage();
    const store = new LocalStorageLearningProgressStore(storage);
    store.save(SNAPSHOT);
    storage.data[LEARNING_PROGRESS_STORAGE_KEY] = JSON.stringify({ version: 1, levels: { azerty: 9 } });
    expect(store.load()).toEqual({ version: 1, levels: { azerty: 9 } });
  });
});
