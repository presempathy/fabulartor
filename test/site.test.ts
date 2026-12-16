// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

import { expect, test } from "bun:test";
import { page, site } from "../src/site";

test("a site with nothing set is fabulartor", () => {
  expect(site({})).toEqual({
    name: "fabulartor",
    tagline: "any art, alive",
    description: "Any art, alive: pictures made into six worlds to wander, with no goal at all. Bring your own.",
    key: "fabulartor",
    word: "fabulous",
    letters: "FAB",
    yourArt: true,
    madeUp: true,
    mode: "wild",
    other: "",
  });
});

test("a site's own settings replace each default, and blank ones keep it", () => {
  const own = site({
    VITE_SITE_NAME: "  Harbour Prints ",
    VITE_SITE_TAGLINE: "ink on the tide",
    VITE_SITE_DESCRIPTION: "Harbour Prints: etchings, alive.",
    VITE_SITE_KEY: "harbour-prints",
    VITE_SITE_WORD: "harbour",
    VITE_SITE_LETTERS: "HbR",
    VITE_SITE_YOUR_ART: "off",
    VITE_SITE_MADE_UP: "off",
    VITE_SITE_MODE: "clear",
    VITE_SITE_OTHER: " wild/ ",
  });
  expect(own).toEqual({
    name: "Harbour Prints",
    tagline: "ink on the tide",
    description: "Harbour Prints: etchings, alive.",
    key: "harbour-prints",
    word: "harbour",
    letters: "HbR",
    yourArt: false,
    madeUp: false,
    mode: "clear",
    other: "wild/",
  });
  expect(site({ VITE_SITE_NAME: "   ", VITE_SITE_YOUR_ART: "on", VITE_SITE_MADE_UP: " " })).toMatchObject({ name: "fabulartor", yourArt: true, madeUp: true });
  expect(site({ VITE_SITE_MADE_UP: "on" })).toMatchObject({ madeUp: true });
  expect(site({ VITE_SITE_MODE: "wild" })).toMatchObject({ mode: "wild" });
  expect(site({ VITE_SITE_MODE: " " })).toMatchObject({ mode: "wild" });
  // The other mode's build, as a path from this page or a whole web address.
  for (const other of ["../", "/", "/clear/?from=wild", "https://wild.example.org/", "http://wild.example.org/"]) expect(site({ VITE_SITE_OTHER: other })).toMatchObject({ other });
});

test("a setting the page cannot use stops the build and names the setting", () => {
  const bad: [string, string][] = [
    ["VITE_SITE_KEY", "Harbour Prints"], // storage names: lower case, digits, dots and dashes
    ["VITE_SITE_KEY", "-harbour"],
    ["VITE_SITE_KEY", ".harbour"],
    ["VITE_SITE_KEY", "k".repeat(41)],
    ["VITE_SITE_WORD", "two words"], // typed words are letters only
    ["VITE_SITE_WORD", "Harbour"],
    ["VITE_SITE_WORD", "a"],
    ["VITE_SITE_WORD", "abcdefghijklmnopqrstuvwxy"], // 25: the page remembers the last 24 letters typed
    ["VITE_SITE_WORD", "help"], // already opens the sheet
    ["VITE_SITE_WORD", "hel"], // part of help: typing help would set it off and never reach help
    ["VITE_SITE_WORD", "lovely"], // holds love, which goes off first
    ["VITE_SITE_WORD", "camera"], // part of zoom back camera
    ["VITE_SITE_LETTERS", "ABCDEFGHIJKLM"], // 13 letters
    ["VITE_SITE_YOUR_ART", "maybe"],
    ["VITE_SITE_MADE_UP", "no"],
    ["VITE_SITE_MODE", "calm"],
    ["VITE_SITE_MODE", "Clear"],
    ["VITE_SITE_NAME", "n".repeat(61)],
    ["VITE_SITE_TAGLINE", "t".repeat(81)],
    ["VITE_SITE_DESCRIPTION", "d".repeat(301)],
    ["VITE_SITE_OTHER", "javascript:alert(1)"], // a link, never a script
    ["VITE_SITE_OTHER", " JavaScript:alert(1)"],
    ["VITE_SITE_OTHER", "data:text/html,hi"],
    ["VITE_SITE_OTHER", "mailto:art@example.org"],
    ["VITE_SITE_OTHER", "wild page/"], // a space, or anything else a web address would have to escape
    ["VITE_SITE_OTHER", 'wild/"'],
    ["VITE_SITE_OTHER", "w".repeat(201)],
    ["VITE_SITE_OTHER", "//wild.example.org/"], // no scheme, yet another site: say https:// if it is meant
  ];
  for (const [name, value] of bad) expect(() => site({ [name]: value }), `${name}=${value}`).toThrow(name);
});

test("the page's placeholders are filled, escaped for HTML", () => {
  const own = site({ VITE_SITE_NAME: "Tom & Jo <prints>", VITE_SITE_DESCRIPTION: 'say "hello"' });
  expect(page('<title>%SITE_NAME%</title><meta content="%SITE_DESCRIPTION%" /><p>%SITE_NAME%</p>', own)).toBe(
    '<title>Tom &amp; Jo &lt;prints&gt;</title><meta content="say &quot;hello&quot;" /><p>Tom &amp; Jo &lt;prints&gt;</p>',
  );
  // A placeholder with no setting behind it is a mistake in the page, not text to ship.
  expect(() => page("<title>%SITE_TITLE%</title>", own)).toThrow("%SITE_TITLE%");
  // Percent-encoded text that is not a placeholder is left alone.
  expect(page("data:image/svg+xml,%3Csvg%3E", own)).toBe("data:image/svg+xml,%3Csvg%3E");
});
