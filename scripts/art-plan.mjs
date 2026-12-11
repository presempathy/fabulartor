// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// Which pictures in a folder become which pieces, and their names: the part of the art build
// that needs no ImageMagick (art.mjs does the rest).
import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";

// WebGL 2 promises at least 256 layers in an array texture, so a set holds no more than that.
export const MAX = 256;
export const PICTURES = new Set([".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".tif", ".tiff", ".gif", ".avif", ".bmp"]);

/** Every picture under `src`, sorted, as paths relative to it. Hidden files and folders are skipped. */
export function pictures(src, dir = src) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...pictures(src, path));
    else if (PICTURES.has(extname(entry.name).toLowerCase())) out.push(relative(src, path));
  }
  return out.sort();
}

/** A piece's name: a hash of its path, so no file name reaches the site. */
export const id = (prefix, rel) => prefix + createHash("sha256").update(rel).digest("hex").slice(0, 12);

/**
 * Splits the pictures into colour pieces and line drawings: those in a top-level `ink/` folder
 * are drawings, and with none, every colour piece is also drawn as lines. Every picture is used,
 * so a folder over the cap is refused rather than cut short.
 */
export function plan(all) {
  const isInk = (rel) => rel.split(sep)[0] === "ink";
  const color = all.filter((rel) => !isInk(rel));
  const inkOwn = all.filter(isInk);
  if (!all.length) throw new Error("no pictures here");
  if (!color.length) throw new Error("only line drawings (ink/): a set needs at least one colour picture outside ink/");
  for (const [list, what] of [[color, "colour"], [inkOwn, "ink"]]) {
    if (list.length > MAX) {
      throw new Error(`${list.length} ${what} pictures; a set holds at most ${MAX} (the layers WebGL 2 promises in an array texture), so use a smaller folder`);
    }
  }
  return { color, ink: inkOwn.length ? inkOwn : color };
}
