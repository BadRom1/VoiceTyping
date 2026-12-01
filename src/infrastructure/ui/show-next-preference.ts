import { readStored, writeStored, type StorageLike } from "./safe-storage";

const STORAGE_KEY = "voicetyping.showNext";

/** Initial state of « afficher le mot à venir »: the URL wins, then the stored choice, then hidden. */
export function loadShowNext(storage: StorageLike | undefined, urlOverride: boolean | undefined): boolean {
  return urlOverride ?? readStored(storage, STORAGE_KEY) === "1";
}

export function saveShowNext(storage: StorageLike | undefined, value: boolean): void {
  writeStored(storage, STORAGE_KEY, value ? "1" : "0");
}
