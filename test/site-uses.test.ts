// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The settings reach the code that uses them, not only src/site.ts: what the page keeps in a
// visitor's browser, whether it takes their pictures, the word it knows, the words it shows, and
// what a build carries. Each case runs the real modules in a Bun process of its own
// (site-child.ts), or a real build, with the settings in the environment.
import { expect, test } from "bun:test";
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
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
  const own = Object.entries(process.env).filter(([name]) => !name.startsWith("VITE_SITE_"));
  return { ...(Object.fromEntries(own) as Record<string, string>), ...settings };
}

/** Why a child process did not finish on its own: a time limit, a signal, or what it printed. */
const why = (run: SpawnSyncReturns<string>) => `status ${run.status}, signal ${run.signal}, error ${run.error}\n${run.stderr}`;

type Seen = {
  touched: string[];
  from: string;
  load: string;
  words: string[];
  painted: string[];
  hud: {
    name: string;
    tagline: string;
    yourArt: { button: boolean; picker: boolean; hint: boolean; sheet: boolean; drop: { prevented: boolean; effect: string; taken: number } };
  };
};

/** The page run with `settings`, `typed` on its keys, and its art answered as `art` says. */
function page(settings: Record<string, string>, typed: string, art: "index" | "404" | "files404" = "index"): Seen {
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
  expect(seen.hud).toEqual({
    name: "Harbour Prints",
    tagline: "ink on the tide",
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

test("with made-up art on, the default, a site whose own art does not come shows made-up art", () => {
  expect(page({ ...HARBOUR, VITE_SITE_YOUR_ART: "off" }, "", "404").from).toBe("generated");
}, 60_000);

test("a build carries the settings to the page and its script, and a bad setting stops it", () => {
  const out = mkdtempSync(join(tmpdir(), "fabulartor-site-"));
  const build = (settings: Record<string, string>) => {
    const options = { root, mode: "production", publicDir: false, logLevel: "silent", build: { outDir: out, emptyOutDir: true } };
    const script = `const { build } = await import("vite"); await build(${JSON.stringify(options)});`;
    return spawnSync(process.execPath, ["-e", script], { cwd: root, env: env(settings), encoding: "utf8", timeout: 120_000 });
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

    const bad = build({ ...HARBOUR, VITE_SITE_WORD: "help" });
    expect(bad.error).toBeUndefined();
    expect(bad.signal).toBeNull();
    expect(bad.status).not.toBe(0);
    expect(bad.stderr).toContain("VITE_SITE_WORD");
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}, 240_000);
