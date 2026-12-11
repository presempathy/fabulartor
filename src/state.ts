// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// Everything that changes every frame lives here as plain fields, outside React: the inputs as
// they stand now, the clocks, and the handful of numbers every world and effect reads. React
// state (store.ts) holds only what the page's few buttons and labels show.
import { Color, Vector2, type Texture } from "three";

export const WORLD_NAMES = ["gallery", "curved", "fold", "fourth", "dip", "pour"] as const;
export type WorldName = (typeof WORLD_NAMES)[number];

/** The world a number key opens: "1" the first, up to the last; null for any other key. */
export function worldForKey(key: string): number | null {
  const n = Number(key);
  return key !== "" && Number.isInteger(n) && n >= 1 && n <= WORLD_NAMES.length ? n - 1 : null;
}

/** What a touched colour is taken to be. Each has its own effect, in the picture and in sound. */
export const ELEMENTS = ["fire", "earth", "water", "air", "void", "light"] as const;
export type Element = (typeof ELEMENTS)[number];

export const S = {
  /** Seconds since the page started, and the last frame's length. */
  t: 0,
  dt: 1 / 60,

  // --- the pointer ---------------------------------------------------------------------------
  /** Pointer in -1..1 (x right, y up), its smoothed velocity per second, and whether it is held. */
  pointer: new Vector2(0, 0),
  vel: new Vector2(0, 0),
  speed: 0,
  down: false,
  /** True once a mouse has moved or a finger is down: only then does the pointer steer. */
  steering: false,
  /** How much the pointer has been circling: positive is anticlockwise. Decays. */
  swirl: 0,
  /** 0..1: how much it has been shaken back and forth. Decays. */
  shake: 0,
  /** How long the pointer has rested on one spot while the visitor is still here (seconds;
   *  it counts faster while pressed). */
  dwell: 0,
  /** Seconds since the pointer last moved. */
  moved: 9,

  // --- taps, keys, wheel ------------------------------------------------------------------------
  /** Jumps to 1 on a tap or a key and decays; worlds use it as a kick. */
  pulse: 0,
  /** Wheel and pinch as a push that fades: positive is forward. */
  depthVel: 0,
  /** Arrow keys held now: forward/back and left/right, each -1..1; shift held. */
  thrust: 0,
  strafe: 0,
  boost: false,
  /** Eight dials the letter keys turn (each -1..1, drifting back to 0). Every world wires them
   *  to different things, so every letter does something different everywhere. */
  spell: new Float32Array(8),

  // --- what was touched ----------------------------------------------------------------------
  /** The colour under the pointer on screen right now (as displayed). */
  hover: new Color("#888888"),
  /** The last tap: where on screen (0..1), how long ago, its colour, and what that colour is. */
  touch: { uv: new Vector2(0.5, 0.5), age: 99, color: new Color("#888888"), element: 0 },
  /** One slowly fading level per element (see ELEMENTS), raised by taps on that kind of colour. */
  el: new Float32Array(6),

  // --- sound heard ---------------------------------------------------------------------------
  /** Microphone: overall level and three bands, each 0..1. Zero while it is off. */
  mic: 0,
  bass: 0,
  mid: 0,
  treble: 0,
  /** The loudest pitch as a place in the octave (0..1), and a pulse on each sudden sound. */
  pitch: 0,
  beat: 0,

  // --- attention -----------------------------------------------------------------------------
  /** How busy the visitor has been lately (0..1), seconds since they last did anything, and
   *  how bored the site has become of waiting (0..1). */
  energy: 0,
  idle: 3,
  bored: 0,
  /** The eye that opens where the pointer rests: how open (0..1; all the way only while
   *  pressed) and where (0..1 on screen). */
  eye: 0,
  eyeAt: new Vector2(0.5, 0.5),
  /** True after falling through the eye, until the press that did it is let go: one press, one fall. */
  eyeSpent: false,
  /** Which way of seeing is on (0 painted, 1 lines, 2 heat) and the smoothed value shaders use. */
  seeMode: 0,
  see: 0,

  // --- the device ----------------------------------------------------------------------------
  /** Which way is down on the screen (x right, y up), from the phone's tilt. */
  gravity: new Vector2(0, -1),
  /** Width over height of the window. */
  aspect: 1,
  /** True on a small or touch screen: worlds use fewer and smaller things. */
  mobile: false,

  // --- the show ------------------------------------------------------------------------------
  /** Global hue turn (0..1) that drifts with the hour. */
  hue: 0,
  /** 0..1 while one world melts into the next. */
  melt: 0,
  /** Jumps to 1 when a world shifts dimension inside itself, and decays: a jolt on the glass. */
  jolt: 0,
  world: 0,
  /** The colours the paint and lights use now: taken from the pieces on show. */
  palette: ["#ff3d7f", "#ffd23f", "#3ddcff", "#7b2dff", "#18e08a"] as string[],
  /** The piece the visitor last chose (by diving into it or touching its colour), or -1. */
  focus: -1,
  /** The picture the page showed one frame ago: the site, hung inside itself. */
  self: { value: null as Texture | null },
  /** A still of the world the visitor last left: the gallery hangs it. */
  memory: { value: null as Texture | null },
  /** True once there is such a still. */
  remembered: false,
};

type Events = {
  /** A tap at x, y in -1..1. */
  tap: (x: number, y: number) => void;
  key: (key: string) => void;
  /** Go somewhere else: the next world, or the one given. */
  next: (world?: number) => void;
  /** Something asked for a shift of dimension inside the current world. */
  shift: (why: string) => void;
  /** A word was typed that the site knows. */
  word: (word: string) => void;
  /** A guide said something. */
  say: (text: string, x: number, y: number) => void;
};

const listeners: { [K in keyof Events]: Set<Events[K]> } = {
  tap: new Set(),
  key: new Set(),
  next: new Set(),
  shift: new Set(),
  word: new Set(),
  say: new Set(),
};

/** Listen for an event. Returns the function that stops listening. */
export function on<K extends keyof Events>(name: K, fn: Events[K]): () => void {
  listeners[name].add(fn);
  return () => {
    listeners[name].delete(fn);
  };
}

export function emit<K extends keyof Events>(name: K, ...args: Parameters<Events[K]>): void {
  for (const fn of listeners[name]) (fn as (...a: Parameters<Events[K]>) => void)(...args);
}

/** The soonest one shift may follow another, in seconds: the longest a world takes to shift. */
const SHIFT_GAP = 1.5;
let lastShift = -Infinity;

/**
 * Asks for a dimension shift. A wall or a shake asks on every frame it lasts, so only one shift
 * is delivered, and the next no sooner than SHIFT_GAP later: every listener (the sound, the
 * jolt, the world) hears it once. Ask through this, never by emitting "shift" directly.
 */
export function askShift(why: string): void {
  if (S.t - lastShift < SHIFT_GAP) return;
  lastShift = S.t;
  emit("shift", why);
}

/**
 * Which of four paintings the body in grid cell (x, y, z) of the fourth world wears: the same
 * 32-bit integer hash as that world's shader (slotOf in worlds/Fourth.tsx), so a tap changes
 * the painting the tapped body really shows.
 */
export function slotOf(x: number, y: number, z: number): number {
  let h = (Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663) ^ Math.imul(z | 0, 83492791)) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1540483477) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return h & 3;
}

/** A repeatable random number in 0..1 from an integer. */
export function hash(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

/**
 * The step of a walk through `n` pieces that visits every one: a prime that does not divide
 * `n`. 37 for most sets; 41 when `n` is a multiple of 37 (a set holds at most 256, so never of
 * both).
 */
export const stride = (n: number) => (n % 37 === 0 ? 41 : 37);

export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Move a toward b so that the gap halves every `halfLife` seconds, whatever the frame rate. */
export const damp = (a: number, b: number, halfLife: number, dt: number) => lerp(b, a, Math.pow(0.5, dt / halfLife));

const hsl = { h: 0, s: 0, l: 0 };

/** Which element a colour is: dark is void, pale is light, and the rest go by hue. */
export function elementOf(color: Color): number {
  color.getHSL(hsl);
  if (hsl.l < 0.13) return 4;
  if (hsl.l > 0.84 || (hsl.s < 0.12 && hsl.l > 0.6)) return 5;
  const h = hsl.h;
  if (h < 0.17 || h > 0.93) return 0; // reds, oranges, yellows: fire
  if (h < 0.45) return 1; // greens: earth
  if (h < 0.72) return 2; // cyans and blues: water
  return 3; // violets and magentas: air
}
