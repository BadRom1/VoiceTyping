import { isLayoutId, type LayoutId } from "../../domain";
import { DEFAULT_LAYOUT, DEFAULT_MODE, isAppMode, type AppMode } from "../config/options";
import { readStored, writeStored, type StorageLike } from "./safe-storage";

const MODE_KEY = "voicetyping.mode";
const LAYOUT_KEY = "voicetyping.layout";

/** Initial mode: the URL wins, then the stored choice, then the default. */
export function loadMode(storage: StorageLike | undefined, urlOverride: AppMode | undefined): AppMode {
  if (urlOverride !== undefined) {
    return urlOverride;
  }
  const stored = readStored(storage, MODE_KEY);
  return isAppMode(stored) ? stored : DEFAULT_MODE;
}

export function saveMode(storage: StorageLike | undefined, mode: AppMode): void {
  writeStored(storage, MODE_KEY, mode);
}

/** Initial layout of the learning mode: the URL wins, then the stored choice, then the default. */
export function loadLayout(storage: StorageLike | undefined, urlOverride: LayoutId | undefined): LayoutId {
  if (urlOverride !== undefined) {
    return urlOverride;
  }
  const stored = readStored(storage, LAYOUT_KEY);
  return isLayoutId(stored) ? stored : DEFAULT_LAYOUT;
}

export function saveLayout(storage: StorageLike | undefined, layout: LayoutId): void {
  writeStored(storage, LAYOUT_KEY, layout);
}
