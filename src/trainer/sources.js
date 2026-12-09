import { uiRuby as ruby } from "./reading.js";

export const ORIGINAL = "https://cube.rider.biz/";
export const DISCUSSION = "https://www.speedsolving.com/threads/mirrored-inverse-sexy-method-miris.61629/";
const sections = {
  daisy: "daisy",
  "white-cross": "cross",
  "three-slots": "thCE",
  "yellow-cross": "tco",
  "yellow-alignment": "tcp",
  "three-more-corners": "thMC",
  "final-corners": "f2c",
  practice: "is",
  is: "is",
  miris: "miris",
};

export function originalUrl(section) {
  return Object.hasOwn(sections, section) ? `${ORIGINAL}#${sections[section]}` : ORIGINAL;
}

export function originalLink(section, attribute = "") {
  return `<a class="original-link" href="${originalUrl(section)}" ${attribute} lang="ja" target="_blank" rel="noreferrer">${ruby("原典（英語）")} ↗</a>`;
}
