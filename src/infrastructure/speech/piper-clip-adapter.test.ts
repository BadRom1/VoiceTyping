import { describe, expect, it } from "vitest";
import type { ClipManifest } from "./clip-manifest";
import type { LatencyListener, LatencyMeasure, SpeechAdapter } from "./latency";
import {
  PiperClipAdapter,
  type AudioBufferLike,
  type AudioContextLike,
  type BufferSourceLike,
  type FetchLike,
} from "./piper-clip-adapter";

const SAMPLE_RATE = 1000;

class FakeSource implements BufferSourceLike {
  buffer: AudioBufferLike | null = null;
  readonly playbackRate = { value: 1 };
  connectedTo: unknown = undefined;
  started: { when?: number; offset?: number; duration?: number } | undefined = undefined;
  stopped = false;
  failOnStart = false;
  private ended: (() => void) | undefined = undefined;

  connect(destination: unknown): void {
    this.connectedTo = destination;
  }

  start(when?: number, offset?: number, duration?: number): void {
    if (this.failOnStart) {
      throw new Error("InvalidStateError");
    }
    this.started = { when, offset, duration };
  }

  stop(): void {
    this.stopped = true;
  }

  addEventListener(_type: "ended", listener: () => void): void {
    this.ended = listener;
  }

  end(): void {
    this.ended?.();
  }
}

/** Decodes the bytes of a Float32Array back into samples, at 1000 samples per second. */
class FakeAudioContext implements AudioContextLike {
  currentTime = 0;
  state = "running";
  baseLatency: number | undefined = undefined;
  outputLatency: number | undefined = undefined;
  readonly destination = { node: "destination" };
  readonly sources: FakeSource[] = [];
  resumeCalls = 0;
  decodeCalls = 0;
  failNextStart = false;
  /** When set, `resume()` only completes once this is called. */
  finishResume: (() => void) | undefined = undefined;
  manualResume = false;

  resume(): Promise<void> {
    this.resumeCalls += 1;
    if (!this.manualResume) {
      this.state = "running";
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.finishResume = () => {
        this.state = "running";
        resolve();
      };
    });
  }

  decodeAudioData(data: ArrayBuffer): Promise<AudioBufferLike> {
    this.decodeCalls += 1;
    if (data.byteLength === 0) {
      return Promise.reject(new Error("Unable to decode audio data"));
    }
    const samples = new Float32Array(data);
    return Promise.resolve({
      duration: samples.length / SAMPLE_RATE,
      sampleRate: SAMPLE_RATE,
      getChannelData: () => samples,
    });
  }

  createBufferSource(): FakeSource {
    const source = new FakeSource();
    source.failOnStart = this.failNextStart;
    this.failNextStart = false;
    this.sources.push(source);
    return source;
  }
}

class FakeFallback implements SpeechAdapter {
  readonly name = "synth";
  readonly spoken: string[] = [];
  readonly listeners: LatencyListener[] = [];
  cancelCalls = 0;
  unlockCalls = 0;

  speak(word: string): void {
    this.spoken.push(word);
  }

  onLatency(listener: LatencyListener): void {
    this.listeners.push(listener);
  }

  unlock(): void {
    this.unlockCalls += 1;
  }

  cancel(): void {
    this.cancelCalls += 1;
  }
}

interface PendingFetch {
  readonly url: string;
  respond(samples: Float32Array, status?: number): void;
  fail(): void;
}

function fakeFetch(): { fetch: FetchLike; requests: PendingFetch[] } {
  const requests: PendingFetch[] = [];
  const fetch: FetchLike = (url) =>
    new Promise((resolve, reject) => {
      requests.push({
        url,
        respond: (samples, status = 200) =>
          resolve({
            ok: status >= 200 && status < 300,
            status,
            arrayBuffer: () => Promise.resolve(samples.buffer.slice(0) as ArrayBuffer),
          }),
        fail: () => reject(new TypeError("Failed to fetch")),
      });
    });
  return { fetch, requests };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
/** A clip of the given length, loud from the first to the last sample. */
const loud = (seconds: number) => new Float32Array(Math.round(seconds * SAMPLE_RATE)).fill(0.5);

const MANIFEST: ClipManifest = {
  version: 1,
  voice: "fr_FR-siwis-medium",
  clips: { été: "aaaaaaaaaaaa.opus", cœur: "bbbbbbbbbbbb.opus", mot: "cccccccccccc.opus" },
};
const URL_OF = { été: "/clips/aaaaaaaaaaaa.opus", cœur: "/clips/bbbbbbbbbbbb.opus", mot: "/clips/cccccccccccc.opus" };

function setup() {
  const context = new FakeAudioContext();
  const { fetch, requests } = fakeFetch();
  const fallback = new FakeFallback();
  const warnings: string[] = [];
  const errors: unknown[] = [];
  const clock = { time: 0, now: () => clock.time };
  const adapter = new PiperClipAdapter({
    context,
    fetch,
    manifest: MANIFEST,
    baseUrl: "/clips/",
    clock,
    fallback,
    warn: (message) => warnings.push(message),
    onError: (error) => errors.push(error),
  });
  const measures: LatencyMeasure[] = [];
  adapter.onLatency((measure) => measures.push(measure));
  const request = (word: keyof typeof URL_OF) => requests.findLast((pending) => pending.url === URL_OF[word]);
  /** Preloads a word and serves its clip. */
  const ready = async (word: keyof typeof URL_OF, samples: Float32Array | number) => {
    void adapter.preload(word);
    request(word)?.respond(typeof samples === "number" ? loud(samples) : samples);
    await flush();
  };
  const starts = () => context.sources.map((source) => source.started?.when);
  return { context, requests, request, fallback, warnings, errors, clock, adapter, measures, ready, starts };
}

describe("PiperClipAdapter", () => {
  describe("preload", () => {
    it("fetches the file listed in the manifest and decodes it", async () => {
      const { adapter, context, requests } = setup();
      const loading = adapter.preload("été");
      expect(requests.map((request) => request.url)).toEqual(["/clips/aaaaaaaaaaaa.opus"]);
      requests[0]?.respond(loud(0.5));
      expect(await loading).toBe(true);
      expect(context.decodeCalls).toBe(1);
    });

    it("loads each word only once", async () => {
      const { adapter, context, requests, ready } = setup();
      await ready("été", 0.5);
      void adapter.preload("été");
      void adapter.preload("été");
      await flush();
      expect(requests).toHaveLength(1);
      expect(context.decodeCalls).toBe(1);
    });

    it("does not start any sound", async () => {
      const { context, ready } = setup();
      await ready("été", 0.5);
      expect(context.sources).toEqual([]);
    });
  });

  describe("speak", () => {
    it("plays a preloaded clip at once", async () => {
      const { adapter, context, ready } = setup();
      await ready("été", 0.5);
      context.currentTime = 3;
      adapter.speak("été");
      expect(context.sources).toHaveLength(1);
      const source = context.sources[0];
      expect(source?.buffer?.duration).toBe(0.5);
      expect(source?.connectedTo).toBe(context.destination);
      expect(source?.started).toEqual({ when: 3, offset: 0, duration: 0.5 });
      expect(source?.playbackRate.value).toBe(1);
    });

    it("waits for the clip when it is not loaded yet", async () => {
      const { adapter, context, requests, starts } = setup();
      context.currentTime = 1;
      adapter.speak("été");
      await flush();
      expect(context.sources).toEqual([]);

      context.currentTime = 1.25;
      requests[0]?.respond(loud(0.5));
      await flush();
      expect(starts()).toEqual([1.25]);
    });

    it("plays without delay once the previous clip is over", async () => {
      const { adapter, context, ready, starts } = setup();
      await ready("été", 0.5);
      context.currentTime = 2;
      adapter.speak("été");
      context.currentTime = 10;
      adapter.speak("été");
      expect(starts()).toEqual([2, 10]);
      expect(context.sources[1]?.playbackRate.value).toBe(1);
    });

    it("keeps the order when a ready clip follows one that is still loading", async () => {
      const { adapter, context, request, ready } = setup();
      await ready("cœur", 0.25);
      adapter.speak("été");
      adapter.speak("cœur");
      await flush();
      expect(context.sources).toEqual([]);

      request("été")?.respond(loud(0.5));
      await flush();
      expect(context.sources.map((source) => source.buffer?.duration)).toEqual([0.5, 0.25]);
      expect(context.sources[1]?.started?.when).toBe(0.5);
    });

    it("never stops the clip in progress", async () => {
      const { adapter, context, ready } = setup();
      await ready("été", 0.5);
      adapter.speak("été");
      adapter.speak("été");
      expect(context.sources.map((source) => source.stopped)).toEqual([false, false]);
    });

    it("waits for the audio context to resume before scheduling", async () => {
      const { adapter, context, ready, starts } = setup();
      await ready("été", 0.5);
      context.state = "suspended";
      context.manualResume = true;
      adapter.speak("été");
      await flush();
      expect(context.sources).toEqual([]);
      context.finishResume?.();
      await flush();
      expect(starts()).toEqual([0]);
    });
  });

  describe("silence trimming", () => {
    it("skips the leading and trailing silence of a clip, keeping a 10 ms margin", async () => {
      const { adapter, context, ready } = setup();
      const clip = new Float32Array(1000);
      clip.fill(0.5, 200, 500);
      await ready("été", clip);
      adapter.speak("été");
      const started = context.sources[0]?.started;
      expect(started?.offset).toBeCloseTo(0.19);
      expect(started?.duration).toBeCloseTo(0.32);
    });

    it("queues the next clip after the trimmed duration, not the full one", async () => {
      const { adapter, context, ready } = setup();
      const clip = new Float32Array(1000);
      clip.fill(0.5, 200, 500);
      await ready("été", clip);
      context.currentTime = 5;
      adapter.speak("été");
      adapter.speak("été");
      expect(context.sources[1]?.started?.when).toBeCloseTo(5.32);
    });

    it("plays an entirely silent clip whole", async () => {
      const { adapter, context, ready } = setup();
      await ready("été", new Float32Array(400));
      adapter.speak("été");
      expect(context.sources[0]?.started).toEqual({ when: 0, offset: 0, duration: 0.4 });
    });
  });

  describe("catching up", () => {
    it("plays a queued clip faster, the more it is late", async () => {
      const { adapter, context, ready } = setup();
      await ready("été", 0.3);
      adapter.speak("été");
      adapter.speak("été");
      adapter.speak("été");
      adapter.speak("été");
      const rates = context.sources.map((source) => source.playbackRate.value);
      expect(rates[0]).toBe(1);
      expect(rates[1]).toBeCloseTo(1.3);
      // 0.3 s behind, plus 0.3 / 1.3 s for the second clip.
      expect(rates[2]).toBeCloseTo(1 + (0.6 * (0.3 + 0.3 / 1.3)) / 0.6);
      expect(rates[3]).toBe(1.6);
    });

    it("shortens the planned duration of a clip played faster", async () => {
      const { adapter, context, ready, starts } = setup();
      await ready("été", 0.3);
      adapter.speak("été");
      adapter.speak("été");
      adapter.speak("été");
      expect(starts()[1]).toBeCloseTo(0.3);
      expect(starts()[2]).toBeCloseTo(0.3 + 0.3 / 1.3);
      // The buffer portion to play is unchanged: only its playback is faster.
      expect(context.sources[1]?.started?.duration).toBeCloseTo(0.3);
    });
  });

  describe("cancel", () => {
    it("stops the clips playing or scheduled", async () => {
      const { adapter, context, ready } = setup();
      await ready("été", 0.5);
      adapter.speak("été");
      adapter.speak("été");
      adapter.cancel();
      expect(context.sources.map((source) => source.stopped)).toEqual([true, true]);
    });

    it("does not stop again a clip that has ended", async () => {
      const { adapter, context, ready } = setup();
      await ready("été", 0.5);
      adapter.speak("été");
      context.sources[0]?.end();
      adapter.cancel();
      expect(context.sources[0]?.stopped).toBe(false);
    });

    it("drops the words waiting for their clip", async () => {
      const { adapter, context, request, fallback } = setup();
      adapter.speak("été");
      adapter.speak("inconnu");
      adapter.cancel();
      request("été")?.respond(loud(0.5));
      await flush();
      expect(context.sources).toEqual([]);
      expect(fallback.spoken).toEqual([]);
    });

    it("lets the next word start at once, at normal speed", async () => {
      const { adapter, context, ready } = setup();
      await ready("été", 0.5);
      context.currentTime = 2;
      adapter.speak("été");
      adapter.speak("été");
      adapter.cancel();
      context.currentTime = 2.1;
      adapter.speak("été");
      expect(context.sources[2]?.started?.when).toBe(2.1);
      expect(context.sources[2]?.playbackRate.value).toBe(1);
    });

    it("plays a word spoken right after a cancel that interrupted a loading queue", async () => {
      const { adapter, context, request, ready } = setup();
      await ready("cœur", 0.25);
      adapter.speak("été");
      adapter.cancel();
      adapter.speak("cœur");
      expect(context.sources.map((source) => source.buffer?.duration)).toEqual([0.25]);
      request("été")?.respond(loud(0.5));
      await flush();
      expect(context.sources).toHaveLength(1);
      adapter.speak("cœur");
      expect(context.sources).toHaveLength(2);
    });

    it("also cancels the fallback", () => {
      const { adapter, fallback } = setup();
      adapter.cancel();
      expect(fallback.cancelCalls).toBe(1);
    });
  });

  describe("latency", () => {
    it("is zero for a ready clip on an idle queue", async () => {
      const { adapter, measures, ready } = setup();
      await ready("été", 0.5);
      adapter.speak("été");
      expect(measures).toEqual([{ totalMs: 0, queueMs: 0, word: "été" }]);
    });

    it("counts the real time waited for the clip to load", async () => {
      const { adapter, clock, request, measures } = setup();
      clock.time = 1000;
      adapter.speak("été");
      await flush();
      clock.time = 1180;
      request("été")?.respond(loud(0.5));
      await flush();
      expect(measures).toEqual([{ totalMs: 180, queueMs: 0, word: "été" }]);
    });

    it("counts the time waited for the audio context to resume, even though its own clock is frozen", async () => {
      const { adapter, context, clock, measures, ready } = setup();
      await ready("été", 0.5);
      context.state = "suspended";
      context.manualResume = true;
      clock.time = 500;
      adapter.speak("été");
      await flush();
      clock.time = 740;
      context.finishResume?.();
      await flush();
      expect(measures).toEqual([{ totalMs: 240, queueMs: 0, word: "été" }]);
    });

    it("tells apart the time spent behind the previous clip", async () => {
      const { adapter, context, measures, ready } = setup();
      await ready("été", 0.5);
      context.currentTime = 4;
      adapter.speak("été");
      context.currentTime = 4.125;
      adapter.speak("été");
      expect(measures.map(({ totalMs, queueMs }) => [totalMs, queueMs])).toEqual([
        [0, 0],
        [375, 375],
      ]);
    });

    it("adds the output latency reported by the browser", async () => {
      const { adapter, context, measures, ready } = setup();
      await ready("été", 0.5);
      context.baseLatency = 0.005;
      context.outputLatency = 0.02;
      adapter.speak("été");
      expect(measures[0]?.totalMs).toBeCloseTo(20);
      expect(measures[0]?.queueMs).toBe(0);
    });

    it("uses the base latency when the output latency is unknown or zero", async () => {
      const { adapter, context, measures, ready } = setup();
      await ready("été", 0.5);
      context.baseLatency = 0.005;
      context.outputLatency = 0;
      adapter.speak("été");
      context.currentTime = 10;
      context.outputLatency = undefined;
      adapter.speak("été");
      expect(measures.map((measure) => Math.round(measure.totalMs))).toEqual([5, 5]);
    });

    it("keeps playing when a latency listener throws", async () => {
      const { adapter, context, errors, measures, ready, request } = setup();
      const boom = new Error("boom");
      adapter.onLatency(() => {
        throw boom;
      });
      await ready("cœur", 0.25);
      adapter.speak("été");
      adapter.speak("cœur");
      adapter.speak("cœur");
      request("été")?.respond(loud(0.5));
      await flush();
      expect(context.sources).toHaveLength(3);
      expect(measures).toHaveLength(3);
      expect(errors).toEqual([boom, boom, boom]);
      adapter.speak("cœur");
      expect(context.sources).toHaveLength(4);
    });

    it("also reports the latency of the words spoken by the fallback", () => {
      const { fallback, measures } = setup();
      fallback.listeners.forEach((listener) => listener({ totalMs: 90, queueMs: 0, word: "inconnu" }));
      expect(measures).toEqual([{ totalMs: 90, queueMs: 0, word: "inconnu" }]);
    });
  });

  describe("fallback, word by word", () => {
    it("speaks a word missing from the manifest with the fallback, and warns once", async () => {
      const { adapter, context, requests, fallback, warnings } = setup();
      adapter.speak("inconnu");
      adapter.speak("inconnu");
      expect(await adapter.preload("inconnu")).toBe(false);
      expect(requests).toEqual([]);
      expect(context.sources).toEqual([]);
      expect(fallback.spoken).toEqual(["inconnu", "inconnu"]);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain("inconnu");
    });

    it("does not mistake an inherited property for a clip", async () => {
      const { adapter, requests, fallback } = setup();
      adapter.speak("constructor");
      expect(requests).toEqual([]);
      expect(fallback.spoken).toEqual(["constructor"]);
    });

    it("speaks with the fallback when the clip cannot be fetched", async () => {
      const { adapter, context, request, fallback, warnings } = setup();
      adapter.speak("été");
      request("été")?.fail();
      await flush();
      expect(context.sources).toEqual([]);
      expect(fallback.spoken).toEqual(["été"]);
      expect(warnings).toHaveLength(1);
    });

    it("speaks with the fallback on an HTTP error or an undecodable clip", async () => {
      const { adapter, request, fallback, warnings } = setup();
      adapter.speak("été");
      request("été")?.respond(loud(0.5), 404);
      await flush();
      adapter.speak("cœur");
      request("cœur")?.respond(new Float32Array(0));
      await flush();
      expect(fallback.spoken).toEqual(["été", "cœur"]);
      expect(warnings[0]).toContain("404");
    });

    it("speaks with the fallback when the clip cannot be started", async () => {
      const { adapter, context, fallback, ready } = setup();
      await ready("été", 0.5);
      context.failNextStart = true;
      adapter.speak("été");
      expect(fallback.spoken).toEqual(["été"]);
      adapter.speak("été");
      expect(context.sources[1]?.started?.when).toBe(0);
    });

    it("keeps the order between clips and fallback words, and keeps playing afterwards", async () => {
      const { adapter, context, request, fallback, ready } = setup();
      await ready("cœur", 0.25);
      adapter.speak("été");
      adapter.speak("inconnu");
      adapter.speak("cœur");
      expect(fallback.spoken).toEqual([]);
      request("été")?.fail();
      await flush();
      expect(fallback.spoken).toEqual(["été", "inconnu"]);
      expect(context.sources.map((source) => source.buffer?.duration)).toEqual([0.25]);
    });

    it("retries a failed clip the next time the word comes", async () => {
      const { adapter, context, requests, request, fallback, warnings } = setup();
      const first = adapter.preload("été");
      request("été")?.fail();
      expect(await first).toBe(false);

      const second = adapter.preload("été");
      expect(requests).toHaveLength(2);
      request("été")?.respond(loud(0.5));
      expect(await second).toBe(true);
      adapter.speak("été");
      expect(context.sources).toHaveLength(1);
      expect(fallback.spoken).toEqual([]);
      expect(warnings).toHaveLength(1);
    });
  });

  describe("unlock", () => {
    it("resumes the audio context and unlocks the fallback", () => {
      const { adapter, context, fallback } = setup();
      context.state = "suspended";
      adapter.unlock();
      expect(context.resumeCalls).toBe(1);
      expect(fallback.unlockCalls).toBe(1);
    });

    it("does not resume a context that is already running", () => {
      const { adapter, context } = setup();
      adapter.unlock();
      expect(context.resumeCalls).toBe(0);
    });
  });

  it("is named after its voice", () => {
    expect(setup().adapter.name).toBe("piper (fr_FR-siwis-medium)");
  });
});
