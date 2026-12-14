// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The look world's arithmetic (worlds/Look.tsx draws it): where its piece hangs in the window,
// which part of the piece shows at a zoom, which of its spots are worth going into, and how its
// contour trace spreads. A spot is a place on the piece, 0..1 across and 0..1 up it.
import type { Toucher } from "./state";

export type Spot = { x: number; y: number };
/** A piece on the screen: its middle and half its width and height, each 0..1 of the window. */
export type Frame = { x: number; y: number; w: number; h: number };
/** The part of a piece that shows: its middle, and half its side as a part of the piece's. */
export type Showing = { x: number; y: number; half: number };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** How much of its paint, drift, bleed, touches and eye the glass keeps over a piece hung to be seen whole (Post.tsx). */
export const OVER_A_PIECE = 1 / 3;

/**
 * How strong the eye is (1: all of it) that opened at `at` (0..1 of the window) with a piece hung
 * at `piece` (no width: none) and the glass `calm` (1 at rest, 0 while one world melts into the
 * next; uCalm in Post.tsx): kept to OVER_A_PIECE where it opened on the piece at rest, as the
 * rest of the glass is there, and whole beside it. An eye stays where it opened, so the whole
 * eye takes one strength, with no seam where it overhangs the piece's edge.
 */
export function eyeKeep(at: Spot, piece: Frame, calm: number): number {
  const on = piece.w > 0 && Math.abs(at.x - piece.x) <= piece.w && Math.abs(at.y - piece.y) <= piece.h;
  return on ? 1 - calm * (1 - OVER_A_PIECE) : 1;
}

/** How much of the window a piece may take, across and up: the rest is its surroundings. */
const ROOM = { w: 0.86, h: 0.72 };

/**
 * Half the width and half the height at which a piece `aspect` wide for its height hangs in a
 * window `screen` wide for its height, each as a part of the window's: as large as the room for
 * it allows, in its own shape.
 */
export function frameOf(aspect: number, screen: number): { w: number; h: number } {
  const height = Math.min(ROOM.h, (ROOM.w * screen) / aspect);
  return { w: (height * aspect) / screen / 2, h: height / 2 };
}

/**
 * The part of the piece showing at `zoom` (1, or less, is the whole piece) about `spot`. It never
 * reaches past the piece: about a spot near an edge it lies as near that spot as the edge allows.
 */
export function windowOf(spot: Spot, zoom: number): Showing {
  const half = 0.5 / Math.max(1, zoom);
  return { x: clamp(spot.x, half, 1 - half), y: clamp(spot.y, half, 1 - half), half };
}

/** The place on the piece under a point of the window (0..1 each way), or null beside the frame. */
export function pieceAt(point: Spot, frame: Frame, showing: Showing): Spot | null {
  const across = (point.x - frame.x) / frame.w;
  const up = (point.y - frame.y) / frame.h;
  if (Math.abs(across) > 1 || Math.abs(up) > 1) return null;
  return { x: showing.x + across * showing.half, y: showing.y + up * showing.half };
}

/**
 * What a touch at a point of the window (0..1 each way) does at the look. On the piece it lights
 * the piece's lines from the place touched, whoever touches. Beside it a visitor's hangs the
 * next piece; the autopilot's, which only ever means the piece, does nothing.
 */
export function touchAt(point: Spot, frame: Frame, showing: Showing, by: Toucher): { trace: Spot } | "next" | null {
  const touched = pieceAt(point, frame, showing);
  if (touched) return { trace: touched };
  return by === "visitor" ? "next" : null;
}

/**
 * Whether the pointer has moved from where it was when what shows was handed back to the
 * visitor (`rest`; null: nothing was handed back). Until it has, a piece gone into stays as it
 * stands rather than jumping to wherever the pointer happens to lie.
 */
export const movedFrom = (rest: Spot | null, pointer: Spot): boolean => rest === null || pointer.x !== rest.x || pointer.y !== rest.y;

/**
 * How a piece just hung is seen: whole, from its middle, with no trace on it, led by nobody and
 * waiting on no pointer. Nothing of the piece before it carries over, whatever was asked for
 * while its picture was on its way.
 */
export const hungWhole = () => ({ zoom: 1, want: 1, at: { x: 0.5, y: 0.5 }, aim: { x: 0.5, y: 0.5 }, trace: -1, led: false, rest: null as Spot | null });

/** What the look holds of the piece it shows: which it is, its striking spots, the one last gone into, and how it is seen. */
export type Held = ReturnType<typeof hungWhole> & { piece: number; spots: Spot[]; spot: number };

/**
 * Takes up the piece now in the look's slot, if it is another than the one held: its striking
 * spots are found (`spots`), none of them gone into yet, and it is seen whole. While its picture
 * was awaited the spots held were still the last piece's, so nothing asked for in that wait (to
 * go into one of them, to trace from it) is carried over. Says whether it was another piece.
 * The spots are found before anything held is changed, so a piece whose spots cannot be found
 * is not half taken up: what is held stays as it was, and the piece is tried again.
 */
export function arrives(held: Held, piece: number, spots: () => Spot[]): boolean {
  if (piece === held.piece) return false;
  const found = spots();
  held.piece = piece;
  held.spots = found;
  held.spot = -1;
  Object.assign(held, hungWhole());
  return true;
}

/**
 * A spot of a piece's square tile as a spot of the piece. The tile is the middle of the piece cut
 * square (scripts/art.mjs, ingest.ts), so of a piece `aspect` wide for its height it shows the
 * middle 1/aspect across, or the middle `aspect` up.
 */
export function fromTile(spot: Spot, aspect: number): Spot {
  return aspect >= 1 ? { x: 0.5 + (spot.x - 0.5) / aspect, y: spot.y } : { x: spot.x, y: 0.5 + (spot.y - 0.5) * aspect };
}

/** A picture is weighed in this many cells a side, and two spots are never nearer than APART. */
const CELLS = 12;
const APART = 0.22;

/**
 * Up to `count` striking spots of a picture, the strongest first: where it is most colourful
 * and where light meets dark. `rgba` is its pixels as RGBA bytes, rows from the bottom (as a
 * texture keeps them), `width` by `height`. Where the picture is only a part of the piece (its
 * tile), `onPiece` says where on the piece a spot of it lies: the spots come back as places on
 * the piece and are kept APART there, where the zoom goes. A picture with nothing in it, or
 * whose pixels are not all there, has its middle alone, as a place on the piece like the rest.
 */
export function salientSpots(rgba: ArrayLike<number>, width: number, height: number, count: number, onPiece: (spot: Spot) => Spot = (spot) => spot): Spot[] {
  if (rgba.length < width * height * 4) return [onPiece({ x: 0.5, y: 0.5 })];
  const n = CELLS * CELLS;
  const [pixels, colour, light, lightSquared] = [new Float64Array(n), new Float64Array(n), new Float64Array(n), new Float64Array(n)];
  for (let y = 0; y < height; y++) {
    const row = Math.floor((y * CELLS) / height) * CELLS;
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const [r, g, b] = [rgba[at], rgba[at + 1], rgba[at + 2]];
      const cell = row + Math.floor((x * CELLS) / width);
      const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      pixels[cell]++;
      colour[cell] += (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
      light[cell] += luma;
      lightSquared[cell] += luma * luma;
    }
  }
  // A cell's strength: how colourful it is on average, and twice how far its light spreads.
  const strength = Array.from({ length: n }, (_, cell) => {
    if (!pixels[cell]) return 0;
    const mean = light[cell] / pixels[cell];
    return colour[cell] / pixels[cell] + 2 * Math.sqrt(Math.max(0, lightSquared[cell] / pixels[cell] - mean * mean));
  });
  const spots: Spot[] = [];
  const order = strength.map((_, cell) => cell).sort((a, b) => strength[b] - strength[a] || a - b);
  for (const cell of order) {
    if (spots.length >= count || strength[cell] < 0.02) break;
    const spot = onPiece({ x: ((cell % CELLS) + 0.5) / CELLS, y: (Math.floor(cell / CELLS) + 0.5) / CELLS });
    if (spots.every((other) => Math.hypot(spot.x - other.x, spot.y - other.y) >= APART)) spots.push(spot);
  }
  return spots.length ? spots : [onPiece({ x: 0.5, y: 0.5 })];
}

/**
 * A contour trace: its front spreads from where it began at `speed` piece-heights a second, and
 * the lines it has passed stay lit until it is `tail` piece-heights beyond them.
 */
export const TRACE = { speed: 0.5, tail: 1.3 };

/** Seconds a trace begun at `origin` takes on a piece `aspect` wide for its height: until its last lines, at the farthest corner, have gone. */
export function traceEnds(origin: Spot, aspect: number): number {
  const far = Math.max(...[0, 1].flatMap((x) => [0, 1].map((y) => Math.hypot((x - origin.x) * aspect, y - origin.y))));
  return (far + TRACE.tail) / TRACE.speed;
}
