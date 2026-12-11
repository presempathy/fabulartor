// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The art as textures. Three forms, made by scripts/art.mjs or, in the browser, by ingest.ts:
//   - `color` and `ink`: every piece as a small square tile, stacked into array textures, so a
//     shader can show any piece by number;
//   - `volume`: up to sixty-four of the most colourful pieces stacked into a real 3D texture,
//     in order of hue, so anything can be carved out of a solid block of paintings;
//   - `hero(i)`: the full picture of one piece, loaded when a world wants to show it large.
// The art itself comes from the first of these that has some:
//   1. pictures this visitor added, kept in this browser (ingest.ts);
//   2. the set built for the site into public/art/ (scripts/art.mjs);
//   3. pictures made up here (generate.ts), unless the site makes none up (VITE_SITE_MADE_UP=off):
//      then there is no art, and the page says it did not load.
// It is settled before any world is loaded (the await below), because the worlds write the
// number of pieces into their shaders.
import {
  ClampToEdgeWrapping,
  Data3DTexture,
  DataArrayTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MirroredRepeatWrapping,
  RedFormat,
  RGBAFormat,
  SRGBColorSpace,
  Texture,
  UnsignedByteType,
} from "three";
import { generated } from "./generate";
import { headerSize, yours, type ArtIndex, type ArtSet } from "./ingest";
import { SITE } from "./site";
import { S } from "./state";

export type { Ink, Piece } from "./ingest";

/** The set built for the site, if there is one in public/art/. */
async function built(): Promise<ArtSet | null> {
  const base = `${import.meta.env.BASE_URL}art/`;
  // A server that never answers costs the visit ten seconds, then the page goes on without it.
  const response = await fetch(`${base}index.json`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
  // A dev server answers a missing file with the page itself: only JSON is an index.
  if (!response?.ok || !response.headers.get("content-type")?.includes("json")) return null;
  const index = (await response.json().catch(() => null)) as ArtIndex | null;
  return usable(index) ? { index, from: "built", url: (file) => base + file } : null;
}

/** An index every world can draw from: at least one colour piece and one drawing. */
const usable = (index: ArtIndex | null | undefined): index is ArtIndex => !!index?.color?.length && !!index.ink?.length;

/** The visitor's own set, when it is one the worlds can draw from. */
async function kept(): Promise<ArtSet | null> {
  const set = await yours().catch(() => null);
  return set && usable(set.index) ? set : null;
}

/** What the page does not have: the reason it gives when no art came and none is made up. */
const MISSING = "this site's art is missing";

/**
 * No art: one blank piece of each kind, so the worlds, which read the index as they load, still
 * load. Its files are never there: the first the page asks for fails with MISSING, which App
 * shows on its veil.
 */
function missing(): ArtSet {
  const index: ArtIndex = {
    tile: 256,
    grid: 8,
    color: [{ id: "missing", a: 1, p: ["#000000"], m: "#000000" }],
    ink: [{ id: "missing", a: 1 }],
    atlasColor: ["color-0.webp"],
    atlasInk: ["ink-0.webp"],
    volume: { file: "volume.webp", size: 128, depth: 1, order: [0] },
  };
  return {
    index,
    from: "missing",
    url: () => {
      throw new Error(MISSING);
    },
  };
}

/** The pictures made up here, which every world must be able to draw from. */
async function madeUp(): Promise<ArtSet> {
  const set = await generated();
  if (!usable(set.index)) throw new Error("the made-up art has no pieces");
  return set;
}

// A site that does not take visitors' pictures shows its own, whatever a browser kept before.
// One that makes none up says its own did not come rather than show pictures that are not its.
const SET: ArtSet = (SITE.yourArt ? await kept() : null) ?? (await built()) ?? (SITE.madeUp ? await madeUp() : missing());

export const ART = SET.index;
/** Where the art on show came from: "yours", "built", "generated" or "missing". */
export const ART_FROM = SET.from;

export const N_COLOR = ART.color.length;
/**
 * Where the full pictures are: the folder of the set the index names (`set-<stamp>/full/`, as
 * scripts/art.mjs writes it), or `full/` for an index with none. Any other value is not used,
 * and the pieces keep their blanks.
 */
const FULL_DIR = ART.full === undefined ? "full/" : /^(set-[a-z0-9]{1,20}\/)?full\/$/.test(ART.full) ? ART.full : null;
export const N_INK = ART.ink.length;

/** The largest atlas or volume file read, and the widest and tallest one decoded. */
const MAX_FILE = 64 * 1024 * 1024;
const MAX_SIDE = 8192;

/**
 * A file of the set as a decoded picture. Its download is given thirty seconds; reading its
 * header and decoding it, which follow, have no limit of their own. Refused past MAX_FILE
 * bytes: unread when the server says it is longer, otherwise part way through the read. Refused
 * past MAX_SIDE pixels a side: before it is decoded when its header gives its size (PNG, JPEG,
 * GIF and WebP, which is every kind a set is built from), otherwise once decoded, the decoded
 * picture being let go at once. `flip` turns it upside down, the way a texture made from it
 * wants it.
 */
async function picture(file: string, flip = false): Promise<ImageBitmap> {
  const response = await fetch(SET.url(file), { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  if (!response.body) throw new Error(`${file}: no body`);
  if (Number(response.headers.get("content-length")) > MAX_FILE) {
    // Said to be too long: given up on rather than left for the browser to read.
    await response.body.cancel().catch(() => undefined);
    throw new Error(`${file}: more than ${MAX_FILE} bytes`);
  }
  const reader = response.body.getReader();
  const parts: BlobPart[] = [];
  let read = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    read += value.byteLength;
    if (read > MAX_FILE) {
      await reader.cancel().catch(() => undefined);
      throw new Error(`${file}: more than ${MAX_FILE} bytes`);
    }
    parts.push(value as Uint8Array<ArrayBuffer>);
  }
  const blob = new Blob(parts);
  const large = (width: number, height: number) => new Error(`${file}: ${width} x ${height} is larger than this page reads`);
  const [width, height] = (await headerSize(blob)) ?? [0, 0];
  if (width > MAX_SIDE || height > MAX_SIDE) throw large(width, height);
  const bitmap = await createImageBitmap(blob, flip ? { imageOrientation: "flipY" } : {});
  if (bitmap.width > MAX_SIDE || bitmap.height > MAX_SIDE) {
    bitmap.close();
    throw large(bitmap.width, bitmap.height);
  }
  return bitmap;
}

/** An atlas or the volume as pixels, `scale` times its size. */
async function pixels(file: string, scale = 1): Promise<ImageData> {
  const bitmap = await picture(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("no 2D canvas");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  } finally {
    bitmap.close();
  }
}

/** Copy the tiles of some atlases into one stack, bottom row first (the way textures want it). */
async function stack(files: string[], count: number, tile: number, channels: 1 | 4, onStep: () => void): Promise<Uint8Array> {
  const grid = ART.grid;
  const out = new Uint8Array(tile * tile * channels * count);
  for (let f = 0; f < files.length; f++) {
    const scale = tile / ART.tile;
    const img = await pixels(files[f], scale);
    for (let k = 0; k < grid * grid; k++) {
      const layer = f * grid * grid + k;
      if (layer >= count) break;
      const gx = (k % grid) * tile;
      const gy = Math.floor(k / grid) * tile;
      for (let y = 0; y < tile; y++) {
        const from = ((gy + y) * img.width + gx) * 4;
        const to = (layer * tile * tile + (tile - 1 - y) * tile) * channels;
        if (channels === 4) {
          out.set(img.data.subarray(from, from + tile * 4), to);
        } else {
          for (let x = 0; x < tile; x++) out[to + x] = img.data[from + x * 4];
        }
      }
    }
    onStep();
  }
  return out;
}

class Bank {
  color!: DataArrayTexture;
  ink!: DataArrayTexture;
  volume!: Data3DTexture;
  private heroes = new Map<number, { texture: Texture; ready: boolean; used: number }>();
  private blanks = new Map<number, DataTexture>();

  async load(onProgress: (p: number) => void): Promise<void> {
    // Phones get half-size tiles: a quarter of the memory, and the screen is small anyway.
    const tile = S.mobile ? ART.tile / 2 : ART.tile;
    const steps = ART.atlasColor.length + ART.atlasInk.length + 1;
    let done = 0;
    const step = () => onProgress(++done / steps);

    // The index says how large everything is; check it before any memory is set aside for it.
    // A tile is halved on a phone, so it must be even; a stack holds 1 to 256 layers (what WebGL
    // 2 promises an array texture); every atlas is named by a string.
    const { size, depth, file } = ART.volume ?? {};
    const whole = (n: unknown, lo: number, hi: number): n is number => Number.isInteger(n) && (n as number) >= lo && (n as number) <= hi;
    const names = (list: unknown) => Array.isArray(list) && list.length > 0 && list.every((f) => typeof f === "string");
    if (
      !whole(ART.tile, 16, 1024) || ART.tile % 2 !== 0 || !whole(ART.grid, 1, 16) || !whole(size, 8, 512) || !whole(depth, 1, 64) ||
      typeof file !== "string" || !whole(N_COLOR, 1, 256) || !whole(N_INK, 1, 256) || !names(ART.atlasColor) || !names(ART.atlasInk)
    ) {
      throw new Error("the art index gives sizes this page cannot use");
    }

    const color = new DataArrayTexture(await stack(ART.atlasColor, N_COLOR, tile, 4, step), tile, tile, N_COLOR);
    color.format = RGBAFormat;
    color.colorSpace = SRGBColorSpace;
    this.finish(color);

    const ink = new DataArrayTexture(await stack(ART.atlasInk, N_INK, tile, 1, step), tile, tile, N_INK);
    ink.format = RedFormat;
    this.finish(ink);

    const img = await pixels(file);
    const vol = new Uint8Array(size * size * depth * 4);
    for (let k = 0; k < depth; k++) {
      const gx = (k % ART.grid) * size;
      const gy = Math.floor(k / ART.grid) * size;
      for (let y = 0; y < size; y++) {
        const from = ((gy + y) * img.width + gx) * 4;
        vol.set(img.data.subarray(from, from + size * 4), (k * size * size + (size - 1 - y) * size) * 4);
      }
    }
    const volume = new Data3DTexture(vol, size, size, depth);
    volume.format = RGBAFormat;
    volume.colorSpace = SRGBColorSpace;
    volume.wrapR = MirroredRepeatWrapping;
    this.finish(volume);
    // Nothing is shown until all three exist (a failure above leaves none of them in use, and
    // nothing has been uploaded yet, so there is nothing to free).
    [this.color, this.ink, this.volume] = [color, ink, volume];
    step();
  }

  private finish(texture: DataArrayTexture | Data3DTexture): void {
    texture.type = UnsignedByteType;
    texture.wrapS = MirroredRepeatWrapping;
    texture.wrapT = MirroredRepeatWrapping;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.generateMipmaps = true;
    texture.unpackAlignment = 1;
    texture.needsUpdate = true;
  }

  /** A one-pixel texture in the piece's average colour, shown until its picture arrives. */
  blank(i: number): DataTexture {
    let texture = this.blanks.get(i);
    if (!texture) {
      const hex = ART.color[i].m;
      const rgb = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
      texture = new DataTexture(new Uint8Array([rgb[0], rgb[1], rgb[2], 255]), 1, 1, RGBAFormat);
      texture.colorSpace = SRGBColorSpace;
      texture.needsUpdate = true;
      this.blanks.set(i, texture);
    }
    return texture;
  }

  /**
   * The full picture of colour piece `i`. Calls `onReady` with it once it can be shown, or with
   * null once it will not come (it could not be loaded, or was let go first); until then, and
   * for good after a null, the caller shows `blank(i)`.
   */
  hero(i: number, onReady?: (texture: Texture | null) => void): Texture {
    const hit = this.heroes.get(i);
    if (hit) {
      hit.used = performance.now();
      if (!onReady) return hit.texture;
      if (hit.ready) tell([[i, onReady]], hit.texture);
      else this.waiting.push([i, onReady]);
      return hit.texture;
    }
    // A piece's id is a name the index gives it: letters and digits only, so it stays one file
    // under full/ whatever the index says. A piece with any other id keeps its blank.
    const id = ART.color[i]?.id;
    if (typeof id !== "string" || !/^[a-z0-9]{1,40}$/i.test(id) || !FULL_DIR) {
      if (onReady) tell([[i, onReady]], null);
      return this.blank(i);
    }
    const texture = new Texture();
    const entry = { texture, ready: false, used: performance.now() };
    // Only the entry still kept for `i` may answer: one trimmed while it loaded is let go.
    const current = () => this.heroes.get(i) === entry;
    const settle = (bitmap: ImageBitmap | null) => {
      // Let go while it loaded (trim): everyone who asked was told then that it would not come,
      // so nothing draws it. Its texture is freed here, the one place that frees one before it
      // was shown, and so is the picture decoded for it, which nothing else would let go.
      if (!current()) {
        bitmap?.close();
        texture.dispose();
        return;
      }
      const mine = this.waiting.filter(([k]) => k === i);
      this.waiting = this.waiting.filter(([k]) => k !== i);
      if (!bitmap) {
        // Not loaded: forget it, so a later ask tries again, and tell whoever waited.
        this.heroes.delete(i);
        texture.dispose();
        tell(mine, null);
        return;
      }
      texture.image = bitmap;
      texture.needsUpdate = true;
      entry.ready = true;
      tell(mine, texture);
    };
    texture.colorSpace = SRGBColorSpace;
    texture.wrapS = ClampToEdgeWrapping;
    texture.wrapT = ClampToEdgeWrapping;
    texture.anisotropy = 4;
    // Read like an atlas (thirty seconds for the download, size-capped), already turned the way a texture
    // wants it, since a bitmap ignores flipY.
    texture.flipY = false;
    picture(`${FULL_DIR}${id}.webp`, true).then(settle, (error) => {
      console.warn("fabulartor: a full picture did not load", error); // the blank's cause, for whoever looks
      settle(null);
    });
    this.heroes.set(i, entry);
    if (onReady) this.waiting.push([i, onReady]);
    this.trim();
    return entry.texture;
  }

  private waiting: [number, (texture: Texture | null) => void][] = [];

  /** Keep the 14 most recently wanted pictures on the graphics card (8 on a phone); free the rest. */
  private trim(): void {
    const keep = S.mobile ? 8 : 14;
    if (this.heroes.size <= keep) return;
    const old = [...this.heroes.entries()].sort((a, b) => a[1].used - b[1].used).slice(0, this.heroes.size - keep);
    for (const [i, entry] of old) {
      this.heroes.delete(i);
      // Nobody waits on a picture let go: they are told it will not come. One still loading is
      // freed when it settles.
      const gone = this.waiting.filter(([k]) => k === i);
      this.waiting = this.waiting.filter(([k]) => k !== i);
      tell(gone, null); // which no asker's failure cuts short, so what follows always runs
      // Off the graphics card. The decoded picture stays with its texture: a slot may still be
      // drawing it, and Three.js uploads a freed texture again from that picture (slots.ts). It
      // goes when the last slot lets go of the texture.
      if (entry.ready) entry.texture.dispose();
    }
  }
}

/**
 * Gives each asker its answer. One that throws is said in the console and stops nothing: not
 * another asker, nor whoever asked for the picture.
 */
function tell(askers: [number, (texture: Texture | null) => void][], texture: Texture | null): void {
  for (const [, fn] of askers) {
    try {
      fn(texture);
    } catch (error) {
      console.error("fabulartor: an asker for a full picture failed", error);
    }
  }
}

export const bank = new Bank();

/** `i` wrapped into the range of colour pieces. */
export const wrapColor = (i: number) => ((Math.floor(i) % N_COLOR) + N_COLOR) % N_COLOR;
export const wrapInk = (i: number) => ((Math.floor(i) % N_INK) + N_INK) % N_INK;

/** The five colours piece `i` is made of, as #rrggbb, most saturated first. */
export function paletteOf(i: number): string[] {
  return ART.color[wrapColor(i)].p;
}
