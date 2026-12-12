#!/usr/bin/env bun
// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// Builds the site's art from any folder of pictures: one full picture per piece, square tiles
// packed into atlases (the page turns them into array textures), a stack of slices for the 3D
// texture, and public/art/index.json, the index the page reads. Needs ImageMagick (`magick`).
//
//   bun scripts/art.mjs DIR                          build everything that is missing or stale
//   bun scripts/art.mjs DIR --force                  rebuild every piece
//   bun scripts/art.mjs DIR --credit "Name" --credit-url https://...   say whose art it is
//
// DIR may also come from ART_DIR. Every picture under DIR is a colour piece, except those in a
// top-level `ink/` folder, which are line drawings. With no `ink/` folder, every colour piece
// also gives a line drawing of itself. Pieces are named by a hash of their path, so no file
// name reaches the site. A folder of more than 256 colour or 256 ink pictures is refused.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { id, pictures, plan } from "./art-plan.mjs";

const root = resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  if (at < 0) return undefined;
  const value = args[at + 1];
  if (value === undefined || value.startsWith("--")) {
    console.error(`${name} needs a value`);
    process.exit(2);
  }
  return value;
};
const force = args.includes("--force");
const credit = flag("--credit");
const creditUrl = flag("--credit-url");
const positional = args.filter((a, i) => !a.startsWith("--") && !["--credit", "--credit-url"].includes(args[i - 1]));
const given = positional[0] ?? process.env.ART_DIR;
if (!given) {
  console.error("usage: bun scripts/art.mjs DIR [--force] [--credit TEXT] [--credit-url URL]  (or set ART_DIR)");
  process.exit(2);
}
// Absolute, so no path handed to ImageMagick can start with "-" and be read as an option.
const SRC = resolve(given);
if (!existsSync(SRC) || !statSync(SRC).isDirectory()) {
  console.error(`not a folder: ${SRC}`);
  process.exit(2);
}

const OUT = join(root, "public/art");
// Each run makes a whole new set in a folder of its own, and the index (OUT/index.json, which
// names that folder's files) is replaced by one rename once all of it is made: until then the
// page keeps reading the last set, and nothing it names is touched. Older sets are removed
// straight after the new index is in place; a run that fails removes what it made.
const SET_NAME = `set-${Date.now().toString(36)}`;
const SET = join(OUT, SET_NAME);
// One build at a time works on OUT: the file a running one holds there, with its process number.
// So no two runs share a set's name, and none removes a set another is making or has just named.
const LOCK = join(OUT, ".lock");
const TILE = 256; // side of one square tile
const GRID = 8; // tiles per atlas row and column
const VOL = { size: 128, depth: 64 }; // the 3D texture: depth slices of size x size
const FULL = 1400; // longest side of a full colour picture
const FULL_INK = 1200;
// How a full picture is made, as a number the index keeps. Raise it when that changes (2: what
// is see-through in a drawing is paper), and the pictures a set of another recipe holds are
// made again instead of used as they are.
const RECIPE = 2;
// One ImageMagick call; a stuck one is ended after five minutes rather than waited on.
const magick = (...a) => execFileSync("magick", a, { encoding: "utf8", maxBuffer: 1 << 26, timeout: 300_000 });
const size = (file) => magick(file, "-format", "%w %h", "info:").trim().split(" ").map(Number);

/** The published set's folder of full pictures, if this script wrote it and by this recipe. */
function lastFull() {
  let text;
  try {
    text = readFileSync(join(OUT, "index.json"), "utf8");
  } catch (error) {
    // No set yet says nothing. Anything else in the way is said: every picture is then made anew.
    if (error.code !== "ENOENT") console.error(`${join(OUT, "index.json")} could not be read (${error.code}): every full picture is made again`);
    return null;
  }
  try {
    const { full = "full/", recipe } = JSON.parse(text);
    return recipe === RECIPE && /^(set-[a-z0-9]{1,20}\/)?full\/$/.test(full) ? join(OUT, full) : null;
  } catch {
    return null; // an index this script did not write
  }
}

/** True while process `pid` is running (one of another user's included). */
function running(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

/**
 * The process number a lock file holds; NaN when there is no such file. One that is there and
 * cannot be read is not a free lock: that is an error, which names the file and the reason.
 */
function holder(file) {
  try {
    return Number(readFileSync(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return NaN;
    throw new Error(`${file} could not be read (${error.code})`, { cause: error });
  }
}

/**
 * Takes OUT for this run, or stops: another build holds it. The lock is written under a name of
 * this run's own and linked into place, so it is there whole, its process number in it, or not
 * at all, and no build reads one half made. One left by a build that was killed is taken away
 * by a rename, which only one of the builds that find it can do; if what that took turns out to
 * be a running build's (one that got there first and locked again), it is put back.
 * Any other failure ends the run, its own lock file removed. A lock it took and could not put
 * back stays under the name it was moved to, which the error gives.
 */
function lock() {
  mkdirSync(OUT, { recursive: true });
  const mine = `${LOCK}.${process.pid}`;
  const stop = (why) => {
    rmSync(mine, { force: true });
    console.error(why);
    process.exit(1);
  };
  const busy = (pid) => stop(`another art build is running here (pid ${pid}, ${LOCK})`);
  try {
    writeFileSync(mine, `${process.pid}\n`);
    for (let tries = 0; tries < 4; tries++) {
      try {
        linkSync(mine, LOCK);
        rmSync(mine);
        return;
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
      }
      const pid = holder(LOCK);
      if (running(pid)) busy(pid);
      const dead = `${mine}.dead`;
      try {
        renameSync(LOCK, dead);
      } catch (error) {
        if (error.code === "ENOENT") continue; // another build took it away first
        throw error;
      }
      // A running build's goes back by a link, which leaves alone a lock a third build has made
      // meanwhile (EEXIST: that one's stands). If the link fails otherwise, or what was taken
      // cannot be read, it goes back by its name: it may be a build's only lock. If that fails
      // too, the error says so, and carries the failure that came first.
      let taken;
      let alive = false;
      try {
        taken = holder(dead);
        alive = running(taken);
        if (alive) linkSync(dead, LOCK);
      } catch (error) {
        if (error.code !== "EEXIST") {
          try {
            renameSync(dead, LOCK);
          } catch (back) {
            throw new Error(`${dead} could not be put back as ${LOCK} (${back.code})`, { cause: error });
          }
          throw error;
        }
      }
      rmSync(dead, { force: true });
      if (alive) busy(taken);
    }
  } catch (error) {
    rmSync(mine, { force: true });
    throw error;
  }
  stop(`${LOCK} keeps changing hands: other art builds are starting here, so this one stops`);
}

/**
 * Puts a full picture at `out` in the new set: the published set's copy when that set is of
 * this recipe and the copy is as new as its source (linked, so it costs no space and keeps its
 * time), otherwise made by `make`.
 */
function fullPicture(out, src, make) {
  const last = LAST_FULL && join(LAST_FULL, basename(out));
  if (!force && last && existsSync(last) && statSync(last).mtimeMs >= statSync(src).mtimeMs) {
    try {
      linkSync(last, out);
    } catch {
      copyFileSync(last, out); // a file system without hard links
    }
    return;
  }
  make(out);
}

// Nothing is made or held until the folder has been read and found to be one this builds from.
let colorSrc, inkSrc;
try {
  ({ color: colorSrc, ink: inkSrc } = plan(pictures(SRC)));
} catch (error) {
  console.error(`${SRC}: ${error.message}`);
  process.exit(1);
}

lock();
// However this run ends from here on (short of being killed outright): its scratch folder goes,
// so do the new set and a half-written index unless they were published, and OUT is let go if
// the lock there is still this run's.
let published = false;
let WORK;
process.on("exit", () => {
  if (WORK) rmSync(WORK, { recursive: true, force: true });
  if (!published) {
    rmSync(join(OUT, "index.json.part"), { force: true });
    rmSync(SET, { recursive: true, force: true });
  }
  // A lock that cannot be read is not known to be this run's, and stays.
  let held;
  try {
    held = holder(LOCK);
  } catch {
    held = NaN;
  }
  if (held === process.pid) rmSync(LOCK, { force: true });
});
// This run's own scratch folder for its tiles.
WORK = mkdtempSync(join(tmpdir(), "fabulartor-art-"));
const LAST_FULL = lastFull();
for (const dir of [join(SET, "full"), join(WORK, "color"), join(WORK, "ink")]) mkdirSync(dir, { recursive: true });

/** Hue (0..1), saturation and lightness of a #rrggbb colour. */
function hsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

const hexes = (txt) => [...txt.matchAll(/#([0-9A-Fa-f]{6})/g)].map((m) => `#${m[1].toLowerCase()}`);

function buildColor(rel) {
  const src = join(SRC, rel);
  const pid = id("c", rel);
  const full = join(SET, "full", `${pid}.webp`);
  const tile = join(WORK, "color", `${pid}.png`);
  const base = [src, "-auto-orient"];
  fullPicture(full, src, (out) => magick(...base, "-resize", `${FULL}x${FULL}>`, "-strip", "-quality", "80", out));
  magick(...base, "-resize", `${TILE}x${TILE}^`, "-gravity", "center", "-extent", `${TILE}x${TILE}`, "-strip", tile);
  const [w, h] = size(full);
  // Five colours the piece is made of, the most saturated first, for paint and light.
  const palette = hexes(magick(tile, "-resize", "48x48", "-colors", "6", "-unique-colors", "-depth", "8", "txt:-"))
    .map((hex) => ({ hex, s: hsl(hex)[1] * (1 - Math.abs(2 * hsl(hex)[2] - 1)) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 5)
    .map((c) => c.hex);
  const mean = hexes(magick(tile, "-resize", "1x1!", "-depth", "8", "txt:-"))[0];
  return { id: pid, a: +(w / h).toFixed(4), p: palette, m: mean, tile };
}

function buildInk(rel) {
  const src = join(SRC, rel);
  const pid = id("k", rel);
  const full = join(SET, "full", `${pid}-ink.webp`);
  const tile = join(WORK, "ink", `${pid}.png`);
  fullPicture(full, src, (out) => {
    // A picture becomes its lines alone: divide out the uneven light on the paper (blurred at a
    // quarter size for speed, then brought back to exactly the picture's size, since a quarter
    // and back again loses a pixel on sides that are not a multiple of four), push the paper to
    // white, then invert, so ink is bright and paper is black. What is see-through in the
    // picture is paper: it is laid on white first, and no transparency goes on from here (the
    // inverting would turn a wholly solid picture wholly clear).
    const gray = join(WORK, "ink", `${pid}-gray.png`);
    magick(src, "-auto-orient", "-resize", `${FULL_INK}x${FULL_INK}>`, "-background", "white", "-alpha", "remove", "-alpha", "off", "-colorspace", "Gray", gray);
    const [gw, gh] = size(gray);
    magick(
      gray,
      "(", "+clone", "-resize", "25%", "-blur", "0x14", "-resize", `${gw}x${gh}!`, ")",
      "-compose", "Divide_Src", "-composite",
      "-level", "58%,93%", "-negate",
      "-strip", "-quality", "78",
      out,
    );
  });
  magick(full, "-resize", `${TILE}x${TILE}^`, "-gravity", "center", "-extent", `${TILE}x${TILE}`, tile);
  const [w, h] = size(full);
  return { id: pid, a: +(w / h).toFixed(4), tile };
}

/**
 * Lay tiles out GRID to a row, left to right and top to bottom, each `side` pixels square, on
 * black: every row the full GRID tiles wide, as many rows as the tiles fill. Built by appending
 * rather than with `montage`, which loads a font even with no labels and fails where no font is
 * installed (a bare container, as in CI).
 */
function grid(tiles, side, out, ...extra) {
  const rows = [];
  for (let r = 0; r * GRID < tiles.length; r++) {
    const row = tiles.slice(r * GRID, (r + 1) * GRID);
    rows.push("(", ...row, "-resize", `${side}x${side}!`, "+append", "-extent", `${GRID * side}x${side}`, ")");
  }
  magick("-background", "black", "-gravity", "NorthWest", ...rows, "-append", "-alpha", "remove", "-alpha", "off", ...extra, out);
}

/** Pack tiles into GRID x GRID atlases in the new set; returns their names as the index gives them. */
function atlases(tiles, name, side, extra = []) {
  const files = [];
  for (let i = 0; i * GRID * GRID < tiles.length; i++) {
    const part = tiles.slice(i * GRID * GRID, (i + 1) * GRID * GRID);
    const file = `${SET_NAME}/${name}-${i}.webp`;
    grid(part, side, join(OUT, file), ...extra, "-quality", "84");
    files.push(file);
  }
  return files;
}

console.log(`art sources: ${SRC}`);
const color = [];
for (const rel of colorSrc) {
  process.stdout.write(`\rcolour ${color.length + 1}/${colorSrc.length} `);
  color.push(buildColor(rel));
}
const ink = [];
for (const rel of inkSrc) {
  process.stdout.write(`\rink ${ink.length + 1}/${inkSrc.length}       `);
  ink.push(buildInk(rel));
}
process.stdout.write("\n");

const atlasColor = atlases(color.map((c) => c.tile), "color", TILE);
const atlasInk = atlases(ink.map((c) => c.tile), "ink", TILE, ["-colorspace", "Gray"]);

// The 3D texture walks round the colour wheel: its slices are the most colourful pieces in
// order of hue, so neighbouring slices blend into each other.
const byHue = color
  .map((c, index) => ({ index, tile: c.tile, hsl: hsl(c.p[0] ?? c.m) }))
  .sort((a, b) => b.hsl[1] - a.hsl[1])
  .slice(0, VOL.depth)
  .sort((a, b) => a.hsl[0] - b.hsl[0]);
grid(byHue.map((c) => c.tile), VOL.size, join(SET, "volume.webp"), "-quality", "86");

const strip = ({ tile: _tile, ...rest }) => rest;
const index = {
  tile: TILE,
  grid: GRID,
  color: color.map(strip),
  ink: ink.map(strip),
  atlasColor,
  atlasInk,
  full: `${SET_NAME}/full/`,
  recipe: RECIPE,
  volume: { file: `${SET_NAME}/volume.webp`, size: VOL.size, depth: byHue.length, order: byHue.map((c) => c.index) },
  ...(credit ? { credit: { text: credit, ...(creditUrl ? { url: creditUrl } : {}) } } : {}),
};
// Everything is made: publish it by replacing the index in one rename, then remove what the
// index no longer names: every older set (no other build is at work here, so none is in use by
// one) and the flat layout of earlier builds. Anything else found in OUT is not this script's.
// Only while OUT is still this run's: a lock that is gone or another's by now (removed by hand,
// say) means another build may be at work here, whose set the clearing below would remove.
if (holder(LOCK) !== process.pid) {
  console.error(`this build no longer holds ${LOCK}, so it publishes nothing`);
  process.exit(1);
}
writeFileSync(join(OUT, "index.json.part"), `${JSON.stringify(index)}\n`);
renameSync(join(OUT, "index.json.part"), join(OUT, "index.json"));
published = true;
const OLD = /^(set-[a-z0-9]{1,20}|full|\.next|volume\.webp|(color|ink)-\d+\.webp)$/;
for (const entry of readdirSync(OUT)) if (entry !== SET_NAME && OLD.test(entry)) rmSync(join(OUT, entry), { recursive: true, force: true });
console.log(`${color.length} colour, ${ink.length} ink, ${atlasColor.length + atlasInk.length} atlases -> public/art`);
