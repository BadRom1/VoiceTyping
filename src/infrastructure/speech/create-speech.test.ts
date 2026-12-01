import { describe, expect, it } from "vitest";
import {
  CLIPS_MISSING_NOTICE,
  SYNTHESIS_MISSING_NOTICE,
  WEB_AUDIO_MISSING_NOTICE,
  createSpeech,
  type SpeechFactoryDeps,
} from "./create-speech";
import type { SpeechAdapter } from "./latency";
import { PiperClipAdapter, type AudioContextLike } from "./piper-clip-adapter";
import { SilentSpeech } from "./silent-speech";

function fakeSynthesis(): SpeechAdapter & { spoken: string[] } {
  return { name: "synth", spoken: [], speak(word) { this.spoken.push(word); }, onLatency() {}, unlock() {}, cancel() {} };
}

const audioContext: AudioContextLike = {
  currentTime: 0,
  state: "running",
  destination: {},
  resume: () => Promise.resolve(),
  decodeAudioData: () => Promise.resolve({ duration: 1, sampleRate: 10, getChannelData: () => new Float32Array(10).fill(1) }),
  createBufferSource: () => ({ buffer: null, playbackRate: { value: 1 }, connect() {}, start() {}, stop() {}, addEventListener() {} }),
};

type Served = { status: number; body: string } | "network-error";

function setup(served: Record<string, Served>, overrides: Partial<SpeechFactoryDeps> = {}) {
  const requested: string[] = [];
  const synthesis = fakeSynthesis();
  let contexts = 0;
  const deps: SpeechFactoryDeps = {
    clipsUrl: "/clips/",
    words: ["été", "cœur"],
    clock: { now: () => 0 },
    createSynthesisAdapter: () => synthesis,
    createAudioContext: () => {
      contexts += 1;
      return audioContext;
    },
    fetch: (url) => {
      requested.push(url);
      const entry = served[url] ?? { status: 404, body: "Not found" };
      if (entry === "network-error") {
        return Promise.reject(new TypeError("Failed to fetch"));
      }
      return Promise.resolve({
        ok: entry.status === 200,
        status: entry.status,
        json: () => Promise.resolve().then(() => JSON.parse(entry.body) as unknown),
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
      });
    },
    ...overrides,
  };
  return { deps, requested, synthesis, contexts: () => contexts };
}

const manifest = (clips: Record<string, string>): Served => ({
  status: 200,
  body: JSON.stringify({ version: 1, voice: "fr_FR-siwis-medium", clips }),
});
const FULL = manifest({ été: "aaaaaaaaaaaa.opus", cœur: "bbbbbbbbbbbb.opus" });

describe("createSpeech", () => {
  describe("speech=synth", () => {
    it("uses the speech synthesis, without touching the clips", async () => {
      const { deps, requested, synthesis, contexts } = setup({});
      const speech = await createSpeech("synth", deps);
      expect(speech.adapter).toBe(synthesis);
      expect(speech.preload).toBeUndefined();
      expect(speech.notices).toEqual([]);
      expect(requested).toEqual([]);
      expect(contexts()).toBe(0);
    });

    it("stays silent, with a notice, when the browser has no speech synthesis", async () => {
      const { deps } = setup({}, { createSynthesisAdapter: () => undefined });
      const speech = await createSpeech("synth", deps);
      expect(speech.adapter).toBeInstanceOf(SilentSpeech);
      expect(() => speech.adapter.speak("mot")).not.toThrow();
      expect(speech.notices).toEqual([SYNTHESIS_MISSING_NOTICE]);
    });
  });

  describe("speech=piper", () => {
    it("plays the Piper clips when the manifest covers every word", async () => {
      const { deps, requested } = setup({ "/clips/manifest.json": FULL });
      const speech = await createSpeech("piper", deps);
      expect(speech.adapter).toBeInstanceOf(PiperClipAdapter);
      expect(speech.adapter.name).toBe("piper (fr_FR-siwis-medium)");
      expect(speech.notices).toEqual([]);

      speech.preload?.("été");
      expect(requested).toEqual(["/clips/manifest.json", "/clips/aaaaaaaaaaaa.opus"]);
    });

    it("tells how many words have no clip, and speaks those with the synthesis", async () => {
      const { deps, synthesis } = setup({ "/clips/manifest.json": manifest({ été: "aaaaaaaaaaaa.opus" }) });
      const speech = await createSpeech("piper", { ...deps, words: ["été", "cœur", "mot"] });
      expect(speech.adapter).toBeInstanceOf(PiperClipAdapter);
      expect(speech.notices).toEqual(["2 mots sans clip (synthèse navigateur en repli) : relance `pnpm generate-clips`."]);
      speech.adapter.speak("cœur");
      expect(synthesis.spoken).toEqual(["cœur"]);
    });

    it("counts a single missing clip in the singular", async () => {
      const { deps } = setup({ "/clips/manifest.json": manifest({ été: "aaaaaaaaaaaa.opus" }) });
      const speech = await createSpeech("piper", deps);
      expect(speech.notices).toEqual(["1 mot sans clip (synthèse navigateur en repli) : relance `pnpm generate-clips`."]);
    });

    it("handles an empty manifest the same way", async () => {
      const { deps, synthesis } = setup({ "/clips/manifest.json": manifest({}) });
      const speech = await createSpeech("piper", deps);
      expect(speech.notices[0]).toContain("2 mots sans clip");
      speech.adapter.speak("été");
      expect(synthesis.spoken).toEqual(["été"]);
    });

    it("does not count as a clip a word named like an inherited property", async () => {
      const { deps } = setup({ "/clips/manifest.json": FULL });
      const speech = await createSpeech("piper", { ...deps, words: ["été", "cœur", "constructor"] });
      expect(speech.notices[0]).toContain("1 mot sans clip");
    });

    it.each<[string, Served]>([
      ["is missing", { status: 404, body: "Not found" }],
      ["is replaced by the HTML fallback page of the dev server", { status: 200, body: "<!doctype html><html></html>" }],
      ["is not a manifest", { status: 200, body: `{"version": 2}` }],
      ["cannot be fetched", "network-error"],
    ])("falls back to the speech synthesis, with a notice, when the manifest %s", async (_label, served) => {
      const { deps, synthesis, contexts } = setup({ "/clips/manifest.json": served });
      const speech = await createSpeech("piper", deps);
      expect(speech.adapter).toBe(synthesis);
      expect(speech.preload).toBeUndefined();
      expect(speech.notices).toEqual([CLIPS_MISSING_NOTICE]);
      expect(CLIPS_MISSING_NOTICE).toContain("pnpm generate-clips");
      expect(contexts()).toBe(0);
    });

    it("falls back when Web Audio is unavailable", async () => {
      const { deps, synthesis } = setup(
        { "/clips/manifest.json": FULL },
        {
          createAudioContext: () => {
            throw new Error("AudioContext is not defined");
          },
        },
      );
      const speech = await createSpeech("piper", deps);
      expect(speech.adapter).toBe(synthesis);
      expect(speech.notices).toEqual([WEB_AUDIO_MISSING_NOTICE]);
    });

    it("plays the clips without the synthesis, silently for the words that have none", async () => {
      const { deps } = setup({ "/clips/manifest.json": manifest({ été: "aaaaaaaaaaaa.opus" }) }, { createSynthesisAdapter: () => undefined });
      const speech = await createSpeech("piper", deps);
      expect(speech.adapter).toBeInstanceOf(PiperClipAdapter);
      expect(() => speech.adapter.speak("cœur")).not.toThrow();
      expect(speech.notices).toEqual([
        "1 mot sans clip (synthèse navigateur en repli) : relance `pnpm generate-clips`.",
        SYNTHESIS_MISSING_NOTICE,
      ]);
    });

    it("says nothing about the missing synthesis when every word has its clip", async () => {
      const { deps } = setup({ "/clips/manifest.json": FULL }, { createSynthesisAdapter: () => undefined });
      expect((await createSpeech("piper", deps)).notices).toEqual([]);
    });
  });
});
