export type StorageLike = Pick<Storage, "getItem" | "setItem">;

/** The stored value, or null when there is none or the storage cannot be read. */
export function readStored(storage: StorageLike | undefined, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writeStored(storage: StorageLike | undefined, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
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
