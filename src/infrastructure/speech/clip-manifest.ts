// Shared by the browser adapter and by scripts/generate-clips.ts, which Node runs without a build:
// keep this file free of imports and of non-erasable TypeScript syntax.

export const CLIP_MANIFEST_VERSION = 1;
export const CLIP_MANIFEST_FILE = "manifest.json";

/** Maps each word to the audio file holding it, relative to the clip folder. */
export interface ClipManifest {
  readonly version: 1;
  readonly voice: string;
  readonly clips: Readonly<Record<string, string>>;
}

/**
 * Clip files are plain ASCII names: no accent ever ends up in a URL. They are Opus audio in an Ogg
 * container; a manifest of the former WAV clips is not one this version understands.
 */
export const CLIP_FILE_NAME = /^[A-Za-z0-9_-]+\.opus$/;

/** Validates parsed JSON; returns undefined when it is not a manifest this version understands. */
export function parseClipManifest(value: unknown): ClipManifest | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const { version, voice, clips } = value as Record<string, unknown>;
  if (version !== CLIP_MANIFEST_VERSION || typeof voice !== "string") {
    return undefined;
  }
  if (typeof clips !== "object" || clips === null || Array.isArray(clips)) {
    return undefined;
  }
  const entries = Object.entries(clips);
  if (!entries.every(([, file]) => typeof file === "string" && CLIP_FILE_NAME.test(file))) {
    return undefined;
  }
  return { version: CLIP_MANIFEST_VERSION, voice, clips: Object.fromEntries(entries) as Record<string, string> };
}
