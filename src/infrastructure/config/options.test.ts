import { describe, expect, it } from "vitest";
import { parseOptions } from "./options";

describe("parseOptions", () => {
  it("returns the defaults for an empty query string", () => {
    expect(parseOptions("")).toEqual({
      speech: "piper",
      debug: false,
      showNext: undefined,
      words: 30,
      lead: undefined,
      mode: undefined,
      layout: undefined,
      adaptive: true,
      exclude: undefined,
    });
  });

  it("reads every parameter", () => {
    expect(parseOptions("?speech=synth&debug=1&showNext=1&words=50&lead=300&mode=learn&layout=ergol&adaptive=0&exclude=%C5%93%C3%AF")).toEqual({
      speech: "synth",
      debug: true,
      showNext: true,
      words: 50,
      lead: 300,
      mode: "learn",
      layout: "ergol",
      adaptive: false,
      exclude: ["œ", "ï"],
    });
  });

  describe("exclude", () => {
    it("is undefined when the URL does not say: the stored choice then applies", () => {
      expect(parseOptions("?words=5").exclude).toBeUndefined();
    });

    it("is empty for an empty value: no letter is excluded", () => {
      expect(parseOptions("?exclude=").exclude).toEqual([]);
    });

    it("reads each letter once, in NFC", () => {
      expect(parseOptions("?exclude=œïœ").exclude).toEqual(["œ", "ï"]);
      expect(parseOptions(`?exclude=${encodeURIComponent("e\u0301")}`).exclude).toEqual(["é"]);
    });

    it("ignores the base letters a–z and whitespace: only the other letters may be excluded", () => {
      expect(parseOptions("?exclude=eœ z,ï").exclude).toEqual(["œ", ",", "ï"]);
      expect(parseOptions("?exclude=abc").exclude).toEqual([]);
    });
  });

  it("turns the adaptive draw off only with adaptive=0", () => {
    expect(parseOptions("?adaptive=0").adaptive).toBe(false);
    expect(parseOptions("?adaptive=1").adaptive).toBe(true);
    expect(parseOptions("?adaptive=").adaptive).toBe(true);
    expect(parseOptions("?adaptive=false").adaptive).toBe(true);
    expect(parseOptions("?adaptive=00").adaptive).toBe(true);
  });

  it("accepts a query string without the leading question mark", () => {
    expect(parseOptions("speech=synth").speech).toBe("synth");
  });

  it("plays the Piper clips with speech=piper", () => {
    expect(parseOptions("?speech=piper").speech).toBe("piper");
  });

  it.each(["", "espeak", "SYNTH", "synth "])("falls back to the Piper clips for speech=%j", (value) => {
    expect(parseOptions(`?speech=${encodeURIComponent(value)}`).speech).toBe("piper");
  });

  it("enables debug only with debug=1", () => {
    expect(parseOptions("?debug=1").debug).toBe(true);
    expect(parseOptions("?debug=0").debug).toBe(false);
    expect(parseOptions("?debug=true").debug).toBe(false);
    expect(parseOptions("?debug").debug).toBe(false);
  });

  it("reads showNext as on, off or unset", () => {
    expect(parseOptions("?showNext=1").showNext).toBe(true);
    expect(parseOptions("?showNext=0").showNext).toBe(false);
    expect(parseOptions("?showNext=yes").showNext).toBeUndefined();
    expect(parseOptions("?other=1").showNext).toBeUndefined();
  });

  it.each([
    ["1", 1],
    ["5", 5],
    ["0100", 100],
  ])("reads words=%s", (value, expected) => {
    expect(parseOptions(`?words=${value}`).words).toBe(expected);
  });

  it.each(["0", "-3", "2.5", "abc", "", "1e3", "12abc", " 7", "99999999999999999999"])(
    "falls back to 30 words for words=%j",
    (value) => {
      expect(parseOptions(`?words=${encodeURIComponent(value)}`).words).toBe(30);
    },
  );

  it.each([
    ["0", 0],
    ["450", 450],
    ["2000", 2000],
    ["0600", 600],
  ])("reads lead=%s as milliseconds", (value, expected) => {
    expect(parseOptions(`?lead=${value}`).lead).toBe(expected);
  });

  it.each(["2001", "-1", "450.5", "abc", "", "1e3", "300ms", " 300", "99999999999999999999"])(
    "leaves the default lead for lead=%j",
    (value) => {
      expect(parseOptions(`?lead=${encodeURIComponent(value)}`).lead).toBeUndefined();
    },
  );

  it.each([
    ["learn", "learn"],
    ["dictation", "dictation"],
  ])("reads mode=%s", (value, expected) => {
    expect(parseOptions(`?mode=${value}`).mode).toBe(expected);
  });

  it.each(["", "LEARN", "learning", "apprentissage", "1", "learn "])("leaves the mode unset for mode=%j", (value) => {
    expect(parseOptions(`?mode=${encodeURIComponent(value)}`).mode).toBeUndefined();
  });

  it.each(["qwerty", "azerty", "ergol"])("reads layout=%s", (value) => {
    expect(parseOptions(`?layout=${value}`).layout).toBe(value);
  });

  it.each(["", "AZERTY", "ergo-l", "bepo", "toString", "azerty "])("leaves the layout unset for layout=%j", (value) => {
    expect(parseOptions(`?layout=${encodeURIComponent(value)}`).layout).toBeUndefined();
  });

  it("leaves the mode and the layout unset when the URL does not say", () => {
    const options = parseOptions("?speech=piper");
    expect(options.mode).toBeUndefined();
    expect(options.layout).toBeUndefined();
  });
});
