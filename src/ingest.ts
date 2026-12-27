// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// Pictures turned into an art set in the browser: the same index and files scripts/art.mjs
// builds with ImageMagick, made here with a canvas. Used for pictures a visitor adds, which
// never leave the device (they are kept in this browser's IndexedDB until forgotten), and for
// the pictures generate.ts makes when the site has no art of its own.
import { type Corners, flatSize, flatten } from "./flatten";
import { SITE } from "./site";

export type Piece = { id: string; a: number; p: string[]; m: string };
export type Ink = { id: string; a: number };
export type ArtIndex = {
  tile: number;
  grid: number;
  color: Piece[];
  ink: Ink[];
  atlasColor: string[];
  atlasInk: string[];
  /** The folder holding the full pictures, `set-<stamp>/full/` from the build; `full/` when absent. */
  full?: string;
  /** How the build made the full pictures (`RECIPE` in scripts/art.mjs). Only the build reads it. */
  recipe?: number;
  volume: { file: string; size: number; depth: number; order: number[] };
  credit?: { text: string; url?: string };
};
/**
 * Where the art on show came from: added by this visitor, built for the site, or made up here; or
 * missing, when the site's own did not come and the site makes none up (VITE_SITE_MADE_UP=off).
 */
export type ArtFrom = "yours" | "built" | "generated" | "missing";
export type ArtSet = { index: ArtIndex; from: ArtFrom; url: (file: string) => string };
export type Made = { index: ArtIndex; files: Map<string, Blob> };
export type Picture = Blob | HTMLCanvasElement;

const TILE = 256;
const GRID = 8;
const VOL = { size: 128, depth: 64 };
/** The longest side a piece is shown at. */
export const FULL = 1400;
const FULL_INK = 1200;
/** Most pieces a visitor can add at once: the tiles alone take a quarter of a megabyte each. */
export const MAX_YOURS = 128;
/** The largest picture file read, and the most pixels decoded: past these a picture is skipped. */
const MAX_BYTES = 64 * 1024 * 1024;
const MAX_PIXELS = 100_000_000;
/** The most bytes one batch may hold in all: past this the batch is refused before any is read. */
const MAX_TOTAL = 512 * 1024 * 1024;

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no 2D canvas");
  return [c, ctx];
}

type Drawable = ImageBitmap | HTMLCanvasElement;

/** The picture no larger than `max` on its longest side (never enlarged). */
function fit(src: Drawable, max: number): HTMLCanvasElement {
  const k = Math.min(1, max / Math.max(src.width, src.height));
  const [c, ctx] = canvas(src.width * k, src.height * k);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** The middle square of the picture, `size` on a side. */
function cover(src: Drawable, size: number): HTMLCanvasElement {
  const side = Math.min(src.width, src.height);
  const [c, ctx] = canvas(size, size);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, (src.width - side) / 2, (src.height - side) / 2, side, side, 0, 0, size, size);
  return c;
}

function encode(c: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((done, fail) => c.toBlob((blob) => (blob ? done(blob) : fail(new Error("the picture could not be encoded"))), "image/webp", quality));
}

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/** Hue (0..1), saturation and lightness of a #rrggbb colour. */
export function hsl(color: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

/** Five colours the tile is made of, the most saturated first, and its mean colour. */
function colours(tile: HTMLCanvasElement): { p: string[]; m: string } {
  const [, ctx] = canvas(48, 48);
  ctx.drawImage(tile, 0, 0, 48, 48);
  const px = ctx.getImageData(0, 0, 48, 48).data;
  const n = px.length / 4;
  const mean = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) mean[k] += px[i * 4 + k] / n;
  // Six clusters by k-means, seeded from pixels spread evenly through the tile.
  const centres = Array.from({ length: 6 }, (_, j) => {
    const i = Math.floor(((j + 0.5) / 6) * n) * 4;
    return [px[i], px[i + 1], px[i + 2]];
  });
  const owner = new Uint8Array(n);
  for (let round = 0; round < 8; round++) {
    const sum = centres.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      let best = 0;
      let gap = Infinity;
      for (let j = 0; j < centres.length; j++) {
        const d = (px[i * 4] - centres[j][0]) ** 2 + (px[i * 4 + 1] - centres[j][1]) ** 2 + (px[i * 4 + 2] - centres[j][2]) ** 2;
        if (d < gap) [gap, best] = [d, j];
      }
      owner[i] = best;
      for (let k = 0; k < 3; k++) sum[best][k] += px[i * 4 + k];
      sum[best][3]++;
    }
    sum.forEach((s, j) => {
      if (s[3]) centres[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
    });
  }
  const used = [...new Set(owner)].map((j) => hex(centres[j][0], centres[j][1], centres[j][2]));
  const p = [...new Set(used)]
    .map((h) => {
      const [, s, l] = hsl(h);
      return { h, score: s * (1 - Math.abs(2 * l - 1)) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((c) => c.h);
  return { p, m: hex(mean[0], mean[1], mean[2]) };
}

/** Blur a grey image in place: three box passes each way, close to a Gaussian of `sigma`. */
function blur(v: Float32Array, w: number, h: number, sigma: number): void {
  const r = Math.max(1, Math.round(Math.sqrt((12 * sigma * sigma) / 3 + 1) / 2));
  const tmp = new Float32Array(v.length);
  const pass = (src: Float32Array, dst: Float32Array, len: number, lines: number, step: number, stride: number) => {
    for (let line = 0; line < lines; line++) {
      const o = line * stride;
      let acc = 0;
      for (let i = -r; i <= r; i++) acc += src[o + Math.min(len - 1, Math.max(0, i)) * step];
      for (let i = 0; i < len; i++) {
        dst[o + i * step] = acc / (2 * r + 1);
        acc += src[o + Math.min(len - 1, i + r + 1) * step] - src[o + Math.max(0, i - r) * step];
      }
    }
  };
  for (let k = 0; k < 3; k++) {
    pass(v, tmp, w, h, 1, w);
    pass(tmp, v, h, w, w, 1);
  }
}

/** A picture as its lines alone: divide out uneven light, push the paper to white, invert. */
function lines(src: Drawable): HTMLCanvasElement {
  const c = fit(src, FULL_INK);
  const ctx = c.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const grey = new Float32Array(c.width * c.height);
  for (let i = 0; i < grey.length; i++) grey[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
  // The light on the paper: a quarter-size copy, blurred, read back at full size.
  const qw = Math.max(1, Math.round(c.width / 4));
  const qh = Math.max(1, Math.round(c.height / 4));
  const small = new Float32Array(qw * qh);
  for (let y = 0; y < qh; y++) {
    for (let x = 0; x < qw; x++) small[y * qw + x] = grey[Math.min(c.height - 1, y * 4) * c.width + Math.min(c.width - 1, x * 4)];
  }
  blur(small, qw, qh, 14);
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      const i = y * c.width + x;
      const light = small[Math.min(qh - 1, y >> 2) * qw + Math.min(qw - 1, x >> 2)];
      const flat = Math.min(1, grey[i] / Math.max(light, 1e-3));
      const level = Math.min(1, Math.max(0, (flat - 0.58) / (0.93 - 0.58)));
      const v = Math.round((1 - level) * 255);
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
      d[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * Pack tiles into atlases of up to GRID x GRID on black: always GRID tiles wide, as many rows as
 * the tiles fill, the same shape the build's `grid` makes (scripts/art.mjs).
 */
async function atlases(tiles: HTMLCanvasElement[], name: string, size: number, files: Map<string, Blob>): Promise<string[]> {
  const names: string[] = [];
  for (let i = 0; i * GRID * GRID < tiles.length; i++) {
    const part = tiles.slice(i * GRID * GRID, (i + 1) * GRID * GRID);
    const [c, ctx] = canvas(GRID * size, Math.ceil(part.length / GRID) * size);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, c.width, c.height);
    part.forEach((tile, k) => ctx.drawImage(tile, (k % GRID) * size, Math.floor(k / GRID) * size, size, size));
    const file = `${name}-${i}.webp`;
    files.set(file, await encode(c, 0.84));
    names.push(file);
  }
  return names;
}

/**
 * A picture's width and height from its header, for PNG, JPEG, GIF and WebP; null for any other
 * kind or a header not found. Read before decoding, so a small file of one of those kinds that
 * claims a huge picture is refused before the browser sets memory aside for it. A picture of
 * any other kind is measured only once the browser has decoded it (see `bitmap`).
 */
export async function headerSize(blob: Blob): Promise<[number, number] | null> {
  const b = new Uint8Array(await blob.slice(0, 1 << 18).arrayBuffer());
  const has = (i: number, n: number) => i + n <= b.length;
  const le16 = (i: number) => b[i] | (b[i + 1] << 8);
  const be32 = (i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  const tag = (i: number) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
  if (has(0, 24) && be32(0) === 0x89504e47) return [be32(16), be32(20)]; // PNG: IHDR
  if (has(0, 10) && tag(0) === "GIF8") return [le16(6), le16(8)]; // GIF: the logical screen
  if (has(0, 30) && tag(0) === "RIFF" && tag(8) === "WEBP") {
    const at24 = (i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
    if (tag(12) === "VP8X") return [1 + at24(24), 1 + at24(27)]; // the canvas
    if (tag(12) === "VP8L") return [1 + (le16(21) & 0x3fff), 1 + (((b[22] >> 6) | (b[23] << 2) | (b[24] << 10)) & 0x3fff)];
    if (tag(12) === "VP8 ") return [le16(26) & 0x3fff, le16(28) & 0x3fff];
    return null;
  }
  if (has(0, 2) && b[0] === 0xff && b[1] === 0xd8) {
    // JPEG: walk the segments to the first start-of-frame, which holds height then width. What
    // comes before the frame (a colour profile, a phone's depth map, fill bytes) can run to any
    // length, so the walk reads on through the file, a piece at a time, and ends at the frame,
    // at the end of the image or the start of its scan, or at the end of the file.
    let part = b;
    let at = 0; // where in the file `part` begins
    for (let i = 2; i < blob.size; ) {
      if (i - at + 9 > part.length && at + part.length < blob.size) {
        part = new Uint8Array(await blob.slice(i, i + (1 << 16)).arrayBuffer());
        at = i;
      }
      const k = i - at;
      if (k + 4 > part.length || part[k] !== 0xff) return null;
      const marker = part[k + 1];
      if (marker === 0xff) i += 1; // a fill byte
      else if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return k + 9 > part.length ? null : [(part[k + 7] << 8) | part[k + 8], (part[k + 5] << 8) | part[k + 6]];
      } else if (marker === 0xd9 || marker === 0xda) return null; // the image ends, or its scan begins, with no frame
      else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) i += 2; // no length
      else i += 2 + ((part[k + 2] << 8) | part[k + 3]);
    }
  }
  return null;
}

/**
 * The picture decoded, or null when it is too large to read or this browser cannot read it. Too
 * large is more than MAX_BYTES, or more than MAX_PIXELS: by its header where `headerSize` reads
 * one, before anything is decoded; for any other kind, by the decoded picture, which is then let
 * go at once (the browser's own limits are all that bound that one decode).
 */
async function bitmap(src: Picture): Promise<ImageBitmap | null> {
  if (src instanceof Blob) {
    if (src.size > MAX_BYTES) return null;
    const said = await headerSize(src).catch(() => null);
    if (said && said[0] * said[1] > MAX_PIXELS) return null;
  }
  const bmp = await (src instanceof Blob ? createImageBitmap(src, { imageOrientation: "from-image" }) : createImageBitmap(src)).catch(() => null);
  if (bmp && bmp.width * bmp.height > MAX_PIXELS) {
    bmp.close();
    return null;
  }
  return bmp;
}

/** What `corners` cut from the picture, flat, at most `max` pixels a side (never enlarged). */
function cut(src: Drawable, corners: Corners, max: number): HTMLCanvasElement {
  const whole = flatSize(corners, src.width, src.height);
  const k = Math.min(1, max / Math.max(...whole));
  // Only the part they are in is drawn, each way at most twice the longer side of what comes of it: a photo can be many times that.
  const [left, top] = [0, 1].map((n) => Math.min(...corners.map((at) => at[n])));
  const [wide, tall] = [0, 1].map((n) => Math.max(...corners.map((at) => at[n])) - [left, top][n]);
  const [from, ctx] = canvas(src.width * wide * k, src.height * tall * k);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, src.width * left, src.height * top, src.width * wide, src.height * tall, 0, 0, from.width, from.height);
  const inside = corners.map(([x, y]) => [(x - left) / wide, (y - top) / tall]) as unknown as Corners;
  const [to, on] = canvas(whole[0] * k, whole[1] * k);
  const made = flatten(ctx.getImageData(0, 0, from.width, from.height), inside, [to.width, to.height]);
  on.putImageData(new ImageData(made.data as Uint8ClampedArray<ArrayBuffer>, made.width, made.height), 0, 0);
  return to;
}

/** The picture, or what `corners` cut from it, as a small copy at most `max` pixels a side, for a page that only lists it; null when this browser cannot show it. */
export async function small(src: Blob, max: number, corners?: Corners): Promise<Blob | null> {
  const bmp = await bitmap(src);
  if (!bmp) return null;
  try {
    return await encode(corners ? cut(bmp, corners, max) : fit(bmp, max), 0.8);
  } finally {
    bmp.close();
  }
}

/** The picture to work on, at most `max` pixels a side, with the size it really is; null when this browser cannot show it. */
export async function opened(src: Blob, max: number): Promise<{ canvas: HTMLCanvasElement; width: number; height: number } | null> {
  const bmp = await bitmap(src);
  if (!bmp) return null;
  try {
    return { canvas: fit(bmp, max), width: bmp.width, height: bmp.height };
  } finally {
    bmp.close();
  }
}

/** A breath between pictures, so the page keeps drawing while the set is made. */
const breathe = () => new Promise((done) => window.setTimeout(done, 0));

/**
 * Make an art set from pictures. `ink` are line drawings; when there are none, every colour
 * piece also gives a line drawing of itself. Pictures this browser cannot read, and any larger
 * than MAX_BYTES or MAX_PIXELS, are skipped and counted. `onStep(done, total)` reports progress.
 */
export async function make(color: Picture[], ink: Picture[], onStep: (done: number, total: number) => void = () => {}): Promise<Made & { skipped: number }> {
  if (!color.length) throw new Error("no pictures");
  if (color.length > MAX_YOURS || ink.length > MAX_YOURS) throw new Error(`at most ${MAX_YOURS} pictures at once`);
  const bytes = [...color, ...ink].reduce((sum, src) => sum + (src instanceof Blob ? src.size : 0), 0);
  if (bytes > MAX_TOTAL) throw new Error(`more than ${MAX_TOTAL / 2 ** 20} MiB of pictures at once, so choose fewer`);
  const files = new Map<string, Blob>();
  const ownInk = ink.length > 0;
  const total = color.length + ink.length + 2;
  let done = 0;
  let skipped = 0;
  const pieces: Piece[] = [];
  const colorTiles: HTMLCanvasElement[] = [];
  const inks: Ink[] = [];
  const inkTiles: HTMLCanvasElement[] = [];

  const addInk = async (src: Drawable) => {
    const full = lines(src);
    const id = `k${inks.length}`;
    files.set(`full/${id}-ink.webp`, await encode(full, 0.78));
    inks.push({ id, a: +(full.width / full.height).toFixed(4) });
    inkTiles.push(cover(full, TILE));
  };

  for (const src of color) {
    onStep(done++, total);
    const bmp = await bitmap(src);
    if (!bmp) {
      skipped++;
      continue;
    }
    // A picture that decodes but cannot be made into art stops the batch with its error (the
    // browser cannot write WebP, say); the decoded picture is let go either way.
    try {
      const full = fit(bmp, FULL);
      const tile = cover(bmp, TILE);
      const id = `c${pieces.length}`;
      files.set(`full/${id}.webp`, await encode(full, 0.8));
      pieces.push({ id, a: +(full.width / full.height).toFixed(4), ...colours(tile) });
      colorTiles.push(tile);
      if (!ownInk) await addInk(bmp);
    } finally {
      bmp.close();
    }
    await breathe();
  }
  for (const src of ink) {
    onStep(done++, total);
    const bmp = await bitmap(src);
    if (!bmp) {
      skipped++;
      continue;
    }
    // As with colour: a drawing that decodes but cannot be made stops the batch with its error.
    try {
      await addInk(bmp);
    } finally {
      bmp.close();
    }
    await breathe();
  }
  if (!pieces.length) throw new Error("none of those pictures could be read here");
  // Every world draws lines too: a set whose drawings were all skipped is no set.
  if (!inks.length) throw new Error("none of the drawings could be read here");

  onStep(done++, total);
  const atlasColor = await atlases(colorTiles, "color", TILE, files);
  const atlasInk = await atlases(inkTiles, "ink", TILE, files);

  // The 3D texture walks round the colour wheel: its slices are the most colourful pieces in
  // order of hue, so neighbouring slices blend into each other.
  onStep(done++, total);
  const byHue = pieces
    .map((piece, index) => ({ index, hsl: hsl(piece.p[0] ?? piece.m) }))
    .sort((a, b) => b.hsl[1] - a.hsl[1])
    .slice(0, VOL.depth)
    .sort((a, b) => a.hsl[0] - b.hsl[0]);
  const vol = await atlases(
    byHue.map((c) => colorTiles[c.index]),
    "volume",
    VOL.size,
    files,
  );
  files.set("volume.webp", files.get(vol[0]) as Blob);
  files.delete(vol[0]);
  onStep(total, total);

  const index: ArtIndex = {
    tile: TILE,
    grid: GRID,
    color: pieces,
    ink: inks,
    atlasColor,
    atlasInk,
    volume: { file: "volume.webp", size: VOL.size, depth: byHue.length, order: byHue.map((c) => c.index) },
  };
  return { index, files, skipped };
}

/** An art set served from memory: each file gets an object URL the first time it is wanted. */
export function fromMemory(made: Made, from: ArtFrom): ArtSet {
  const urls = new Map<string, string>();
  return {
    index: made.index,
    from,
    url(file) {
      let url = urls.get(file);
      if (!url) {
        const blob = made.files.get(file);
        if (!blob) throw new Error(`no ${file} in this art`);
        url = URL.createObjectURL(blob);
        urls.set(file, url);
      }
      return url;
    },
  };
}

// --- the visitor's own art, kept in this browser ------------------------------------------------

const DB = SITE.key;
const STORE = "art";
const KEY = "yours";

function open(): Promise<IDBDatabase> {
  return new Promise((done, fail) => {
    const request = indexedDB.open(DB, 1);
    // Once blocked the caller has been told no, so a database that opens after all is closed.
    // (An open is blocked only when it must change the version while another connection stays
    // open. This one asks for version 1 alone, so its only change is making the database, when
    // no other connection can be: as things are it is never blocked, and this is for a later
    // version.)
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => (blocked ? request.result.close() : done(request.result));
    request.onerror = () => fail(request.error);
    request.onblocked = () => {
      blocked = true;
      fail(new Error("another tab of this page holds your art open: close it and try again"));
    };
  });
}

/**
 * One request in its own transaction. It settles when the transaction does, so a write is
 * reported only once it is committed, and a transaction aborted for any reason (the disk full,
 * the store cleared under it) rejects rather than leaving the caller waiting.
 */
function run<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((done, fail) => {
        const transaction = db.transaction(STORE, mode);
        const request = act(transaction.objectStore(STORE));
        transaction.oncomplete = () => done(request.result);
        transaction.onabort = () => fail(transaction.error ?? request.error ?? new Error("your art could not be kept or read"));
      }).finally(() => db.close()),
  );
}

/** Keep a visitor's art in this browser; the next load shows it. */
export function keepYours(made: Made): Promise<unknown> {
  return run("readwrite", (store) => store.put({ index: made.index, files: [...made.files] }, KEY));
}

/** The visitor's art, if they added some and it is still a set this page made. */
export async function yours(): Promise<ArtSet | null> {
  if (typeof indexedDB === "undefined") return null;
  // Storage that cannot be opened or read (private mode, refused) means no art kept: a visit
  // neither fails nor waits on it, and the page shows the site's set (`kept` in art.ts, which
  // takes a rejection the same way). The visitor's own acts, keeping and forgetting, do reject.
  const kept: unknown = await run("readonly", (store) => store.get(KEY)).catch(() => null);
  if (!kept || typeof kept !== "object") return null;
  const { index, files } = kept as { index?: unknown; files?: unknown };
  const pairs = Array.isArray(files) ? files : [];
  const whole = pairs.every((pair) => Array.isArray(pair) && typeof pair[0] === "string" && pair[1] instanceof Blob);
  if (!index || typeof index !== "object" || !pairs.length || !whole) return null;
  return fromMemory({ index: index as ArtIndex, files: new Map(pairs as [string, Blob][]) }, "yours");
}

/** Forget the visitor's art; the next load shows the site's own again. */
export function forgetYours(): Promise<unknown> {
  return run("readwrite", (store) => store.delete(KEY));
}
