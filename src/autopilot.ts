// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The autopilot of a clear site (manner.ts). Once the visitor has stopped it shows the art
// itself, in beats of four to eight seconds. At the look: into a striking spot of the piece,
// its contours traced from there, back out to the whole of it, a touch on its most colourful
// spot, and then the world that suits the piece. There: a while to arrive, two touches, each
// on the most colourful of a few places it tries, and home, where the look has hung another
// piece (it does each time it is come to), seen whole for a while first. The visitor's first
// move takes everything back at once, and so does the help sheet opening: it never begins
// behind an open sheet.
//
// Autopilot decides; it is told how things stand each frame and asks for things through its
// hands, so it can be run against a made-up clock. `drive` is the one the page runs.
import { Color } from "three";
import type { Frame, Spot } from "./look";
import { damp, DOORS, ELEMENTS, elementOf, emit, S, tap, WORLD_NAMES, type WorldName } from "./state";
import { useUi } from "./store";

export type Rgb = { r: number; g: number; b: number };

/** How things stand this frame. */
export type Now = {
  /** Seconds since the visitor last did anything. */
  idle: number;
  /** The help sheet is open: the visitor is reading it, so it is not shown the art over their shoulder. */
  reading: boolean;
  /** One world is giving way to the next. */
  melting: boolean;
  here: WorldName;
  /** Where a piece hangs to be seen whole (its middle and half its size, 0..1 of the window), if one does. */
  piece: Frame | null;
  /** The colour the glass last read back and which ask it answers, while it is being asked about places. */
  seen: { ask: number; colour: Rgb } | null;
  /** The first colour of the piece on show. */
  colour: string;
};

/** What the autopilot can do. Places are the pointer's: -1..1, x right and y up. */
export type Hands = {
  show(what: "zoom" | "trace" | "back" | "yours"): void;
  /** Touch the picture at a place, whose colour was read as `colour` (null: never read). */
  tap(at: Spot, colour: Rgb | null): void;
  go(to: WorldName): void;
  /** Ask the glass what colour is at a place, as ask number `ask` (each its own, never 0); null, and 0, to stop asking. */
  probe(at: Spot | null, ask: number): void;
  /** Turn the flight toward a place; null to let it be. */
  aim(at: Spot | null): void;
};

/** Seconds the visitor has to have been idle before the autopilot begins. */
const START = 6;
/** Seconds each thing is given before the next. */
const BEAT = { zoom: 7, trace: 6, back: 4, touch: 5, again: 4 };
/** Seconds a world just arrived at is left to come clear, and the piece hung at the look to be seen whole. */
const SETTLE = 6;
/** Seconds the glass has to say what colour is at one place before that place is passed over. */
const PATIENCE = 0.5;
const PLACES = 8;

const AT_THE_LOOK = ["zoom", "trace", "back", "touch", "leave"] as const;
const ELSEWHERE = ["touch", "touch", "home"] as const;

/**
 * The places tried for a touch, `count` of them, different each `round`: on the hung piece
 * where there is one (well inside its edge), anywhere on the middle of the window otherwise.
 */
export function candidates(round: number, piece: Frame | null, count = PLACES): Spot[] {
  const over = piece ? { x: piece.x * 2 - 1, y: piece.y * 2 - 1, w: piece.w * 1.7, h: piece.h * 1.7 } : { x: 0, y: 0, w: 0.75, h: 0.7 };
  return Array.from({ length: count }, (_, i) => {
    // Two steps that never fall back into line with each other spread the places evenly.
    const n = round * count + i + 1;
    return { x: over.x + (((n * 0.754877666) % 1) * 2 - 1) * over.w, y: over.y + (((n * 0.569840291) % 1) * 2 - 1) * over.h };
  });
}

/**
 * Which of the colours read is the most colourful: the one with the most chroma, its strongest
 * channel less its weakest, which is how much colour a screen shows (saturation would let a
 * nearly black pure hue win). The first of equals; one never read loses.
 */
export function mostColourful(read: readonly (Rgb | null)[]): number {
  const vivid = read.map((c) => (c ? Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) : -1));
  return vivid.indexOf(Math.max(...vivid));
}

/**
 * The piece hung to be seen whole, as the autopilot is told of it: the look's, while its frame
 * has a width. A frame left in the shared state is no piece in any other world.
 */
export const hungAt = (here: WorldName, frame: Frame): Frame | null => (here === "look" && frame.w > 0 ? frame : null);

const tint = new Color();

/** The world that suits a piece whose first colour is `colour`: the one that colour's element leads to. */
export const worldFor = (colour: string): WorldName => DOORS[ELEMENTS[elementOf(tint.set(colour))]];

export class Autopilot {
  private driving = false;
  private here: WorldName | null = null;
  private beat = 0;
  private wait = 0;
  /** How many touches it has made: each tries other places. */
  private round = 0;
  /** How many times it has asked the glass about a place: the number of the ask it waits on. */
  private asks = 0;
  /** A touch being chosen: the places, the colours read so far, and how long the glass has been asked about this one. */
  private trying: { places: Spot[]; read: (Rgb | null)[]; asked: number } | null = null;

  tick(dt: number, now: Now, hands: Hands): void {
    if (now.idle < START || now.reading) {
      if (this.driving) this.letGo(hands);
      return;
    }
    if (!this.driving) {
      this.driving = true;
      this.here = now.here;
      this.beat = 0;
      this.wait = 0;
    }
    if (now.melting) return;
    if (now.here !== this.here) {
      // Somewhere new, by its own doing or a touch's: begin that place's beats once it is clear.
      this.here = now.here;
      this.beat = 0;
      this.wait = SETTLE;
      this.stopTrying(hands);
    }
    if (this.trying) {
      this.choose(dt, now, hands);
      return;
    }
    this.wait -= dt;
    if (this.wait > 0) return;

    const beats: readonly string[] = now.here === "look" ? AT_THE_LOOK : ELSEWHERE;
    const beat = beats[this.beat % beats.length];
    if (beat === "zoom" || beat === "trace" || beat === "back") {
      hands.show(beat);
      this.wait = BEAT[beat];
      this.beat++;
    } else if (beat === "touch") {
      const places = candidates(this.round++, now.piece);
      this.trying = { places, read: [], asked: 0 };
      hands.probe(places[0], ++this.asks);
    } else {
      // Leaving or going home. The Director goes wherever it is asked once nothing is melting
      // (Director.tsx), so the world changes and these beats begin again there; were an ask
      // ever lost, it is made again rather than the art left where it is for good.
      hands.go(beat === "leave" ? worldFor(now.colour) : "look");
      this.wait = BEAT.again;
    }
  }

  /** One frame of choosing where to touch: the glass's answer for this place, or the next place, or the touch. */
  private choose(dt: number, now: Now, hands: Hands): void {
    const trying = this.trying!;
    // Only the answer to this very ask counts: not a colour read before it, at this place or any other.
    const answered = now.seen?.ask === this.asks;
    trying.asked += dt;
    if (!answered && trying.asked < PATIENCE) return;
    const colour = now.seen?.colour;
    trying.read.push(answered && colour ? { r: colour.r, g: colour.g, b: colour.b } : null);
    trying.asked = 0;
    if (trying.read.length < trying.places.length) {
      hands.probe(trying.places[trying.read.length], ++this.asks);
      return;
    }
    const best = mostColourful(trying.read);
    this.stopTrying(hands);
    hands.aim(trying.places[best]);
    hands.tap(trying.places[best], trying.read[best]);
    this.wait = BEAT.touch;
    this.beat++;
  }

  private stopTrying(hands: Hands): void {
    if (this.trying) hands.probe(null, 0);
    this.trying = null;
  }

  /** The visitor is back: what shows is theirs as it stands, and nothing more is asked of the glass or the flight. */
  private letGo(hands: Hands): void {
    this.driving = false;
    this.stopTrying(hands);
    hands.aim(null);
    hands.show("yours");
  }
}

const pilot = new Autopilot();
const now: Now = { idle: 0, reading: false, melting: false, here: WORLD_NAMES[0], piece: null, seen: null, colour: "#888888" };
const piece: Frame = { x: 0.5, y: 0.5, w: 0, h: 0 };
const seen = { ask: 0, colour: S.hover };

const HANDS: Hands = {
  show: (what) => emit("show", what),
  tap: (at, colour) => {
    // The touch takes the colour last read: that of the place touched, not of wherever was asked about last.
    if (colour) S.hover.setRGB(colour.r, colour.g, colour.b);
    tap(at.x, at.y, "autopilot");
  },
  go: (to) => emit("next", WORLD_NAMES.indexOf(to)),
  probe: (at, ask) => {
    S.probing = at !== null;
    S.probeAsk = at ? ask : 0;
    if (at) S.probe.set(at.x, at.y);
  },
  aim: (at) => {
    S.aiming = at ? 1 : 0;
    if (at) S.aim.set(at.x, at.y);
  },
};

/** One frame of this site's autopilot (the Director runs it where the site has one). */
export function drive(dt: number): void {
  // The flight turns toward a touch for a few seconds, then wanders again.
  S.aiming = damp(S.aiming, 0, 1.5, dt);
  now.idle = S.idle;
  now.reading = useUi.getState().sheet;
  now.melting = S.melt > 0;
  now.here = WORLD_NAMES[S.world];
  piece.x = S.piece.x;
  piece.y = S.piece.y;
  piece.w = S.piece.z;
  piece.h = S.piece.w;
  now.piece = hungAt(now.here, piece);
  seen.ask = S.hoverAsk;
  now.seen = S.probing ? seen : null;
  now.colour = S.palette[0];
  pilot.tick(dt, now, HANDS);
}
