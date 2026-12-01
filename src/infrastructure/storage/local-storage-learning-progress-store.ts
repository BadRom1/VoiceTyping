import type { LearningProgressPort } from "../../application";
import type { LearningProgressSnapshot } from "../../domain";

export type ProgressStorage = Pick<Storage, "getItem" | "setItem">;

/** The suffix follows the snapshot format: an incompatible format takes a new key. */
export const LEARNING_PROGRESS_STORAGE_KEY = "voicetyping.learning.v1";

/**
 * Learning levels in `localStorage` (injected). Never throws: without storage, in private
 * browsing, on a full quota or on corrupted content, nothing is loaded from it and saving to it is
 * silently dropped. What could not be written is kept in memory instead, so that the levels still
 * move for as long as the page stays open.
 */
export class LocalStorageLearningProgressStore implements LearningProgressPort {
  private readonly storage: ProgressStorage | undefined;
  /** The last snapshot the storage did not take. */
  private unsaved: LearningProgressSnapshot | undefined = undefined;

  constructor(storage: ProgressStorage | undefined) {
    this.storage = storage;
  }

  load(): unknown {
    if (this.unsaved !== undefined) {
      return this.unsaved;
    }
    try {
      const content = this.storage?.getItem(LEARNING_PROGRESS_STORAGE_KEY);
      return content === null || content === undefined ? undefined : (JSON.parse(content) as unknown);
    } catch {
      return undefined;
    }
  }

  save(snapshot: LearningProgressSnapshot): void {
    try {
      if (this.storage === undefined) {
        throw new Error("No storage");
      }
      this.storage.setItem(LEARNING_PROGRESS_STORAGE_KEY, JSON.stringify(snapshot));
      this.unsaved = undefined;
    } catch {
      this.unsaved = snapshot;
    }
  }
}
