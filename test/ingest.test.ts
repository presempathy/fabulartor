// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// What a drop refuses before any picture is decoded. There is no browser here, so a picture that
// reached the decoder would fail with "createImageBitmap is not defined" instead.
import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { headerSize, make, small } from "../src/ingest";

/** How many times a `sized` blob has been read from. */
let reads = 0;
/** A blob that says it is `size` bytes without holding them: reading any of it is counted, and throws. */
const sized = (size: number) => {
  const read = (): never => {
    reads++;
    throw new Error("this picture was read");
  };
  return new (class extends Blob {
    get size() {
      return size;
    }
    slice = read;
    arrayBuffer = read;
    bytes = read;
    stream = read;
    text = read;
  })([]);
};

const MiB = 2 ** 20;
/** What `make` says of these pictures: its refusal, or (there being no decoder here) the decoder's absence. */
const said = (pictures: Blob[]) => make(pictures, []).then(() => "made", (error: Error) => error.message);
const SKIPPED = "none of those pictures could be read here";
const DECODED = "createImageBitmap is not defined";

/** A PNG's signature and header claiming `w` x `h`, and nothing else. */
function png(w: number, h: number): Blob {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return new Blob([b], { type: "image/png" });
}

test("a picture whose header claims more than 100 megapixels is skipped, not decoded; one of 100 is decoded", async () => {
  expect(await headerSize(png(10_001, 10_000))).toEqual([10_001, 10_000]);
  expect(await said([png(10_001, 10_000)])).toBe(SKIPPED);
  expect(await said([png(10_000, 10_000)])).toBe(DECODED);
});

test("a file over 64 MiB is skipped without being read; one of 64 MiB is read", async () => {
  reads = 0;
  expect([await said([sized(64 * MiB + 1)]), reads]).toEqual([SKIPPED, 0]);
  // Read, which this stand-in refuses: the header is then unknown, and the picture goes to the decoder.
  expect(await said([sized(64 * MiB)])).toBe(DECODED);
  expect(reads).toBeGreaterThan(0);
});

test("a drop of more than 512 MiB in all is refused before anything is read; 512 MiB is not", async () => {
  const eight = Array.from({ length: 8 }, () => sized(64 * MiB));
  expect(await said([...eight, sized(1)])).toBe("more than 512 MiB of pictures at once, so choose fewer");
  expect(await said(eight)).toBe(DECODED);
});

/**
 * A JPEG's start, exactly `before` bytes of what may come ahead of a frame, then a frame header
 * claiming `w` x `h`. Those bytes are application segments, the last one cut to fit, or with
 * `fill` the fill bytes a writer may pad with: each is a step of its own for a reader.
 */
function jpeg(w: number, h: number, before: number, fill = false): Blob {
  const parts: Uint8Array[] = [new Uint8Array([0xff, 0xd8])];
  if (fill) parts.push(new Uint8Array(before).fill(0xff));
  // A segment is its marker and at most 65535 bytes more, the first two of them that count.
  for (let left = fill ? 0 : before; left > 0; ) {
    const size = Math.min(left, 65537);
    if (size < 4) throw new Error("no segment is that short");
    const segment = new Uint8Array(size);
    segment.set([0xff, 0xe1, (size - 2) >> 8, (size - 2) & 255]);
    parts.push(segment);
    left -= size;
  }
  const frame = new Uint8Array(19);
  frame.set([0xff, 0xc0, 0x00, 0x11, 8, h >> 8, h & 255, w >> 8, w & 255, 3]);
  parts.push(frame);
  return new Blob(parts as BlobPart[], { type: "image/jpeg" });
}

test("a JPEG's size is read however much comes before its frame, so a large one is skipped, not decoded", async () => {
  expect(await headerSize(jpeg(301, 203, 0))).toEqual([301, 203]);
  // Past the first quarter mebibyte: a phone's depth map or a long colour profile sits here.
  expect(await headerSize(jpeg(301, 203, 400_000))).toEqual([301, 203]);
  expect(await said([jpeg(20_000, 20_000, 400_000)])).toBe(SKIPPED);
  // Fill bytes instead, which a reader passes one at a time: 300,000 steps, past the first read.
  expect(await headerSize(jpeg(301, 203, 300_000, true))).toEqual([301, 203]);
  expect(await said([jpeg(20_000, 20_000, 300_000, true)])).toBe(SKIPPED);
  // A file that only begins like a JPEG has no size to give, nor one that ends before any frame.
  expect(await headerSize(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 1, 2, 3])]))).toBeNull();
  // (Read as a segment with a length, the end-of-image marker here would lead on to the frame after it.)
  const ended = [0xff, 0xd8, 0xff, 0xd9, 0x00, 0x02, 0xff, 0xc0, 0x00, 0x11, 8, 0, 203, 1, 45, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  expect(await headerSize(new Blob([new Uint8Array(ended)]))).toBeNull();
});

const hasMagick = spawnSync("magick", ["-version"], { timeout: 60_000 }).status === 0;
test.skipIf(!hasMagick)("the header gives the size ImageMagick wrote, for each kind it reads", async () => {
  const dir = mkdtempSync(join(tmpdir(), "fabulartor-headers-"));
  try {
    const cases: [string, string[]][] = [
      ["a.png", []],
      ["a.jpg", []],
      ["a.gif", []],
      ["lossy.webp", ["-quality", "80"]],
      ["lossless.webp", ["-define", "webp:lossless=true"]],
      ["alpha.webp", ["-alpha", "set", "-channel", "A", "-evaluate", "set", "50%", "+channel"]],
    ];
    for (const [name, extra] of cases) {
      const file = join(dir, name);
      const made = spawnSync("magick", ["-size", "301x203", "plasma:fractal", ...extra, file], { timeout: 60_000 });
      expect([name, made.status, made.error?.message]).toEqual([name, 0, undefined]);
      expect([name, await headerSize(new Blob([readFileSync(file)]))]).toEqual([name, [301, 203]]);
    }
    expect(await headerSize(new Blob(["not a picture"]))).toBeNull();
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("a small copy is made at the size asked, and the decoded picture is let go however that ends", async () => {
  let closed = 0;
  let encoded: Blob | null = new Blob(["small"]);
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: () => {} }), toBlob: (done: (blob: Blob | null) => void) => done(encoded) };
  Object.assign(globalThis, {
    document: { createElement: () => canvas },
    createImageBitmap: async (src: Blob) => {
      if (src.size === 0) throw new Error("not a picture");
      return { width: 1000, height: 500, close: () => void closed++ };
    },
  });
  try {
    expect(await small(new Blob(["a picture"]), 360)).toBe(encoded);
    expect([canvas.width, canvas.height, closed]).toEqual([360, 180, 1]);
    expect(await small(new Blob([]), 360)).toBe(null);
    encoded = null;
    await expect(small(new Blob(["a picture"]), 360)).rejects.toThrow("could not be encoded");
    expect(closed).toBe(2);
  } finally {
    for (const name of ["document", "createImageBitmap"]) Reflect.deleteProperty(globalThis, name);
  }
});
