import { element } from "./format";

export const SIWIS_DATASET_URL = "https://datashare.ed.ac.uk/handle/10283/2353";
const CC_BY_URL = "https://creativecommons.org/licenses/by/4.0/deed.fr";

function externalLink(href: string, text: string): HTMLAnchorElement {
  const link = element("a", "", text);
  link.href = href;
  // Another tab: following a credit never throws away the page and its session.
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

/**
 * The attribution CC BY 4.0 asks for: the Piper clips served with the page come from a voice
 * trained on the SIWIS dataset. It is in the page because the README is not deployed.
 */
export function voiceCredit(): HTMLElement {
  const footer = element("footer", "credit");
  footer.append(
    "Voix Piper fr_FR-siwis-medium, entraînée sur ",
    externalLink(SIWIS_DATASET_URL, "The SIWIS French Speech Synthesis Database"),
    " (Yamagishi, Honnet, Garner, Lazaridis), ",
    externalLink(CC_BY_URL, "CC BY 4.0"),
    ".",
  );
  return footer;
}
