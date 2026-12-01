import { describe, expect, it } from "vitest";
import type { LatencyMeasure } from "./latency";
import {
  SpeechSynthesisAdapter,
  type SpeechSynthesisLike,
  type UtteranceEvent,
  type UtteranceLike,
  type VoiceLike,
} from "./speech-synthesis-adapter";

class FakeUtterance implements UtteranceLike {
  lang = "";
  rate = 1;
  voice: VoiceLike | null = null;
  readonly text: string;
  private readonly listeners: [UtteranceEvent, () => void][] = [];

  constructor(text: string) {
    this.text = text;
  }

  addEventListener(type: UtteranceEvent, listener: () => void): void {
    this.listeners.push([type, listener]);
  }

  emit(type: UtteranceEvent): void {
    this.listeners.filter(([name]) => name === type).forEach(([, listener]) => listener());
  }
}

class FakeSynthesis implements SpeechSynthesisLike {
  readonly spoken: FakeUtterance[] = [];
  voices: VoiceLike[] = [];
  cancelCalls = 0;
  getVoicesCalls = 0;
  private voicesChanged: (() => void) | undefined = undefined;

  speak(utterance: UtteranceLike): void {
    this.spoken.push(utterance as FakeUtterance);
  }

  cancel(): void {
    this.cancelCalls += 1;
  }

  getVoices(): VoiceLike[] {
    this.getVoicesCalls += 1;
    return this.voices;
  }

  addEventListener(_type: "voiceschanged", listener: () => void): void {
    this.voicesChanged = listener;
  }

  loadVoices(voices: VoiceLike[]): void {
    this.voices = voices;
    this.voicesChanged?.();
  }
}

function setup() {
  const synthesis = new FakeSynthesis();
  const clock = { time: 0, now: () => clock.time };
  const errors: unknown[] = [];
  const adapter = new SpeechSynthesisAdapter({
    synthesis,
    createUtterance: (text) => new FakeUtterance(text),
    clock,
    onError: (error) => errors.push(error),
  });
  const measures: LatencyMeasure[] = [];
  adapter.onLatency((measure) => measures.push(measure));
  return { synthesis, clock, adapter, measures, errors };
}

describe("SpeechSynthesisAdapter", () => {
  it("speaks the word in French", () => {
    const { synthesis, adapter } = setup();
    adapter.speak("été");
    expect(synthesis.spoken.map((utterance) => [utterance.text, utterance.lang])).toEqual([["été", "fr-FR"]]);
  });

  describe("queue", () => {
    it("never cuts the utterance in progress when speaking: the native queue is used", () => {
      const { synthesis, adapter } = setup();
      adapter.speak("un");
      synthesis.spoken[0]?.emit("start");
      adapter.speak("deux");
      expect(synthesis.spoken.map((utterance) => utterance.text)).toEqual(["un", "deux"]);
      expect(synthesis.cancelCalls).toBe(0);
    });

    it("only cancel() silences the utterance in progress and the ones waiting", () => {
      const { synthesis, adapter } = setup();
      adapter.speak("un");
      adapter.speak("deux");
      adapter.cancel();
      expect(synthesis.cancelCalls).toBe(1);
    });

    it("speaks faster the more utterances are waiting", () => {
      const { synthesis, adapter } = setup();
      adapter.speak("un");
      adapter.speak("deux");
      adapter.speak("trois");
      adapter.speak("quatre");
      expect(synthesis.spoken.map((utterance) => utterance.rate)).toEqual([1, 1.3, 1.6, 1.6]);
    });

    it("comes back to the normal rate once the queue has drained", () => {
      const { synthesis, adapter } = setup();
      adapter.speak("un");
      adapter.speak("deux");
      synthesis.spoken[0]?.emit("end");
      synthesis.spoken[1]?.emit("error");
      adapter.speak("trois");
      expect(synthesis.spoken[2]?.rate).toBe(1);
    });

    it("starts from an empty queue after cancel(), ignoring the late events of cancelled utterances", () => {
      const { synthesis, adapter, measures } = setup();
      adapter.speak("un");
      adapter.speak("deux");
      adapter.cancel();
      adapter.speak("trois");
      expect(synthesis.spoken[2]?.rate).toBe(1);

      synthesis.spoken[0]?.emit("start");
      synthesis.spoken[0]?.emit("error");
      synthesis.spoken[1]?.emit("error");
      expect(measures).toEqual([]);
      adapter.speak("quatre");
      expect(synthesis.spoken[3]?.rate).toBe(1.3);
    });
  });

  describe("voice", () => {
    it("picks a fr-FR voice when there is one", () => {
      const { synthesis, adapter } = setup();
      const french = { lang: "fr-FR" };
      synthesis.voices = [{ lang: "en-US" }, { lang: "fr-CA" }, french];
      adapter.speak("mot");
      expect(synthesis.spoken[0]?.voice).toBe(french);
    });

    it("accepts the underscore form of the language tag", () => {
      const { synthesis, adapter } = setup();
      const french = { lang: "fr_FR" };
      synthesis.voices = [{ lang: "en_US" }, french];
      adapter.speak("mot");
      expect(synthesis.spoken[0]?.voice).toBe(french);
    });

    it("falls back to any French voice", () => {
      const { synthesis, adapter } = setup();
      const canadian = { lang: "fr-CA" };
      synthesis.voices = [{ lang: "en-US" }, canadian];
      adapter.speak("mot");
      expect(synthesis.spoken[0]?.voice).toBe(canadian);
    });

    it("leaves the default voice when no French voice is installed", () => {
      const { synthesis, adapter } = setup();
      synthesis.voices = [{ lang: "en-US" }, { lang: "fra" }];
      adapter.speak("mot");
      expect(synthesis.spoken[0]?.voice).toBeNull();
      expect(synthesis.spoken[0]?.lang).toBe("fr-FR");
    });

    it("resolves the voice once, not on every word", () => {
      const { synthesis, adapter } = setup();
      synthesis.voices = [{ lang: "fr-FR" }];
      adapter.speak("un");
      adapter.speak("deux");
      adapter.speak("trois");
      expect(synthesis.getVoicesCalls).toBe(1);
    });

    it("resolves it again when the browser reports new voices", () => {
      const { synthesis, adapter } = setup();
      synthesis.voices = [{ lang: "en-US" }];
      adapter.speak("un");
      const french = { lang: "fr-FR" };
      synthesis.loadVoices([french]);
      adapter.speak("deux");
      expect(synthesis.spoken.map((utterance) => utterance.voice)).toEqual([null, french]);
      expect(synthesis.getVoicesCalls).toBe(2);
    });

    it("keeps looking while the browser has not loaded any voice yet", () => {
      const { synthesis, adapter } = setup();
      adapter.speak("un");
      const french = { lang: "fr-FR" };
      synthesis.voices = [french];
      adapter.speak("deux");
      expect(synthesis.spoken[1]?.voice).toBe(french);
    });

    it("works with a synthesis that cannot be listened to", () => {
      const synthesis = new FakeSynthesis();
      const bare: SpeechSynthesisLike = {
        speak: (utterance) => synthesis.speak(utterance),
        cancel: () => synthesis.cancel(),
        getVoices: () => [],
      };
      const adapter = new SpeechSynthesisAdapter({ synthesis: bare, createUtterance: (text) => new FakeUtterance(text), clock: { now: () => 0 } });
      adapter.speak("mot");
      expect(synthesis.spoken).toHaveLength(1);
    });
  });

  describe("latency", () => {
    it("reports the delay between speak() and the start of the utterance", () => {
      const { synthesis, clock, adapter, measures } = setup();
      clock.time = 1000;
      adapter.speak("un");
      clock.time = 1085;
      synthesis.spoken[0]?.emit("start");
      expect(measures).toEqual([{ totalMs: 85, queueMs: 0, word: "un" }]);
    });

    it("tells apart the time spent waiting for the previous utterance to end", () => {
      const { synthesis, clock, adapter, measures } = setup();
      clock.time = 1000;
      adapter.speak("un");
      clock.time = 1010;
      adapter.speak("deux");
      clock.time = 1080;
      synthesis.spoken[0]?.emit("start");
      clock.time = 1350;
      synthesis.spoken[0]?.emit("end");
      clock.time = 1400;
      synthesis.spoken[1]?.emit("start");
      expect(measures).toEqual([
        { totalMs: 80, queueMs: 0, word: "un" },
        { totalMs: 390, queueMs: 340, word: "deux" },
      ]);
    });

    it("keeps speaking when a latency listener throws", () => {
      const { synthesis, adapter, measures, errors } = setup();
      const failing = new SpeechSynthesisAdapter({
        synthesis,
        createUtterance: (text) => new FakeUtterance(text),
        clock: { now: () => 0 },
        onError: (error) => errors.push(error),
      });
      failing.onLatency(() => {
        throw new Error("boom");
      });
      failing.onLatency((measure) => measures.push(measure));
      failing.speak("mot");
      expect(() => synthesis.spoken[0]?.emit("start")).not.toThrow();
      expect(measures).toHaveLength(1);
      expect(errors).toHaveLength(1);
      expect(adapter.name).toBe("synth");
    });
  });

  it("has a name and a harmless unlock", () => {
    const { synthesis, adapter } = setup();
    expect(adapter.name).toBe("synth");
    adapter.unlock();
    expect(synthesis.spoken).toEqual([]);
  });
});
