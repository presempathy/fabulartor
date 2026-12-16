// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The settings reach the code that uses them, not only src/site.ts: what the page keeps in a
// visitor's browser, whether it takes their pictures, the word it knows, the words it shows, and
// what a build carries. Each case runs the real modules in a Bun process of its own
// (site-child.ts), or a real build, with the settings in the environment.
import { expect, test } from "bun:test";
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const HARBOUR = {
  VITE_SITE_NAME: "Harbour Prints",
  VITE_SITE_TAGLINE: "ink on the tide",
  VITE_SITE_DESCRIPTION: "Prints from the harbour, alive.",
  VITE_SITE_KEY: "harbour-prints",
  VITE_SITE_WORD: "harbour",
  VITE_SITE_LETTERS: "HbR",
};

/** This process's environment without any site settings of its own, and `settings`. */
function env(settings: Record<string, string>): Record<string, string> {
  // WHITEOUTS is what a build defines from the machine's file (vite.config.ts); under Bun the
  // page's modules read it from the environment, so a child here is given it or goes without.
  const own = Object.entries(process.env).filter(([name]) => !name.startsWith("VITE_SITE_") && name !== "WHITEOUTS");
  return { ...(Object.fromEntries(own) as Record<string, string>), ...settings };
}

/** Why a child process did not finish on its own: a time limit, a signal, or what it printed. */
const why = (run: SpawnSyncReturns<string>) => `status ${run.status}, signal ${run.signal}, error ${run.error}\n${run.stderr}`;

type Seen = {
  touched: string[];
  from: string;
  load: string;
  /** Pictures the page decoded, and bodies it gave up on rather than read. */
  decoded: number;
  cancelled: number;
  /**
   * Full pictures asked for (`heroes`): the pieces shown, those that will not come, decoded
   * pictures let go, what the asker that throws was handed each time it was told ("a picture"
   * or "none", in order), how many files were fetched for its last two askings
   * (`fetchedLate`), and what the page said in the console: of that asker (`said`) and of a
   * picture that failed (`warned`).
   */
  heroes: { shown: number[]; gone: number[]; closed: number; threw: string[]; fetchedLate: number; said: number; warned: number };
  words: string[];
  painted: string[];
  /** Each element's level once the keys are typed (state.ts's ELEMENTS, in order). */
  el: number[];
  /** The site's worlds in order, the worlds asked for by number as the keys were typed, and what the sheet says the number keys open. */
  worlds: string[];
  nexts: (number | null)[];
  sheetWorlds: string[];
  /** What the page says of being left alone: its hints that speak of it, and the sheet's row for the look ("" without one). */
  alone: { hint: string[]; look: string };
  hud: {
    name: string;
    tagline: string;
    links: { text: string; href: string }[];
    yourArt: { button: boolean; picker: boolean; hint: boolean; sheet: boolean; drop: { prevented: boolean; effect: string; taken: number } };
  };
};

/** The page run with `settings`, `typed` on its keys, and its art answered as `art` says. */
function page(settings: Record<string, string>, typed: string, art: "index" | "404" | "files404" | "wide" | "long" | "heroes" = "index"): Seen {
  const run = spawnSync(process.execPath, [join(import.meta.dir, "site-child.ts"), typed, art], {
    cwd: root,
    env: env(settings),
    encoding: "utf8",
    timeout: 60_000,
  });
  if (run.status !== 0) throw new Error(`site-child.ts did not finish: ${why(run)}`);
  return JSON.parse(run.stdout.trim().split("\n").at(-1) ?? "null") as Seen;
}

test("a site's key names what it keeps in the browser; its name, tagline and word are its own", () => {
  // The site's word paints its letters; a word the page already knew is still heard.
  const seen = page({ ...HARBOUR, VITE_SITE_YOUR_ART: "on" }, "xharbourhelp");
  expect(seen.touched).toEqual(["indexedDB harbour-prints", "localStorage harbour-prints.godel"]);
  expect(seen.words).toEqual(["harbour", "help"]);
  expect(seen.painted).toEqual(["H", "b", "R"]);
  // Without whiteouts the word sets fire, earth, water and air, not void and light.
  expect(seen.el).toEqual([1, 1, 1, 1, 0, 0]);
  expect(seen.hud).toEqual({
    name: "Harbour Prints",
    tagline: "ink on the tide",
    links: [],
    yourArt: { button: true, picker: true, hint: true, sheet: true, drop: { prevented: true, effect: "copy", taken: 1 } },
  });
}, 60_000);

test("with visitor art off, the page never opens or takes a visitor's pictures, nor offers to", () => {
  const seen = page({ ...HARBOUR, VITE_SITE_YOUR_ART: "off" }, "");
  expect(seen.touched).toEqual(["localStorage harbour-prints.godel"]);
  expect(seen.from).toBe("built");
  // A dropped file is refused, not left to the browser, which would leave the page to open it.
  expect(seen.hud.yourArt).toEqual({ button: false, picker: false, hint: false, sheet: false, drop: { prevented: true, effect: "none", taken: 0 } });
}, 60_000);

test("with made-up art off, a site whose own art does not come says so, and makes none up", () => {
  const off = { ...HARBOUR, VITE_SITE_YOUR_ART: "off", VITE_SITE_MADE_UP: "off" };
  const missing = page(off, "", "404");
  expect(missing.from).toBe("missing");
  // What the veil gives as the reason: "The art did not load (…). Reload to try again."
  expect(missing.load).toBe("this site's art is missing");
  // The site's own art, when it comes, is shown as ever.
  expect(page(off, "", "index").from).toBe("built");
  // An index that comes with files that do not is the site's own art failing to load: the veil
  // gives the file's own reason, as it does with made-up art on.
  const unloaded = page(off, "", "files404");
  expect(unloaded.from).toBe("built");
  expect(unloaded.load).toBe("color-0.webp: 404");
}, 60_000);

test("a picture of the site's larger than the page reads is refused before it is decoded, a longer one before it is read", () => {
  const own = { ...HARBOUR, VITE_SITE_YOUR_ART: "off" };
  const wide = page(own, "", "wide");
  expect([wide.from, wide.load, wide.decoded]).toEqual(["built", "color-0.webp: 8193 x 16 is larger than this page reads", 0]);
  const long = page(own, "", "long");
  expect([long.from, long.load, long.decoded, long.cancelled]).toEqual(["built", "color-0.webp: more than 67108864 bytes", 0, 1]);
}, 120_000);

test("a full picture let go while it loads is closed when it comes; one not found is said; an asker that throws stops nothing", () => {
  const { heroes, decoded } = page({ ...HARBOUR, VITE_SITE_YOUR_ART: "off" }, "", "heroes");
  // Fifteen asked for and fourteen kept: the first asked for is the one let go, and its picture,
  // decoded after all, is closed. The last is not found: its asker is told, and the page says why
  // in the console, once. The thirteen that came stay open. The asker that throws is told three
  // times: with another asker for the first piece, that it will not come; for a picture showing,
  // which it is handed; and for a piece never fetched, that it will not come, nothing being
  // fetched for those last two. Each time the page says so in the console and goes on.
  expect(heroes).toEqual({ shown: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], gone: [0, 14], closed: 1, threw: ["none", "a picture", "none"], fetchedLate: 0, said: 3, warned: 1 });
  expect(decoded).toBe(14);
}, 60_000);

test("a clear site has the look as its first world, with the six after it; its sheet says so, and zoom back camera still goes to the gallery", () => {
  const wild = page({ ...HARBOUR, VITE_SITE_YOUR_ART: "off" }, "zoom back camera");
  expect(wild.worlds).toEqual(["gallery", "curved", "fold", "fourth", "dip", "pour"]);
  expect(wild.sheetWorlds).toEqual(["1 to 6", "gallery, curved, fold, fourth, dip, pour"]);
  expect(wild.words).toEqual(["zoom back camera"]);
  expect(wild.nexts).toEqual([0]);
  const clear = page({ ...HARBOUR, VITE_SITE_YOUR_ART: "off", VITE_SITE_MODE: "clear" }, "zoom back camera");
  expect(clear.worlds).toEqual(["look", "gallery", "curved", "fold", "fourth", "dip", "pour"]);
  expect(clear.sheetWorlds).toEqual(["1 to 7", "look, gallery, curved, fold, fourth, dip, pour"]);
  expect(clear.nexts).toEqual([1]);
  // Left alone a wild site grows stranger and a clear one shows the art: each says which it is.
  expect(wild.alone).toEqual({ hint: ["it gets stranger when you leave it alone"], look: "" });
  expect(clear.alone.hint).toEqual(["leave it alone and it shows you the art"]);
  expect(clear.alone.look).toMatch(/whole.*into it.*lines.*another.*alone/s);
}, 120_000);

test("a site that builds both modes links each to the other by that mode's name; one that does not links to neither", () => {
  const clear = page({ ...HARBOUR, VITE_SITE_YOUR_ART: "off", VITE_SITE_MODE: "clear", VITE_SITE_OTHER: "wild/" }, "");
  expect(clear.hud.links).toEqual([{ text: "wild", href: "wild/" }]);
  const wild = page({ ...HARBOUR, VITE_SITE_YOUR_ART: "off", VITE_SITE_OTHER: "../" }, "");
  expect(wild.hud.links).toEqual([{ text: "clear", href: "../" }]);
  expect(page({ ...HARBOUR, VITE_SITE_YOUR_ART: "off", VITE_SITE_MODE: "clear" }, "").hud.links).toEqual([]);
}, 120_000);

test("with made-up art on, the default, a site whose own art does not come shows made-up art", () => {
  expect(page({ ...HARBOUR, VITE_SITE_YOUR_ART: "off" }, "", "404").from).toBe("generated");
}, 60_000);

test("built with whiteouts, the site's word sets every element", () => {
  expect(page({ ...HARBOUR, WHITEOUTS: "on" }, "harbour").el).toEqual([1, 1, 1, 1, 1, 1]);
}, 60_000);

test("a build carries the settings to the page and its script, and a bad setting stops it", () => {
  const out = mkdtempSync(join(tmpdir(), "fabulartor-site-"));
  // A home of its own, so this machine's ~/.config/fabulartor (local.ts) has no say.
  const home = mkdtempSync(join(tmpdir(), "fabulartor-home-"));
  const build = (settings: Record<string, string>) => {
    // Unminified, so the page's own calls can be read in the script: minifying renames what they
    // call and writes the switch's `true` and `false` as `!0` and `!1`.
    const options = { root, mode: "production", publicDir: false, logLevel: "silent", build: { outDir: out, emptyOutDir: true, minify: false } };
    const script = `const { build } = await import("vite"); await build(${JSON.stringify(options)});`;
    return spawnSync(process.execPath, ["-e", script], { cwd: root, env: { ...env(settings), HOME: home }, encoding: "utf8", timeout: 120_000 });
  };
  try {
    const good = build(HARBOUR);
    if (good.status !== 0) throw new Error(`the build did not finish: ${why(good)}`);
    const html = readFileSync(join(out, "index.html"), "utf8");
    expect(/<title>([^<]*)<\/title>/.exec(html)?.[1]).toBe("Harbour Prints");
    expect(/<meta name="description" content="([^"]*)"/.exec(html)?.[1]).toBe("Prints from the harbour, alive.");
    expect(/<meta property="og:description" content="([^"]*)"/.exec(html)?.[1]).toBe("Prints from the harbour, alive.");
    // The settings reach the page's script too: nothing in it names this site but them.
    const script = readdirSync(join(out, "assets"))
      .filter((file) => file.endsWith(".js"))
      .map((file) => readFileSync(join(out, "assets", file), "utf8"))
      .join("\n");
    expect(script).toContain("harbour-prints");
    // With no file of the machine's for this site, the page is built without whiteouts: what the
    // built script passes as `whiteouts` to every call of light() and wordElements() (src/light.ts).
    const whiteouts = () => {
      const built = readdirSync(join(out, "assets")).filter((file) => file.endsWith(".js"));
      const text = built.map((file) => readFileSync(join(out, "assets", file), "utf8")).join("\n");
      const given = [...text.matchAll(/\b(light|wordElements)\((?:\{[^}]*\},\s*)?(true|false)\)/g)];
      return [...new Set(given.map(([, call, value]) => `${call} ${value}`))].sort();
    };
    expect(whiteouts()).toEqual(["light false", "wordElements false"]);

    const bad = build({ ...HARBOUR, VITE_SITE_WORD: "help" });
    expect(bad.error).toBeUndefined();
    expect(bad.signal).toBeNull();
    expect(bad.status).not.toBe(0);
    expect(bad.stderr).toContain("VITE_SITE_WORD");

    // The machine's file for the site whose key names its folder turns whiteouts on...
    const local = join(home, ".config", "fabulartor", "harbour-prints", "config.toml");
    mkdirSync(join(local, ".."), { recursive: true });
    writeFileSync(local, "whiteouts = true\n");
    const on = build(HARBOUR);
    if (on.status !== 0) throw new Error(`the build did not finish: ${why(on)}`);
    expect(whiteouts()).toEqual(["light true", "wordElements true"]);
    // ...and one the build cannot use stops it, naming the file.
    writeFileSync(local, 'whiteouts = "yes"\n');
    const unusable = build(HARBOUR);
    expect(unusable.error).toBeUndefined();
    expect(unusable.status).not.toBe(0);
    expect(unusable.stderr).toContain(local);
  } finally {
    rmSync(out, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
  // Four builds, each bounded at two minutes.
}, 600_000);
