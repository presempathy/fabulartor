// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// What an artist's site says about itself, worked out from their name alone: the part of
// site.mjs that builds nothing.
import { site } from "../src/site.ts";

const plain = (text) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** The key a name gives: "Zoë O'Hara" is zoe-o-hara. Empty for a name with no letter a to z or digit. */
const keyOf = (name) => plain(name).replace(/[^a-z0-9]+/g, "-").replace(/^-/, "").slice(0, 40).replace(/-$/, "");

/** What the site's word writes on the glass: the name where it fits, else its initials, else its start. */
function lettersOf(name) {
  const words = name.split(/\s+/);
  const whole = [...words.join("")];
  if (whole.length <= 12) return whole.join("");
  return words.length > 1 ? words.slice(0, 12).map((word) => [...word][0]).join("") : whole.slice(0, 12).join("");
}

/**
 * The VITE_SITE_* settings for `of.name`'s site, each of `of` standing in for the one the name
 * gives. Only the artist's own pictures ever show: no visitor's, and none made up. Throws, naming
 * the option, on one the page cannot use.
 * @returns {Record<string, string>}
 */
export function settings(of) {
  const name = of.name?.trim();
  if (!name) throw new Error("--name: say whose art it is");
  const key = of.key ?? keyOf(name);
  if (!key) throw new Error(`--key: ${JSON.stringify(name)} has no letter a to z or digit to make one from, so give one`);
  const own = {
    VITE_SITE_NAME: name,
    VITE_SITE_TAGLINE: of.tagline ?? "art, alive",
    VITE_SITE_DESCRIPTION: of.description ?? `${name}: art, alive, with no goal at all.`,
    VITE_SITE_KEY: key,
    VITE_SITE_LETTERS: lettersOf(name),
    VITE_SITE_YOUR_ART: "off",
    VITE_SITE_MADE_UP: "off",
  };
  const check = (env) => {
    try {
      return site(env);
    } catch (error) {
      throw new Error(error.message.replace(/^VITE_SITE_([A-Z]+)/, (_, option) => `--${option.toLowerCase()}`));
    }
  };
  check(own);
  if (of.word) {
    check({ VITE_SITE_WORD: of.word });
    return { ...own, VITE_SITE_WORD: of.word };
  }
  // The name, typed. One the page cannot take (it holds "love", say) leaves the engine's own word.
  const word = plain(name).replace(/[^a-z]/g, "").slice(0, 24);
  try {
    site({ VITE_SITE_WORD: word });
  } catch {
    return own;
  }
  return word ? { ...own, VITE_SITE_WORD: word } : own;
}
