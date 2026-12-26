// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// One artist's finished site: what it says about itself from a name alone, and a whole run, which
// needs ImageMagick 7 (`magick`) and `zip` (and `unzip`, from a packet), and is skipped, saying
// so, without them.
import { afterAll, expect, test } from "bun:test";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { settings } from "../scripts/site-plan.mjs";

const root = join(import.meta.dir, "..");
const scratch = mkdtempSync(join(tmpdir(), "fabulartor-artist-"));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

test("a name alone gives a whole site, with the artist's own pictures and no others", () => {
  expect(settings({ name: " Zoë O'Hara " })).toEqual({
    VITE_SITE_NAME: "Zoë O'Hara",
    VITE_SITE_TAGLINE: "art, alive",
    VITE_SITE_DESCRIPTION: "Zoë O'Hara: art, alive, with no goal at all.",
    VITE_SITE_KEY: "zoe-o-hara",
    VITE_SITE_WORD: "zoeohara",
    VITE_SITE_LETTERS: "ZoëO'Hara",
    VITE_SITE_YOUR_ART: "off",
    VITE_SITE_MADE_UP: "off",
  });
});

test("names the page cannot use as they are still give a site", () => {
  // Too long for the glass: initials, or the start of a single word. The word is what was typed first.
  expect(settings({ name: "Harbour Street Printmakers" })).toMatchObject({ VITE_SITE_LETTERS: "HSP", VITE_SITE_WORD: "harbourstreetprintmakers" });
  expect(settings({ name: "Harbourprintmakers" })).toMatchObject({ VITE_SITE_LETTERS: "Harbourprint" });
  // Holds "love", which the page already answers to: the engine's own word stays.
  expect(settings({ name: "Ann Glover" })).not.toHaveProperty("VITE_SITE_WORD");
  // No letter a to z at all: it needs a key, and says so.
  expect(() => settings({ name: "北斎" })).toThrow("--key");
  expect(settings({ name: "北斎", key: "hokusai" })).toMatchObject({ VITE_SITE_KEY: "hokusai", VITE_SITE_LETTERS: "北斎" });
});

test("an option the page cannot use is refused by the option's name", () => {
  expect(() => settings({})).toThrow("--name");
  expect(() => settings({ name: "n".repeat(61) })).toThrow("--name");
  expect(() => settings({ name: "Zoë", key: "../elsewhere" })).toThrow("--key");
  expect(() => settings({ name: "Zoë", word: "help" })).toThrow("--word");
  expect(() => settings({ name: "Zoë", tagline: "t".repeat(81) })).toThrow("--tagline");
});

const run = (args: string[], env: Record<string, string> = {}) =>
  spawnSync(process.execPath, [join(root, "scripts", "site.mjs"), ...args], { encoding: "utf8", timeout: 120_000, env: { ...process.env, ...env } });

const canBuild = !!Bun.which("magick") && !!Bun.which("zip");
if (!canBuild) console.warn("no magick or no zip: the whole artist's site build is not tested");

test.skipIf(!canBuild)(
  "a folder and a name become both modes, linked, with that artist's art, and a zip of them",
  () => {
    const pictures = join(scratch, "pictures");
    mkdirSync(pictures);
    // As a phone writes one: where it was taken is in the file, in the notes before the picture.
    const photo = spawnSync("magick", ["-seed", "1", "-size", "320x240", "plasma:fractal", "jpg:-"]).stdout;
    const where = "51.4779N 0.0015W";
    const notes = Buffer.concat([Buffer.from("Exif\0\0II*\0\x08\0\0\0\x01\0\x0e\x01\x02\0\x11\0\0\0\x1a\0\0\0\0\0\0\0", "latin1"), Buffer.from(where + "\0")]);
    const taken = Buffer.concat([photo.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, notes.length + 2]), notes, photo.subarray(2)]);
    writeFileSync(join(pictures, "a.jpg"), taken);
    mkdirSync(join(pictures, "ink"));
    writeFileSync(join(pictures, "ink", "b.jpg"), taken);
    expect(spawnSync("magick", [join(pictures, "a.jpg"), "-format", "%[EXIF:ImageDescription]", "info:"], { encoding: "utf8" }).stdout).toBe(where);
    const out = join(scratch, "out");
    // Another site's settings in the environment must not reach this one.
    const other = { VITE_SITE_NAME: "Somebody Else", VITE_SITE_WORD: "somebody", VITE_SITE_KEY: "Not A Key", VITE_ELSEWHERE: "private-one" };
    const args = [pictures, "--name", "Zoë O'Hara", "--link", "https://example.org/", "--out", out];
    const first = run(args, other);
    if (first.status !== 0) console.error(first.stderr);
    expect(first.status).toBe(0);
    expect(readdirSync(out).sort()).toEqual(["zoe-o-hara", "zoe-o-hara.zip"]);

    const site = join(out, "zoe-o-hara", "site");
    for (const [page, mode, link] of [[site, "clear", "wild/"], [join(site, "wild"), "wild", "../"]]) {
      const html = readFileSync(join(page, "index.html"), "utf8");
      expect(html).toContain("<title>Zoë O&#39;Hara</title>");
      const script = readFileSync(join(page, /src="\.\/(assets\/[^"]+\.js)"/.exec(html)![1]), "utf8");
      expect(script).toMatch(new RegExp(`VITE_SITE_MODE:.${mode}\\W`));
      expect(script).toContain(`VITE_SITE_OTHER:\`${link}\``);
      expect(script).toMatch(/VITE_SITE_YOUR_ART:.off\W/);
      expect(script).not.toMatch(/somebody|private-one/);
      expect(script).not.toContain("made from these pictures"); // nothing of the artist's form
      expect(script).not.toContain(scratch); // no folder of the computer it was made on
      const index = JSON.parse(readFileSync(join(page, "art", "index.json"), "utf8"));
      expect(index.credit).toEqual({ text: "Zoë O'Hara", url: "https://example.org/" });
      expect(index.color).toHaveLength(1);
      expect(existsSync(join(page, "art", index.full, `${index.color[0].id}.webp`))).toBe(true);
      // Each goes online by itself, so each has the licences of the libraries in it, and not the list they were made from.
      expect(readdirSync(page).filter((file) => file.startsWith("licenses"))).toEqual(["licenses.txt"]);
      expect(readFileSync(join(page, "licenses.txt"), "utf8")).toMatch(/Copyright © 2010-\d+ three\.js authors/);
    }
    // The same site in one page, to look at with no web address: each mode's link is to the other.
    const page = readFileSync(join(out, "zoe-o-hara", "zoe-o-hara.html"), "utf8");
    expect(page).toContain("<title>Zoë O&#39;Hara</title>");
    const held = (id: string) => JSON.parse(new RegExp(`<script id="${id}" type="application/json">(.*)</script>`).exec(page)![1]);
    for (const [mode, link] of [["clear", "?wild"], ["wild", "?"]]) {
      expect(held(mode)).toMatch(new RegExp(`VITE_SITE_MODE:.${mode}\\W`));
      expect(/VITE_SITE_OTHER:(["'`])(.*?)\1/.exec(held(mode))?.[2]).toBe(link);
      expect(held(mode)).not.toContain(scratch);
    }
    // It is also sent alone.
    expect(page.includes(readFileSync(join(site, "licenses.txt"), "utf8"))).toBe(true);
    const files = (readdirSync(join(site, "art"), { recursive: true }) as string[]).filter((file) => /\.\w+$/.test(file));
    // The form tells the artist that where a photo was taken is not in the site.
    for (const file of files) expect([file, readFileSync(join(site, "art", file)).includes(where)]).toEqual([file, false]);
    expect(Object.keys(held("art")).sort()).toEqual(files.map((file) => `./art/${file}`).sort());
    // Where to look is a file that opens by itself, never an address on a port.
    expect(first.stdout).toContain(join(out, "zoe-o-hara", "zoe-o-hara.html"));
    expect(first.stdout).not.toMatch(/127\.0\.0\.1|localhost/);

    const listed = spawnSync("zip", ["-sf", join(out, "zoe-o-hara.zip")], { encoding: "utf8" }).stdout;
    expect(listed).toContain("zoe-o-hara/site/wild/index.html");
    expect(listed).toContain("zoe-o-hara/READ ME.txt");
    expect(listed).toContain("zoe-o-hara/zoe-o-hara.html");

    // Again with one more picture: the site is replaced, nothing of the first left.
    spawnSync("magick", ["-seed", "2", "-size", "320x240", "plasma:fractal", join(pictures, "b.png")]);
    expect(run(args).status).toBe(0);
    expect(readdirSync(join(site, "art")).filter((entry) => entry.startsWith("set-"))).toHaveLength(1);
    expect(JSON.parse(readFileSync(join(site, "art", "index.json"), "utf8")).color).toHaveLength(2);

    // A run that fails leaves the last site as it was, and nothing of its own.
    const empty = join(scratch, "empty");
    mkdirSync(empty);
    const failed = run([empty, ...args.slice(1)]);
    expect(failed.status).toBe(1);
    expect(failed.stderr).toContain("no pictures here");
    expect(readdirSync(out).sort()).toEqual(["zoe-o-hara", "zoe-o-hara.zip"]);
    expect(existsSync(join(site, "index.html"))).toBe(true);

    // A folder this did not make is never replaced.
    mkdirSync(join(out, "someone"));
    writeFileSync(join(out, "someone", "kept.txt"), "");
    const refused = run([pictures, "--name", "Someone", "--out", out]);
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain("was not made by this");
    expect(readdirSync(join(out, "someone"))).toEqual(["kept.txt"]);
  },
  300_000,
);

test.skipIf(!canBuild)(
  "an artist may be called what the build calls a folder of its own",
  () => {
    const pictures = join(scratch, "one");
    mkdirSync(pictures);
    spawnSync("magick", ["-seed", "9", "-size", "64x48", "plasma:fractal", join(pictures, "a.png")]);
    const out = join(scratch, "namesakes");
    for (const name of ["Wild", "Engine"]) {
      const made = run([pictures, "--name", name, "--out", out]);
      if (made.status !== 0) console.error(made.stderr);
      const key = name.toLowerCase();
      expect([name, made.status, existsSync(join(out, key, "site", "index.html"))]).toEqual([name, 0, true]);
      expect(readdirSync(join(out, key)).sort()).toEqual(["READ ME.txt", "engine-license.txt", "site", `${key}.html`].sort());
    }
  },
  60_000,
);

test.skipIf(!canBuild)(
  "a run that is interrupted leaves nothing behind",
  async () => {
    const pictures = join(scratch, "slow");
    mkdirSync(pictures);
    for (const seed of ["5", "6", "7", "8"]) spawnSync("magick", ["-seed", seed, "-size", "1600x1200", "plasma:fractal", join(pictures, `${seed}.png`)]);
    const out = join(scratch, "interrupted");
    // In a group of its own, so the signal reaches what it started as well, as Ctrl-C does.
    const child = spawn(process.execPath, [join(root, "scripts", "site.mjs"), pictures, "--name", "Zoë", "--out", out], { detached: true, stdio: "ignore" });
    const ended = new Promise((done) => child.on("exit", done));
    try {
      const building = () => existsSync(out) && readdirSync(out).some((entry) => existsSync(join(out, entry, "engine", "public", "art")));
      for (const until = Date.now() + 30_000; !building(); await Bun.sleep(20)) if (Date.now() > until) throw new Error("the build never started");
      process.kill(-child.pid!, "SIGINT");
      expect(await ended).toBe(1);
      expect(readdirSync(out)).toEqual([]);
    } finally {
      // Whatever went wrong above, nothing it started runs on.
      try {
        process.kill(-child.pid!, "SIGKILL");
      } catch {
        // It has all ended by itself, as it should.
      }
    }
  },
  60_000,
);

/** Every file under `dir` and what it holds, with the name the art build gives its set taken out. */
function contents(dir: string): Record<string, string> {
  const plain = (text: string) => text.replace(/(?<=json;base64,)[\w+/=]+/g, atob).replace(/set-[a-z0-9]+/g, "set");
  return Object.fromEntries(
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .sort()
      .map((file) => [plain(file.slice(dir.length)), Bun.hash(plain(readFileSync(file, "latin1"))).toString(36)]),
  );
}

const canUnpack = canBuild && !!Bun.which("unzip");
if (!canUnpack) console.warn("no magick, no zip or no unzip: a site from an artist's packet is not tested");

test.skipIf(!canUnpack)(
  "an artist's packet, zipped, makes the site its folder and the same options make",
  () => {
    const given = join(scratch, "given");
    mkdirSync(join(given, "ink"), { recursive: true });
    for (const [seed, to] of [["3", "001.png"], ["4", "ink/002.png"]]) spawnSync("magick", ["-seed", seed, "-size", "320x240", "plasma:fractal", join(given, to)]);
    const byHand = join(scratch, "by-hand");
    expect(run([given, "--name", "Zoë O'Hara", "--link", "https://example.org/", "--tagline", "paper, alive", "--out", byHand]).status).toBe(0);

    const answers = { fabulartor: 1, name: "Zoë O'Hara", link: "https://example.org/", tagline: "not this one", permission: { words: "It is mine and may be shown.", date: "2026-12-23" } };
    writeFileSync(join(given, "artist.json"), JSON.stringify(answers));
    const zip = join(scratch, "zoe.zip");
    expect(spawnSync("zip", ["-qr", zip, "."], { cwd: given }).status).toBe(0);
    const fromPacket = join(scratch, "from-packet");
    const made = run([zip, "--tagline", "paper, alive", "--out", fromPacket]);
    if (made.status !== 0) console.error(made.stderr);
    expect(made.status).toBe(0);
    expect(readdirSync(fromPacket).sort()).toEqual(["zoe-o-hara", "zoe-o-hara.zip"]);
    const site = contents(join(fromPacket, "zoe-o-hara"));
    expect(Object.keys(site).length).toBeGreaterThan(10);
    expect(site).toEqual(contents(join(byHand, "zoe-o-hara")));

    // With corners, the piece is what they cut from the picture, and it is still the same piece.
    const piece = (out: string) => JSON.parse(readFileSync(join(out, "zoe-o-hara", "site", "art", "index.json"), "utf8")).color[0];
    writeFileSync(join(given, "artist.json"), JSON.stringify({ ...answers, corners: { "001.png": [[0.25, 0], [0.75, 0], [0.75, 1], [0.25, 1]] } }));
    const trimmed = join(scratch, "trimmed");
    expect(run([given, "--out", trimmed]).status).toBe(0);
    expect([piece(fromPacket).a, piece(trimmed).a, piece(trimmed).id]).toEqual([1.3333, 0.6667, piece(fromPacket).id]);

    // One that is refused leaves the last site as it was, and nothing of its own.
    writeFileSync(join(given, "001.png"), "a letter");
    const refused = run([given, "--out", fromPacket]);
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain('"001.png"');
    expect(readdirSync(fromPacket).sort()).toEqual(["zoe-o-hara", "zoe-o-hara.zip"]);
    expect(contents(join(fromPacket, "zoe-o-hara"))).toEqual(site);
  },
  300_000,
);
