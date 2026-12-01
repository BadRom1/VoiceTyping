export type StorageLike = Pick<Storage, "getItem" | "setItem">;

const STORAGE_KEY = "voicetyping.showNext";

/** Initial state of « afficher le mot à venir »: the URL wins, then the stored choice, then hidden. */
export function loadShowNext(storage: StorageLike | undefined, urlOverride: boolean | undefined): boolean {
  if (urlOverride !== undefined) {
    return urlOverride;
  }
  try {
    return storage?.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveShowNext(storage: StorageLike | undefined, value: boolean): void {
  try {
    storage?.setItem(STORAGE_KEY, value ? "1" : "0");
  } catch {
    // Private browsing or full storage: the choice simply lasts for this page only.
  }
}

/** `localStorage`, or undefined where the browser forbids even reading the property. */
export function browserStorage(): StorageLike | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
