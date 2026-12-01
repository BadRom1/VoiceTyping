export const LAYOUT_IDS = ["qwerty", "azerty", "ergol"] as const;

export type LayoutId = (typeof LAYOUT_IDS)[number];

export const KEYS_PER_ROW = 10;

/** The three letter rows of a keyboard, each from left to right. A key is the character it types. */
export interface KeyboardRows {
  readonly top: readonly string[];
  /** Where the fingers rest. */
  readonly home: readonly string[];
  readonly bottom: readonly string[];
}

export interface KeyboardLayout {
  readonly id: LayoutId;
  /** Name to display. */
  readonly name: string;
  readonly rows: KeyboardRows;
}

function row(keys: string): readonly string[] {
  const list = keys.split(" ");
  if (list.length !== KEYS_PER_ROW) {
    throw new RangeError(`A keyboard row has ${KEYS_PER_ROW} keys, got ${list.length}: "${keys}"`);
  }
  return Object.freeze(list);
}

function layout(id: LayoutId, name: string, top: string, home: string, bottom: string): KeyboardLayout {
  return Object.freeze({ id, name, rows: Object.freeze({ top: row(top), home: row(home), bottom: row(bottom) }) });
}

/**
 * The layouts that can be learnt. Keys that do not type a letter by themselves (punctuation, the
 * ★ dead key of Ergo-L) are kept in their place: the position of a key in its row is what tells
 * which finger types it.
 */
export const KEYBOARD_LAYOUTS: Readonly<Record<LayoutId, KeyboardLayout>> = Object.freeze({
  qwerty: layout("qwerty", "QWERTY", "q w e r t y u i o p", "a s d f g h j k l ;", "z x c v b n m , . /"),
  azerty: layout("azerty", "AZERTY", "a z e r t y u i o p", "q s d f g h j k l m", "w x c v b n , ; : !"),
  // Ergo-L 1.0.0, base layer of keymaps/fr/ergol.toml (? : ; are on its shift layer).
  ergol: layout("ergol", "Ergo-L", "q c o p w j m d ★ y", "a s e n f l r t i u", "z x - v b . h g , k"),
});

/** Whether the key types one of the 26 unaccented lowercase letters. */
export function isBaseLetter(key: string): boolean {
  return /^[a-z]$/.test(key);
}

export function isLayoutId(value: unknown): value is LayoutId {
  return typeof value === "string" && (LAYOUT_IDS as readonly string[]).includes(value);
}
