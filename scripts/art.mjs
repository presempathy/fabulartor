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
import { existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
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
// Atlases and the index are made here and moved into OUT only once every one of them is made;
// pictures no longer named are removed only after that. A run that fails before then leaves
// the last set whole (with at most some new full pictures beside it, which the next run reuses).
const NEXT = join(OUT, ".next");
// This run's own scratch folder, so two runs never share tiles.
const WORK = mkdtempSync(join(tmpdir(), "fabulartor-art-"));
const TILE = 256; // side of one square tile
const GRID = 8; // tiles per atlas row and column
const VOL = { size: 128, depth: 64 }; // the 3D texture: depth slices of size x size
const FULL = 1400; // longest side of a full colour picture
const FULL_INK = 1200;
// One ImageMagick call; a stuck one is ended after five minutes rather than waited on.
const magick = (...a) => execFileSync("magick", a, { encoding: "utf8", maxBuffer: 1 << 26, timeout: 300_000 });
const size = (file) => magick(file, "-format", "%w %h", "info:").trim().split(" ").map(Number);
// Writes `out` under a temporary name and renames it into place, so a call that fails or times
// out never leaves a part-written picture the next run would take as up to date.
function writeAs(out, ...a) {
  const part = out.replace(/\.webp$/, ".part.webp");
  magick(...a, part);
  renameSync(part, out);
}

let colorSrc, inkSrc;
try {
  ({ color: colorSrc, ink: inkSrc } = plan(pictures(SRC)));
} catch (error) {
  console.error(`${SRC}: ${error.message}`);
  process.exit(1);
}

rmSync(NEXT, { recursive: true, force: true });
for (const dir of [NEXT, join(OUT, "full"), join(WORK, "color"), join(WORK, "ink")]) mkdirSync(dir, { recursive: true });

const stale = (out, src) => force || !existsSync(out) || statSync(out).mtimeMs < statSync(src).mtimeMs;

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
  const full = join(OUT, "full", `${pid}.webp`);
  const tile = join(WORK, "color", `${pid}.png`);
  const base = [src, "-auto-orient"];
  if (stale(full, src)) writeAs(full, ...base, "-resize", `${FULL}x${FULL}>`, "-strip", "-quality", "80");
  if (stale(tile, src)) {
    magick(...base, "-resize", `${TILE}x${TILE}^`, "-gravity", "center", "-extent", `${TILE}x${TILE}`, "-strip", tile);
  }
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
  const full = join(OUT, "full", `${pid}-ink.webp`);
  const tile = join(WORK, "ink", `${pid}.png`);
  if (stale(full, src)) {
    // A picture becomes its lines alone: divide out the uneven light on the paper (blurred at a
    // quarter size for speed, then brought back to exactly the picture's size, since a quarter
    // and back again loses a pixel on sides that are not a multiple of four), push the paper to
    // white, then invert, so ink is bright and paper is black.
    const gray = join(WORK, "ink", `${pid}-gray.png`);
    magick(src, "-auto-orient", "-resize", `${FULL_INK}x${FULL_INK}>`, "-colorspace", "Gray", gray);
    const [gw, gh] = size(gray);
    writeAs(
      full,
      gray,
      "(", "+clone", "-resize", "25%", "-blur", "0x14", "-resize", `${gw}x${gh}!`, ")",
      "-compose", "Divide_Src", "-composite",
      "-level", "58%,93%", "-negate",
      "-strip", "-quality", "78",
    );
  }
  if (stale(tile, src)) magick(full, "-resize", `${TILE}x${TILE}^`, "-gravity", "center", "-extent", `${TILE}x${TILE}`, tile);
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

/** Pack tiles into GRID x GRID atlases; returns the file names. */
function atlases(tiles, name, side, extra = []) {
  const files = [];
  for (let i = 0; i * GRID * GRID < tiles.length; i++) {
    const part = tiles.slice(i * GRID * GRID, (i + 1) * GRID * GRID);
    const file = `${name}-${i}.webp`;
    grid(part, side, join(NEXT, file), ...extra, "-quality", "84");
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
grid(byHue.map((c) => c.tile), VOL.size, join(NEXT, "volume.webp"), "-quality", "86");

const strip = ({ tile: _tile, ...rest }) => rest;
const index = {
  tile: TILE,
  grid: GRID,
  color: color.map(strip),
  ink: ink.map(strip),
  atlasColor,
  atlasInk,
  volume: { file: "volume.webp", size: VOL.size, depth: byHue.length, order: byHue.map((c) => c.index) },
  ...(credit ? { credit: { text: credit, ...(creditUrl ? { url: creditUrl } : {}) } } : {}),
};
// Everything is made: move the new atlases in over the old (a rename replaces a file whole),
// then the index that names them, and only then remove what nothing names any more.
writeFileSync(join(NEXT, "index.json"), `${JSON.stringify(index)}\n`);
const atlasNames = new Set([...atlasColor, ...atlasInk]);
for (const file of readdirSync(NEXT)) if (file !== "index.json") renameSync(join(NEXT, file), join(OUT, file));
renameSync(join(NEXT, "index.json"), join(OUT, "index.json"));
for (const file of readdirSync(OUT)) if (/^(color|ink)-\d+\.webp$/.test(file) && !atlasNames.has(file)) rmSync(join(OUT, file));
// Full pictures of pieces no longer in the folder would only be served for nothing.
const keep = new Set([...color.map((c) => `${c.id}.webp`), ...ink.map((c) => `${c.id}-ink.webp`)]);
for (const file of readdirSync(join(OUT, "full"))) if (!keep.has(file)) rmSync(join(OUT, "full", file));
rmSync(NEXT, { recursive: true, force: true });
rmSync(WORK, { recursive: true, force: true });
console.log(`${color.length} colour, ${ink.length} ink, ${atlasColor.length + atlasInk.length} atlases -> public/art`);
