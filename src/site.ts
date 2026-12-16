// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// What makes one site built from this engine its own: its name and the words about it, the
// name it keeps a visitor's things under in their browser, the word that writes its name on the
// glass, whether a visitor may bring their own pictures, whether the page makes some up when
// the site's own do not come, which of the engine's two modes it runs in, and where the same art
// is in the other mode, when the site has built both. Each is set when
// the site is built, from a VITE_SITE_* variable (the
// environment, or a .env file Vite reads); one left unset or blank is fabulartor's own.
// vite.config.ts checks them before a build, so a setting the page cannot use stops the build
// rather than the page.

/**
 * Wild is the engine as it always was. Clear is for seeing the art: a hub that shows one piece
 * whole, a calmer glass over it, and an autopilot that shows the art when the visitor stops
 * (state.ts's worldNames and manner.ts say what differs).
 */
export type Mode = "wild" | "clear";

export type Site = {
  name: string;
  tagline: string;
  description: string;
  /** Names what the site keeps in a visitor's browser (localStorage, IndexedDB). */
  key: string;
  /** Typed, it writes `letters` on the glass. */
  word: string;
  letters: string;
  /** Whether a visitor may drop or pick pictures to use as the art, kept in their browser. */
  yourArt: boolean;
  /**
   * Whether the page makes up pictures when it has none other: no visitor's own (where `yourArt`
   * takes them) and no usable index of the site's (its request failed or got no answer within ten
   * seconds, or it is unreadable). Off, it says the art did not load.
   */
  madeUp: boolean;
  mode: Mode;
  /**
   * Where the site's build in the other mode is, a path from this page or a web address: the page
   * links to it by that mode's name. Empty, the page shows no such link.
   */
  other: string;
};

/**
 * What typing already answers to (inputs.ts, Director.tsx). A site's word neither holds one of them
 * nor is part of one: typing either would set off the other on the way, and the page forgets what
 * was typed once a word goes off.
 */
export const WORDS_TAKEN = ["zoom back camera", "love", "pollock", "help", "godel"] as const;

const length = (text: string) => [...text].length;

/** A link the page may give: at most 200 characters a web address needs no escaping for, going to a web page by a path or an http(s) address. */
function aLink(value: string): boolean {
  if (length(value) > 200 || !/^[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+$/.test(value)) return false;
  // A path from this page, never one that starts //: that is another site with no scheme said.
  if (value.startsWith("//")) return false;
  try {
    const { protocol } = new URL(value, "https://this.page.invalid/");
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}

/** The site the variables describe. Throws, naming the variable, on a value the page cannot use. */
export function site(env: Readonly<Record<string, unknown>>): Site {
  const read = (name: string, fallback: string, ok: (value: string) => boolean, rule: string): string => {
    const raw = env[`VITE_SITE_${name}`];
    const value = typeof raw === "string" ? raw.trim() : "";
    if (!value) return fallback;
    if (!ok(value)) throw new Error(`VITE_SITE_${name}: ${JSON.stringify(value)} is not ${rule}`);
    return value;
  };
  const upTo = (n: number) => (value: string) => length(value) <= n;
  const onOff = (value: string) => value === "on" || value === "off";
  const yourArt = read("YOUR_ART", "on", onOff, '"on" or "off"');
  const madeUp = read("MADE_UP", "on", onOff, '"on" or "off"');
  const mode = read("MODE", "wild", (value) => value === "wild" || value === "clear", '"wild" or "clear"');
  return {
    name: read("NAME", "fabulartor", upTo(60), "a name of at most 60 characters"),
    tagline: read("TAGLINE", "any art, alive", upTo(80), "a tagline of at most 80 characters"),
    description: read(
      "DESCRIPTION",
      "Any art, alive: pictures made into six worlds to wander, with no goal at all. Bring your own.",
      upTo(300),
      "a description of at most 300 characters",
    ),
    key: read("KEY", "fabulartor", (value) => /^[a-z0-9][a-z0-9.-]{0,39}$/.test(value), "a key of 1 to 40 lower-case letters, digits, dots and dashes, starting with a letter or digit"),
    // The page remembers the last 24 letters typed, and only the letters a to z.
    word: read(
      "WORD",
      "fabulous",
      (value) => /^[a-z]{2,24}$/.test(value) && !WORDS_TAKEN.some((taken) => taken.includes(value) || value.includes(taken)),
      `a word of 2 to 24 letters a to z that neither holds nor is part of ${WORDS_TAKEN.join(", ")}`,
    ),
    letters: read("LETTERS", "FAB", upTo(12), "at most 12 characters"),
    yourArt: yourArt === "on",
    madeUp: madeUp === "on",
    mode: mode as Mode,
    other: read("OTHER", "", aLink, "a path from this page or an http(s) address, of at most 200 characters a web address needs no escaping for"),
  };
}

const HTML: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** index.html with each %SITE_NAME%-style placeholder filled from `of`, escaped for HTML. */
export function page(html: string, of: Site): string {
  const fills: Record<string, string> = { NAME: of.name, TAGLINE: of.tagline, DESCRIPTION: of.description };
  return html.replace(/%SITE_([A-Z_]+)%/g, (placeholder, name: string) => {
    if (!(name in fills)) throw new Error(`index.html: ${placeholder} is not a setting`);
    return fills[name].replace(/[&<>"']/g, (c) => HTML[c]);
  });
}

// Vite and Bun supply import.meta.env (Bun from the environment); where it is missing, as when
// vite.config.ts loads this file, the settings are the defaults.
export const SITE = site(import.meta.env ?? {});
