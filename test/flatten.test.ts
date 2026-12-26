// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// A flat thing brought square on by its four corners (src/flatten.ts), which the form shows an
// artist and the build must match: the last test holds the two to each other, and needs
// ImageMagick 7.
import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { flatten, flatSize, isCorners, turned, WHOLE, type Corners, type Pixels } from "../src/flatten";
import { flat } from "../scripts/packet.mjs";

const RED = [220, 40, 40];
const GREEN = [40, 200, 60];
const BLUE = [40, 60, 220];
const SAND = [230, 200, 120];
const WALL = [90, 90, 90];
/** Where the work is in the photo: seen from one side, and leaning. */
const SEEN: Corners = [[0.25, 0.2], [0.7, 0.3], [0.8, 0.85], [0.15, 0.75]];

/** A photo of a card on a wall, with a colour in each quarter of it: `at` says where in the card a point of the photo is, or null for the wall. */
function photo(width: number, height: number, at: (x: number, y: number) => [number, number] | null): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const on = at((x + 0.5) / width, (y + 0.5) / height);
      const colour = !on ? WALL : on[1] < 0.5 ? (on[0] < 0.5 ? RED : GREEN) : on[0] < 0.5 ? SAND : BLUE;
      data.set([...colour, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}

/** Where (x, y) is within the four-sided shape `corners`, by halving: how far along and down it, found with nothing of the code under test. */
function within(corners: Corners, x: number, y: number): [number, number] | null {
  const [a, b, c, d] = corners;
  const side = (p: readonly number[], q: readonly number[]) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]);
  if ([side(a, b), side(b, c), side(c, d), side(d, a)].some((s) => s < 0)) return null;
  // The lines through the card's middle meet its edges where perspective puts them: through where its diagonals cross, toward where its opposite edges meet.
  const cross = (p: readonly number[], q: readonly number[]) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const h = (p: readonly number[]) => [p[0], p[1], 1];
  const middle = cross(cross(h(a), h(c)), cross(h(b), h(d)));
  const upright = cross(middle, cross(cross(h(a), h(d)), cross(h(b), h(c))));
  const level = cross(middle, cross(cross(h(a), h(b)), cross(h(d), h(c))));
  const on = (line: number[], p: readonly number[]) => Math.sign(line[0] * p[0] + line[1] * p[1] + line[2]);
  return [on(upright, [x, y]) === on(upright, a) ? 0 : 1, on(level, [x, y]) === on(level, a) ? 0 : 1];
}

const pixel = ({ data, width }: Pixels, x: number, y: number) => [...data.slice((y * width + x) * 4, (y * width + x) * 4 + 3)];
/** The colour in the middle of each quarter: top left, top right, bottom right, bottom left. */
const quarters = (of: Pixels) => [[1, 1], [3, 1], [3, 3], [1, 3]].map(([x, y]) => pixel(of, Math.floor((of.width * x) / 4), Math.floor((of.height * y) / 4)));

const card = photo(400, 300, (x, y) => within(SEEN, x, y));

test("a card seen from one side comes back flat, each colour in its own corner and no wall", () => {
  const made = flatten(card, SEEN, [240, 160]);
  expect([made.width, made.height]).toEqual([240, 160]);
  expect(quarters(made)).toEqual([RED, GREEN, BLUE, SAND]);
  // Square on: where the colours meet is the middle, all the way along, and the edges are the card's.
  for (const at of [4, 60, 110]) expect([at, pixel(made, at, 76), pixel(made, at, 84)]).toEqual([at, RED, SAND]);
  for (const at of [4, 40, 74]) expect([at, pixel(made, 116, at), pixel(made, 124, at)]).toEqual([at, RED, GREEN]);
  for (const [x, y] of [[2, 2], [237, 2], [237, 157], [2, 157]]) expect(pixel(made, x, y)).not.toEqual(WALL);
});

test("the whole picture comes back as it was, and starting one corner along turns it", () => {
  const whole = flatten(card, WHOLE, [400, 300]);
  expect(whole.data).toEqual(card.data);
  // A quarter turn, the way the hands of a clock go: what was at the bottom left is at the top left.
  expect(quarters(flatten(card, turned(SEEN), [160, 240]))).toEqual([SAND, RED, GREEN, BLUE]);
  expect(turned(turned(turned(turned(SEEN))))).toEqual(SEEN);
});

test("the piece is as wide as the longer of its top and bottom, and as tall as the longer of its sides", () => {
  expect(flatSize(WHOLE, 4032, 3024)).toEqual([4032, 3024]);
  expect(flatSize(turned(WHOLE), 4032, 3024)).toEqual([3024, 4032]);
  // Top 300, bottom 500; left 400, right by Pythagoras 447 and a bit.
  expect(flatSize([[0, 0], [0.3, 0], [0.5, 0.4], [0, 0.4]], 1000, 1000)).toEqual([500, 447]);
});

test("four corners are taken only when they go round a shape that can be a flat thing's", () => {
  for (const good of [WHOLE, SEEN, turned(SEEN)]) expect(isCorners(good)).toBe(true);
  const [a, b, c, d] = SEEN;
  for (const [why, bad] of [
    ["three", [a, b, c]],
    ["five", [a, b, c, d, a]],
    ["crossed", [a, c, b, d]],
    ["the other way round, which would mirror it", [b, a, d, c]],
    ["folded in", [a, b, [0.3, 0.35], d]],
    ["three in a line", [[0, 0], [0.5, 0], [1, 0], [0, 1]]],
    ["two the same", [a, a, c, d]],
    ["outside the picture", [[-0.1, 0], b, c, d]],
    ["past its edge", [a, [1.01, 0.3], c, d]],
    ["text", [a, b, c, ["0.15", "0.75"]]],
    ["not a number", [a, b, c, [NaN, 0.75]]],
    ["a pair of three", [a, b, c, [0.15, 0.75, 1]]],
    ["an object", { 0: a, 1: b, 2: c, 3: d, length: 4 }],
    ["nothing", null],
  ] as const) expect([why, isCorners(bad)]).toEqual([why, false]);
});

const canFlatten = !!Bun.which("magick");
if (!canFlatten) console.warn("no magick: what the form shows of a crop is not held to what the build makes");

test.skipIf(!canFlatten)("what the form shows of a crop is what the build makes of it", () => {
  const dir = mkdtempSync(join(tmpdir(), "fabulartor-flatten-"));
  try {
    // Every place a colour of its own, so that a piece even a pixel or two out would show.
    const smooth: Pixels = { width: 400, height: 300, data: new Uint8ClampedArray(400 * 300 * 4) };
    for (let y = 0; y < 300; y++) for (let x = 0; x < 400; x++) smooth.data.set([(x * 255) / 399, (y * 255) / 299, 127 + 120 * Math.sin(x / 25) * Math.cos(y / 25), 255], (y * 400 + x) * 4);
    const from = join(dir, "from.png");
    expect(spawnSync("magick", ["-size", "400x300", "-depth", "8", "rgba:-", from], { input: smooth.data }).status).toBe(0);
    for (const corners of [SEEN, turned(SEEN), WHOLE]) {
      const to = join(dir, "to.png");
      flat(from, to, corners);
      const made = spawnSync("magick", [to, "-depth", "8", "rgba:-"], { maxBuffer: 1 << 26 }).stdout;
      const size = flatSize(corners, 400, 300);
      const shown = flatten(smooth, corners, size);
      expect(made.length).toBe(shown.data.length);
      let most = 0;
      for (let i = 0; i < made.length; i++) most = Math.max(most, Math.abs(made[i] - shown.data[i]));
      expect(most).toBeLessThanOrEqual(6);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
