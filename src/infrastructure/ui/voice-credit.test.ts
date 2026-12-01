// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { SIWIS_DATASET_URL, voiceCredit } from "./voice-credit";

describe("voiceCredit", () => {
  const links = (footer: HTMLElement) => Array.from(footer.querySelectorAll("a"));

  it("is a footer naming the voice, its dataset, the authors and the licence", () => {
    const footer = voiceCredit();
    expect(footer.tagName).toBe("FOOTER");
    expect(footer.className).toBe("credit");
    expect(footer.textContent).toBe(
      "Voix Piper fr_FR-siwis-medium, entraînée sur The SIWIS French Speech Synthesis Database " +
        "(Yamagishi, Honnet, Garner, Lazaridis), CC BY 4.0.",
    );
  });

  it("links to the dataset and to the licence", () => {
    const [dataset, licence] = links(voiceCredit());
    expect(dataset?.textContent).toBe("The SIWIS French Speech Synthesis Database");
    expect(dataset?.getAttribute("href")).toBe("https://datashare.ed.ac.uk/handle/10283/2353");
    expect(SIWIS_DATASET_URL).toBe("https://datashare.ed.ac.uk/handle/10283/2353");
    expect(licence?.textContent).toBe("CC BY 4.0");
    expect(licence?.getAttribute("href")).toBe("https://creativecommons.org/licenses/by/4.0/deed.fr");
  });

  it("opens the links in another tab, so that the page and its session stay", () => {
    for (const link of links(voiceCredit())) {
      expect(link.target).toBe("_blank");
      expect(link.rel).toBe("noopener noreferrer");
    }
  });
});
