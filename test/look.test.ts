// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The look world's arithmetic: where its piece hangs, which part of it shows at a zoom, which of
// its spots are worth going into, and how long its contour trace takes.
import { expect, test } from "bun:test";
import { arrives, eyeKeep, frameOf, fromTile, hungWhole, movedFrom, pieceAt, salientSpots, touchAt, traceEnds, windowOf, TRACE } from "../src/look";

/** A picture `side` pixels square as RGBA bytes, rows from the bottom: `paint` gives each pixel's colour. */
function picture(side: number, paint: (x: number, y: number) => [number, number, number]): Uint8Array {
  const bytes = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) bytes.set([...paint(x, y), 255], (y * side + x) * 4);
  }
  return bytes;
}
const GREY: [number, number, number] = [128, 128, 128];
const within = (lo: number, hi: number) => (n: number) => n >= lo && n <= hi;

test("a piece hangs as large as the room for it allows, in its own shape, whatever the window's", () => {
  // Wide window, square piece: the room's height is what limits it.
  const square = frameOf(1, 16 / 9);
  expect(square.h).toBeCloseTo(0.36, 6);
  expect(square.w).toBeCloseTo((0.36 * 9) / 16, 6);
  // Square window, piece four times as wide as high: the room's width limits it.
  const wide = frameOf(4, 1);
  expect(wide.w).toBeCloseTo(0.43, 6);
  expect(wide.h).toBeCloseTo(0.43 / 4, 6);
  // On the screen the piece keeps its shape: its width over its height is its own.
  for (const [aspect, screen] of [[1, 16 / 9], [4, 1], [0.5, 0.5], [0.7, 2.2]]) {
    const frame = frameOf(aspect, screen);
    expect((frame.w * screen) / frame.h).toBeCloseTo(aspect, 6);
    expect(frame.w).toBeLessThanOrEqual(0.43 + 1e-9);
    expect(frame.h).toBeLessThanOrEqual(0.36 + 1e-9);
  }
});

test("at any zoom the part showing lies within the piece; unzoomed it is the whole piece", () => {
  expect(windowOf({ x: 0.9, y: 0.1 }, 1)).toEqual({ x: 0.5, y: 0.5, half: 0.5 });
  // A zoom of less than the whole is the whole.
  expect(windowOf({ x: 0.2, y: 0.2 }, 0.4)).toEqual({ x: 0.5, y: 0.5, half: 0.5 });
  // A spot with room round it is the middle of what shows; one in a corner is as near as the edges allow.
  expect(windowOf({ x: 0.5, y: 0.6 }, 4)).toEqual({ x: 0.5, y: 0.6, half: 0.125 });
  expect(windowOf({ x: 0, y: 1 }, 2)).toEqual({ x: 0.25, y: 0.75, half: 0.25 });
  // Into a corner and back: nothing but the piece is ever in the frame.
  for (const spot of [{ x: 0.97, y: 0.02 }, { x: -3, y: 9 }, { x: 0.5, y: 0.5 }]) {
    for (let step = 0; step <= 40; step++) {
      const zoom = 1 + 2.4 * Math.sin((step / 40) * Math.PI);
      const win = windowOf(spot, zoom);
      for (const edge of [win.x - win.half, win.x + win.half, win.y - win.half, win.y + win.half]) {
        expect(edge).toBeGreaterThanOrEqual(-1e-12);
        expect(edge).toBeLessThanOrEqual(1 + 1e-12);
      }
    }
  }
});

test("a point of the window is a point of the piece through the frame and the part showing; beside the frame it is none", () => {
  const frame = { x: 0.5, y: 0.52, w: 0.2, h: 0.3 };
  const whole = windowOf({ x: 0.5, y: 0.5 }, 1);
  expect(pieceAt({ x: 0.5, y: 0.52 }, frame, whole)).toEqual({ x: 0.5, y: 0.5 });
  const corner = pieceAt({ x: 0.3, y: 0.82 }, frame, whole);
  expect(corner?.x).toBeCloseTo(0, 9);
  expect(corner?.y).toBeCloseTo(1, 9);
  // Zoomed in, the same point of the window is a point nearer the middle of what shows.
  const zoomed = pieceAt({ x: 0.6, y: 0.52 }, frame, windowOf({ x: 0.75, y: 0.25 }, 2));
  expect(zoomed?.x).toBeCloseTo(0.875, 9);
  expect(zoomed?.y).toBeCloseTo(0.25, 9);
  expect(pieceAt({ x: 0.29, y: 0.52 }, frame, whole)).toBeNull();
  expect(pieceAt({ x: 0.5, y: 0.83 }, frame, whole)).toBeNull();
});

test("a spot of a piece's square tile is a spot of the middle of the piece", () => {
  // The tile of a piece twice as wide as high is its middle half.
  expect(fromTile({ x: 0, y: 0.3 }, 2)).toEqual({ x: 0.25, y: 0.3 });
  expect(fromTile({ x: 1, y: 1 }, 2)).toEqual({ x: 0.75, y: 1 });
  // That of one twice as high as wide is its middle half the other way.
  expect(fromTile({ x: 0.2, y: 1 }, 0.5)).toEqual({ x: 0.2, y: 0.75 });
  expect(fromTile({ x: 0.4, y: 0.6 }, 1)).toEqual({ x: 0.4, y: 0.6 });
});

test("the striking spots of a picture are its most colourful and most contrasting places, the strongest first, apart from each other", () => {
  // Grey, with pure red near the top right and a duller blue near the bottom left.
  const red = (x: number, y: number) => x >= 36 && x < 44 && y >= 36 && y < 44;
  const blue = (x: number, y: number) => x >= 4 && x < 12 && y >= 4 && y < 12;
  const spots = salientSpots(picture(48, (x, y) => (red(x, y) ? [255, 0, 0] : blue(x, y) ? [90, 100, 150] : GREY)), 48, 48, 4);
  expect(spots.length).toBeGreaterThanOrEqual(2);
  expect(spots.length).toBeLessThanOrEqual(4);
  // Rows run from the bottom, so the red, late in the bytes, is high in the picture.
  expect([spots[0].x, spots[0].y].every(within(0.75, 0.92))).toBe(true);
  expect([spots[1].x, spots[1].y].every(within(0.08, 0.25))).toBe(true);
  for (let i = 0; i < spots.length; i++) {
    for (let j = 0; j < i; j++) expect(Math.hypot(spots[i].x - spots[j].x, spots[i].y - spots[j].y)).toBeGreaterThanOrEqual(0.22);
  }
  // Black against white with no colour in it is striking too.
  const checks = salientSpots(picture(48, (x, y) => (x < 8 && y >= 40 ? ((x + y) % 2 ? [0, 0, 0] : [255, 255, 255]) : GREY)), 48, 48, 3);
  expect([checks[0].x, 1 - checks[0].y].every(within(0, 0.2))).toBe(true);
  // No more than asked for, and a picture with nothing in it has its middle alone.
  expect(salientSpots(picture(48, (x, y) => [x * 5, y * 5, 128]), 48, 48, 2)).toHaveLength(2);
  expect(salientSpots(picture(48, () => GREY), 48, 48, 4)).toEqual([{ x: 0.5, y: 0.5 }]);
});

test("striking spots are kept apart on the piece, where the zoom goes, not on its square tile", () => {
  // The tile of a piece twice as wide as high is its middle half: a quarter of the tile across
  // is an eighth of the piece. Four patches in a row on the tile, the strongest to the left.
  const patch = (cell: number) => (x: number, y: number) => x >= cell * 4 && x < cell * 4 + 4 && y >= 24 && y < 28;
  const paint = (x: number, y: number): [number, number, number] =>
    patch(1)(x, y) ? [255, 0, 0] : patch(4)(x, y) ? [230, 20, 20] : patch(7)(x, y) ? [200, 40, 40] : patch(10)(x, y) ? [170, 60, 60] : GREY;
  const tile = picture(48, paint);
  // On the tile itself all four are far enough apart.
  expect(salientSpots(tile, 48, 48, 4).map((spot) => spot.x)).toEqual([1.5 / 12, 4.5 / 12, 7.5 / 12, 10.5 / 12]);
  // On the piece every second one is too near the one before it.
  const spots = salientSpots(tile, 48, 48, 4, (spot) => fromTile(spot, 2));
  expect(spots).toEqual([
    { x: 0.5 + (1.5 / 12 - 0.5) / 2, y: 6.5 / 12 },
    { x: 0.5 + (7.5 / 12 - 0.5) / 2, y: 6.5 / 12 },
  ]);
  expect(spots[1].x - spots[0].x).toBeGreaterThanOrEqual(0.22);
});

test("a picture whose pixels are not all there has its middle alone", () => {
  // A picture with plenty in it: whole, it has more than one spot.
  const busy = picture(48, (x, y) => [x * 5, y * 5, 128]);
  expect(salientSpots(busy, 48, 48, 4).length).toBeGreaterThan(1);
  // One pixel short, half of it, and none of it.
  for (const bytes of [busy.length - 4, busy.length / 2, 0]) {
    expect(salientSpots(busy.subarray(0, bytes), 48, 48, 4)).toEqual([{ x: 0.5, y: 0.5 }]);
  }
});

test("a picture's middle alone is given as a place on the piece too", () => {
  // A piece whose tile is its left half: the middle of the tile is a quarter of the way across it.
  const leftHalf = (spot: { x: number; y: number }) => ({ x: spot.x / 2, y: spot.y });
  const plain = picture(48, () => GREY);
  expect(salientSpots(plain, 48, 48, 4, leftHalf)).toEqual([{ x: 0.25, y: 0.5 }]);
  expect(salientSpots(plain.subarray(0, 40), 48, 48, 4, leftHalf)).toEqual([{ x: 0.25, y: 0.5 }]);
});

test("a piece just hung is seen whole: nothing of the one before it carries over", () => {
  const middle = { x: 0.5, y: 0.5 };
  // The piece before was gone into at a spot and traced, led by the autopilot, the pointer waited on.
  const view = { ...hungWhole(), zoom: 2.4, want: 2.4, at: { x: 0.2, y: 0.7 }, aim: { x: 0.21, y: 0.72 }, trace: 1.5, led: true, rest: { x: 0.1, y: -0.3 } as { x: number; y: number } | null };
  Object.assign(view, hungWhole());
  expect(view).toEqual({ zoom: 1, want: 1, at: middle, aim: middle, trace: -1, led: false, rest: null });
  // Each piece's places are its own: going into one does not move where the next begins.
  const first = hungWhole();
  first.aim.x = 0.9;
  first.at.y = 0.1;
  // Where it is and where it is going are two places: each moved only as it was told to.
  expect(first.at).toEqual({ x: 0.5, y: 0.1 });
  expect(first.aim).toEqual({ x: 0.9, y: 0.5 });
  expect(hungWhole()).toEqual({ zoom: 1, want: 1, at: middle, aim: middle, trace: -1, led: false, rest: null });
});

test("when the next piece's picture arrives it is hung whole, whatever was asked for while it was awaited", () => {
  const last = [{ x: 0.2, y: 0.7 }];
  const held = { piece: 3, spots: last, spot: 0, ...hungWhole() };
  // In the wait the spots held were still the last piece's: asked to go into one, to trace
  // from it, with the autopilot leading and a pointer waited on.
  const dirty = { zoom: 2.2, want: 2.4, at: { x: 0.25, y: 0.66 }, aim: { x: 0.2, y: 0.7 }, trace: 0.8, led: true, rest: { x: 0.1, y: -0.3 } as { x: number; y: number } | null };
  Object.assign(held, dirty);
  // The slot still shows the last piece: nothing is taken up, and its spots are not looked for.
  expect(arrives(held, 3, () => { throw new Error("no new piece to find spots on"); })).toBe(false);
  expect(held).toEqual({ piece: 3, spots: last, spot: 0, ...dirty });
  // The picture comes: the piece is taken up with its own spots, none gone into, and seen whole.
  const next = [{ x: 0.6, y: 0.4 }, { x: 0.3, y: 0.3 }];
  expect(arrives(held, 5, () => next)).toBe(true);
  const middle = { x: 0.5, y: 0.5 };
  expect(held).toEqual({ piece: 5, spots: next, spot: -1, zoom: 1, want: 1, at: middle, aim: middle, trace: -1, led: false, rest: null });
  // Held now, it is not taken up again.
  held.want = 3;
  expect(arrives(held, 5, () => [])).toBe(false);
  expect([held.want, held.spots]).toEqual([3, next]);
});

test("a piece whose spots cannot be found is not taken up: what is held stays as it was, and it is tried again", () => {
  const last = [{ x: 0.2, y: 0.7 }];
  const held = { piece: 3, spots: last, spot: 0, ...hungWhole(), zoom: 2.2, want: 2.4 };
  expect(() => arrives(held, 5, () => { throw new Error("no picture to read"); })).toThrow("no picture to read");
  expect(held).toEqual({ piece: 3, spots: last, spot: 0, ...hungWhole(), zoom: 2.2, want: 2.4 });
  // Asked again, with its spots found, it is taken up as any piece is.
  const next = [{ x: 0.6, y: 0.4 }];
  expect(arrives(held, 5, () => next)).toBe(true);
  expect(held).toEqual({ piece: 5, spots: next, spot: -1, ...hungWhole() });
});

test("a touch on the piece lights its lines from there, whoever touches; beside it only a visitor's hangs the next piece", () => {
  const frame = { x: 0.5, y: 0.52, w: 0.2, h: 0.3 };
  const whole = windowOf({ x: 0.5, y: 0.5 }, 1);
  for (const by of ["visitor", "autopilot"] as const) {
    expect(touchAt({ x: 0.6, y: 0.52 }, frame, whole, by)).toEqual({ trace: { x: 0.75, y: 0.5 } });
  }
  expect(touchAt({ x: 0.05, y: 0.5 }, frame, whole, "visitor")).toBe("next");
  expect(touchAt({ x: 0.05, y: 0.5 }, frame, whole, "autopilot")).toBeNull();
});

test("handed back to the visitor, what shows waits for the pointer to move before it follows it", () => {
  expect(movedFrom(null, { x: 0.3, y: 0.3 })).toBe(true);
  expect(movedFrom({ x: 0.3, y: 0.3 }, { x: 0.3, y: 0.3 })).toBe(false);
  expect(movedFrom({ x: 0.3, y: 0.3 }, { x: 0.31, y: 0.3 })).toBe(true);
  expect(movedFrom({ x: 0.3, y: 0.3 }, { x: 0.3, y: 0.29 })).toBe(true);
});

test("a contour trace ends once its last lines, at the piece's farthest corner, have gone", () => {
  // From the middle of a square piece the farthest corner is half a diagonal away.
  expect(traceEnds({ x: 0.5, y: 0.5 }, 1)).toBeCloseTo((Math.SQRT1_2 + TRACE.tail) / TRACE.speed, 9);
  // From a corner of one twice as wide as high, the whole diagonal.
  expect(traceEnds({ x: 0, y: 0 }, 2)).toBeCloseTo((Math.hypot(2, 1) + TRACE.tail) / TRACE.speed, 9);
  expect(traceEnds({ x: 1, y: 1 }, 2)).toBeCloseTo(traceEnds({ x: 0, y: 0 }, 2), 9);
});

test("the eye is kept to a third when it opens on the hung piece at rest, and is whole beside it, with no piece, or while worlds melt", () => {
  const piece = { x: 0.5, y: 0.52, w: 0.2, h: 0.3 };
  // On the piece, the glass at rest: a third of the eye (Andrew, 2026-12-13).
  expect(eyeKeep({ x: 0.5, y: 0.52 }, piece, 1)).toBeCloseTo(1 / 3, 9);
  expect(eyeKeep({ x: 0.69, y: 0.8 }, piece, 1)).toBeCloseTo(1 / 3, 9);
  // Beside it, on any side: the whole eye.
  for (const at of [{ x: 0.29, y: 0.52 }, { x: 0.71, y: 0.52 }, { x: 0.5, y: 0.21 }, { x: 0.5, y: 0.83 }]) expect(eyeKeep(at, piece, 1)).toBe(1);
  // No piece hung (a frame with no width): the whole eye, wherever it opens.
  expect(eyeKeep({ x: 0.5, y: 0.52 }, { ...piece, w: 0 }, 1)).toBe(1);
  // As one world melts into the next the glass is its whole self over the piece, the eye too;
  // at the height of a shift's jolt (calm 0.3) seven tenths of the glass is back: 1 - 0.3 * 2/3.
  expect(eyeKeep({ x: 0.5, y: 0.52 }, piece, 0)).toBe(1);
  expect(eyeKeep({ x: 0.5, y: 0.52 }, piece, 0.3)).toBeCloseTo(0.8, 9);
});
