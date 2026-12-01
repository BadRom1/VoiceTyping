import { DEFAULT_WORD_COUNT } from "../../domain";

export type SpeechMode = "synth" | "piper";

export interface AppOptions {
  readonly speech: SpeechMode;
  readonly debug: boolean;
  /** Undefined when the URL does not say: the stored preference then applies. */
  readonly showNext: boolean | undefined;
  readonly words: number;
  /** Announce lead in milliseconds; undefined leaves the default of the pacing policy. */
  readonly lead: number | undefined;
}

/** Reads the application options from a URL query string such as `?speech=piper&words=50`. */
export function parseOptions(search: string): AppOptions {
  const params = new URLSearchParams(search);
  return {
    speech: params.get("speech") === "piper" ? "piper" : "synth",
    debug: params.get("debug") === "1",
    showNext: parseFlag(params.get("showNext")),
    words: parseWordCount(params.get("words")),
    lead: parseLead(params.get("lead")),
  };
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
