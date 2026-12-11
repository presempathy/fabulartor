// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// How bright a frame may get. With whiteouts (a site's local file, local.ts), the numbers are the
// ones this page always had: the bored invert, a bloom that climbs past 4, the light element's
// flood from the touch. Without them, the default, no frame washes out to white: the whole frame
// never turns to its negative, the bloom is capped, the light element's flood is a third, the
// void element's negative around a touch is halved, the eye's ring is softened, and above a knee
// every channel rolls off towards white (rollOff) instead of clipping to it. Post.tsx applies
// these each frame. Elements are state.ts's ELEMENTS: 0 fire, 1 earth, 2 water, 3 air, 4 void,
// 5 light.

/** Whether this build may wash a frame out to white: vite.config.ts sets it from local.ts. */
export const WHITEOUTS: boolean = import.meta.env.WHITEOUTS === "on";

/** What the frame's light depends on, from state.ts's S (`pale` is S.el[5], the light element). */
export type Moment = { t: number; bored: number; pulse: number; bass: number; melt: number; pale: number };

export type Light = {
  /** How far the frame turns to its negative (0 to 1). */
  invert: number;
  /** The bloom pass's intensity. */
  bloom: number;
  /** The light element's flood from the touch. */
  flood: number;
  /** How far the void element turns the touch's surroundings negative (0 to 1). */
  negative: number;
  /** The eye's bright ring. */
  ring: number;
  /** Where a channel starts to roll off towards white; 0 for none. */
  knee: number;
};

/** The frame's light at moment `m`, with or without whiteouts. */
export function light(m: Moment, whiteouts: boolean): Light {
  const bloom = 0.5 + m.pulse * 0.9 + m.bass * 1.2 + m.melt * 0.8 + m.pale * 0.8;
  if (whiteouts) {
    // Once bored, the whole frame pulses towards its negative; a dark frame turns white.
    return { invert: m.bored > 0.9 ? 0.5 + 0.5 * Math.sin(m.t * 0.6) : 0, bloom, flood: 0.4, negative: 1, ring: 1.6, knee: 0 };
  }
  return { invert: 0, bloom: Math.min(bloom, 0.9), flood: 0.4 / 3, negative: 0.5, ring: 0.8, knee: 0.8 };
}

/**
 * What the knee does to one channel `c`: unchanged at or under `knee`, then rolling off towards 1
 * without reaching it. Post.tsx's trip shader applies this same expression to every channel
 * (`col /= 1.0 + max(col - uKnee, 0.0)`), where no test can run it.
 */
export const rollOff = (c: number, knee: number): number => c / (1 + Math.max(c - knee, 0));

/**
 * The elements the site's word sets at once: all six with whiteouts; without them fire, earth,
 * water and air, since void and light together wash the frame out.
 */
export const wordElements = (whiteouts: boolean): number[] => (whiteouts ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3]);
