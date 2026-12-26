// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// A photo of a painting, taken at an angle, as the painting alone: from its four corners. The form
// shows an artist what comes of it, and the build (scripts/packet.mjs) makes it with ImageMagick
// by the same corners and the same size. There is nothing of a page or of Node here.

type Corner = readonly [x: number, y: number];
/**
 * Where a flat thing's corners are in a photo of it, as fractions of the photo's width and height
 * the right way up: top left, top right, bottom right, bottom left, as the finished piece has them.
 * So a piece that is to be turned starts at another corner, and nothing else says so.
 */
export type Corners = readonly [Corner, Corner, Corner, Corner];
/** The corners of a picture that is not cropped. */
export const WHOLE: Corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
/** The least a cropped piece is on a side, in pixels of the photo. */
export const LEAST = 64;

/** A picture's pixels, as a canvas gives them. */
export type Pixels = { data: Uint8ClampedArray; width: number; height: number };

/** Whether `value` is four corners that go round a flat thing: inside the picture, and not crossed, folded in, in a line or in mirror order. */
export function isCorners(value: unknown): value is Corners {
  if (!Array.isArray(value) || value.length !== 4) return false;
  if (!value.every((at) => Array.isArray(at) && at.length === 2 && at.every((n) => typeof n === "number" && n >= 0 && n <= 1))) return false;
  // Going round such a shape every corner turns the same way, and in this order it is to the right.
  return value.every(([x, y], at) => {
    const [[nextX, nextY], [thenX, thenY]] = [value[(at + 1) % 4], value[(at + 2) % 4]];
    return (nextX - x) * (thenY - nextY) - (nextY - y) * (thenX - nextX) > 1e-6;
  });
}

/** The same piece after a quarter turn, the way a clock's hands go. */
export const turned = ([a, b, c, d]: Corners): Corners => [d, a, b, c];

/** How large the piece is that `corners` cut from a photo of this size: its longer edge each way, in the photo's own pixels. */
export function flatSize(corners: Corners, width: number, height: number): [number, number] {
  const [top, right, bottom, left] = corners.map(([x, y], at) => {
    const [nextX, nextY] = corners[(at + 1) % 4];
    return Math.hypot((nextX - x) * width, (nextY - y) * height);
  });
  return [Math.round(Math.max(top, bottom)), Math.round(Math.max(left, right))];
}

/**
 * The piece that `corners` cut from `from`, flat, `width` by `height`. Each point of it is read from
 * the four pixels round it, so a photo much larger than the piece is to be made smaller first.
 */
export function flatten(from: Pixels, corners: Corners, [width, height]: readonly [number, number]): Pixels {
  // Where the point (u, v) of the piece, each from 0 to 1, is in the photo: the one map that puts
  // the four corners where they are and keeps straight lines straight.
  const [[ax, ay], [bx, by], [cx, cy], [dx, dy]] = corners.map(([x, y]) => [x * from.width, y * from.height]);
  const [skewX, skewY] = [ax - bx + cx - dx, ay - by + cy - dy];
  const over = (bx - cx) * (dy - cy) - (dx - cx) * (by - cy);
  const g = (skewX * (dy - cy) - (dx - cx) * skewY) / over;
  const h = ((bx - cx) * skewY - skewX * (by - cy)) / over;
  const across = [bx - ax + g * bx, by - ay + g * by];
  const down = [dx - ax + h * dx, dy - ay + h * dy];

  const { data } = from;
  const out = new Uint8ClampedArray(width * height * 4);
  const within = (n: number, size: number) => Math.min(size - 1, Math.max(0, n));
  for (let row = 0, to = 0; row < height; row++) {
    const v = (row + 0.5) / height;
    for (let column = 0; column < width; column++) {
      const u = (column + 0.5) / width;
      const near = 1 / (g * u + h * v + 1);
      const x = within((across[0] * u + down[0] * v + ax) * near - 0.5, from.width);
      const y = within((across[1] * u + down[1] * v + ay) * near - 0.5, from.height);
      const [left, top] = [Math.floor(x), Math.floor(y)];
      const [partX, partY] = [x - left, y - top];
      const at = (top * from.width + left) * 4;
      const right = left + 1 < from.width ? 4 : 0;
      const below = top + 1 < from.height ? from.width * 4 : 0;
      for (let k = 0; k < 4; k++, to++) {
        const upper = data[at + k] * (1 - partX) + data[at + right + k] * partX;
        const lower = data[at + below + k] * (1 - partX) + data[at + below + right + k] * partX;
        out[to] = upper * (1 - partY) + lower * partY;
      }
    }
  }
  return { data: out, width, height };
}
