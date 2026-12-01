import type { SpeechAdapter } from "./latency";

/** Says nothing: stands in when the browser has no speech synthesis at all. */
export class SilentSpeech implements SpeechAdapter {
  readonly name = "muet";

  speak(): void {}

  onLatency(): void {}

  unlock(): void {}

  cancel(): void {}
}
