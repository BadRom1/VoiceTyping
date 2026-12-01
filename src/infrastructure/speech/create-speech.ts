import type { ClockPort } from "../../application";
import type { SpeechMode } from "../config/options";
import { CLIP_MANIFEST_FILE, parseClipManifest, type ClipManifest } from "./clip-manifest";
import type { SpeechAdapter } from "./latency";
import { PiperClipAdapter, type AudioContextLike, type ClipResponse } from "./piper-clip-adapter";
import { SilentSpeech } from "./silent-speech";

export const CLIPS_MISSING_NOTICE =
  "Clips absents : lance `pnpm generate-clips`. Repli sur la synthèse vocale du navigateur.";
export const WEB_AUDIO_MISSING_NOTICE = "Web Audio indisponible. Repli sur la synthèse vocale du navigateur.";
export const SYNTHESIS_MISSING_NOTICE = "Synthèse vocale indisponible dans ce navigateur : ces mots restent muets.";

export interface SpeechFactoryDeps {
  /** URL of the clip folder, with its trailing slash. */
  readonly clipsUrl: string;
  /** Every word that can be dictated, to tell which ones have no clip. */
  readonly words: readonly string[];
  readonly clock: ClockPort;
  readonly fetch: (url: string) => Promise<ClipResponse & { json(): Promise<unknown> }>;
  readonly createAudioContext: () => AudioContextLike;
  /** Returns undefined when the browser has no speech synthesis. */
  readonly createSynthesisAdapter: () => SpeechAdapter | undefined;
}

export interface SpeechSetup {
  readonly adapter: SpeechAdapter;
  /** Present when the adapter benefits from knowing the words ahead of time. */
  readonly preload?: (word: string) => void;
  /** Messages to show the user when the requested speech cannot fully work. */
  readonly notices: string[];
}

/** Builds the speech adapter asked for, falling back to the speech synthesis where it cannot work. */
export async function createSpeech(mode: SpeechMode, deps: SpeechFactoryDeps): Promise<SpeechSetup> {
  const synthesis = deps.createSynthesisAdapter();
  const synthesisOnly = (...notices: string[]): SpeechSetup => ({
    adapter: synthesis ?? new SilentSpeech(),
    notices: synthesis === undefined ? [...notices, SYNTHESIS_MISSING_NOTICE] : notices,
  });

  if (mode !== "piper") {
    return synthesisOnly();
  }
  const manifest = await loadManifest(deps);
  if (manifest === undefined) {
    return synthesisOnly(CLIPS_MISSING_NOTICE);
  }
  let context: AudioContextLike;
  try {
    context = deps.createAudioContext();
  } catch {
    return synthesisOnly(WEB_AUDIO_MISSING_NOTICE);
  }
  const adapter = new PiperClipAdapter({
    context,
    fetch: deps.fetch,
    manifest,
    baseUrl: deps.clipsUrl,
    clock: deps.clock,
    fallback: synthesis ?? new SilentSpeech(),
  });
  const missing = deps.words.filter((word) => !Object.hasOwn(manifest.clips, word)).length;
  const notices: string[] = [];
  if (missing > 0) {
    const count = missing === 1 ? "1 mot" : `${missing} mots`;
    notices.push(`${count} sans clip (synthèse navigateur en repli) : relance \`pnpm generate-clips\`.`);
    if (synthesis === undefined) {
      notices.push(SYNTHESIS_MISSING_NOTICE);
    }
  }
  return { adapter, preload: (word) => void adapter.preload(word), notices };
}

async function loadManifest({ fetch, clipsUrl }: SpeechFactoryDeps): Promise<ClipManifest | undefined> {
  try {
    const response = await fetch(clipsUrl + CLIP_MANIFEST_FILE);
    return response.ok ? parseClipManifest(await response.json()) : undefined;
  } catch {
    // Missing file, network error, or the HTML fallback page a dev server answers with.
    return undefined;
  }
}
