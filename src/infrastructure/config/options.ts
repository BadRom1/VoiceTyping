import { DEFAULT_WORD_COUNT, isBaseLetter, isLayoutId, type LayoutId } from "../../domain";

export type SpeechMode = "synth" | "piper";

/** `dictation`: random words of the list. `learn`: the letters are unlocked level after level. */
export type AppMode = "dictation" | "learn";

/** What the page opens with when neither the URL nor a stored choice says otherwise. */
export const DEFAULT_MODE: AppMode = "dictation";
export const DEFAULT_LAYOUT: LayoutId = "azerty";

export function isAppMode(value: unknown): value is AppMode {
  return value === "learn" || value === "dictation";
}

export interface AppOptions {
  readonly speech: SpeechMode;
  readonly debug: boolean;
  /** Undefined when the URL does not say: the stored preference then applies. */
  readonly showNext: boolean | undefined;
  readonly words: number;
  /** Announce lead in milliseconds; undefined leaves the default of the pacing policy. */
  readonly lead: number | undefined;
  /** Undefined when the URL does not say: the stored preference then applies. */
  readonly mode: AppMode | undefined;
  /** Keyboard layout of the learning mode; undefined when the URL does not say, as for `mode`. */
  readonly layout: LayoutId | undefined;
  /** Whether a dictation favours the letters to work on and those not typed much yet; only `adaptive=0` turns it off. */
  readonly adaptive: boolean;
  /**
   * Letters whose words are left out, a–z and whitespace apart; undefined when the URL does not
   * say: the stored choice then applies. Whether the word list holds them is not known here.
   */
  readonly exclude: string[] | undefined;
}

/**
 * Reads the application options from a URL query string such as `?speech=synth&words=50`.
 * The Piper clips are the default voice; only `speech=synth` asks for the browser synthesizer.
 */
export function parseOptions(search: string): AppOptions {
  const params = new URLSearchParams(search);
  return {
    speech: params.get("speech") === "synth" ? "synth" : "piper",
    debug: params.get("debug") === "1",
    showNext: parseFlag(params.get("showNext")),
    words: parseWordCount(params.get("words")),
    lead: parseLead(params.get("lead")),
    mode: parseMode(params.get("mode")),
    layout: parseLayout(params.get("layout")),
    adaptive: params.get("adaptive") !== "0",
    exclude: parseExclude(params.get("exclude")),
  };
}

function parseMode(value: string | null): AppMode | undefined {
  return isAppMode(value) ? value : undefined;
}

function parseLayout(value: string | null): LayoutId | undefined {
  return isLayoutId(value) ? value : undefined;
}

function parseExclude(value: string | null): string[] | undefined {
  if (value === null) {
    return undefined;
  }
  return [...new Set(value.normalize("NFC"))].filter((letter) => !isBaseLetter(letter) && !/\s/u.test(letter));
}

function parseFlag(value: string | null): boolean | undefined {
  if (value === "1") {
    return true;
  }
  return value === "0" ? false : undefined;
}

function parseWordCount(value: string | null): number {
  if (value === null || !/^\d+$/.test(value)) {
    return DEFAULT_WORD_COUNT;
  }
  const count = Number(value);
  return Number.isSafeInteger(count) && count >= 1 ? count : DEFAULT_WORD_COUNT;
}

const MAX_LEAD_MS = 2000;

function parseLead(value: string | null): number | undefined {
  if (value === null || !/^\d+$/.test(value)) {
    return undefined;
  }
  const lead = Number(value);
  return lead <= MAX_LEAD_MS ? lead : undefined;
}
