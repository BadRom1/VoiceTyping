import { describe, expect, it } from "vitest";
import { parseClipManifest } from "./clip-manifest";

describe("parseClipManifest", () => {
  const valid = { version: 1, voice: "fr_FR-siwis-medium", clips: { été: "3f2a9c0d1e4b.opus" } };

  it("accepts a valid manifest", () => {
    expect(parseClipManifest(valid)).toEqual(valid);
  });

  it("accepts a manifest without any clip", () => {
    expect(parseClipManifest({ ...valid, clips: {} })).toEqual({ ...valid, clips: {} });
  });

  it("round-trips through JSON", () => {
    expect(parseClipManifest(JSON.parse(JSON.stringify(valid)))).toEqual(valid);
  });

  it.each([
    ["null", null],
    ["a string", "<!doctype html>"],
    ["an array", []],
    ["another version", { ...valid, version: 2 }],
    ["a missing voice", { version: 1, clips: {} }],
    ["missing clips", { version: 1, voice: "voix" }],
    ["clips as an array", { ...valid, clips: ["0001.opus"] }],
    ["a non-string file", { ...valid, clips: { été: 42 } }],
    ["a file outside the clip folder", { ...valid, clips: { été: "../secret.opus" } }],
    ["a file with a URL", { ...valid, clips: { été: "https://example.org/a.opus" } }],
    ["a clip of the former WAV format", { ...valid, clips: { été: "3f2a9c0d1e4b.wav" } }],
  ])("rejects %s", (_label, value) => {
    expect(parseClipManifest(value)).toBeUndefined();
  });
});
