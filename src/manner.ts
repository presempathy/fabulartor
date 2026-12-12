// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// How a site carries itself where its two modes differ (VITE_SITE_MODE, site.ts). Wild is the
// engine as it always was. Clear is for seeing the art: every visit begins at its hub, the look;
// one world gives way to the next more slowly; fewer guides are out at once; and left alone it
// does not grow bored and wander, it shows the art (autopilot.ts), with the ghost hands painting
// less across it. What the look world itself adds, and the calmer glass over its piece, are in
// worlds/Look.tsx and Post.tsx.
import { SITE, type Mode } from "./site";
import { clamp } from "./state";

export type Manner = {
  /** Whether every visit begins at the hub. Otherwise the first does, and later ones go by the hour. */
  homes: boolean;
  /** Seconds one world takes to melt away, and the next takes to come clear. */
  meltOut: number;
  meltIn: number;
  /** How many guides are out at once, and how many on a phone. */
  guides: number;
  guidesMobile: number;
  /** Whether the site grows bored of waiting (S.bored): stranger the longer it is left. */
  bores: boolean;
  /** Whether an autopilot shows the art once the visitor stops. Otherwise the site wanders from world to world by itself. */
  autopilot: boolean;
  /**
   * The share of their idle painting the ghost hands do once the visitor stops (1: all of it).
   * A site that does not grow bored never adds boredom's part to that painting, so there this
   * scales its unbored strength; what a loud room stirs is not scaled.
   */
  ghosts: number;
};

/** The manner of a site in `mode`. */
export const manner = (mode: Mode): Manner =>
  mode === "clear"
    ? { homes: true, meltOut: 2, meltIn: 2.6, guides: 2, guidesMobile: 1, bores: false, autopilot: true, ghosts: 0.35 }
    : { homes: false, meltOut: 1.1, meltIn: 1.7, guides: 3, guidesMobile: 2, bores: true, autopilot: false, ghosts: 1 };

/** This site's. */
export const MANNER = manner(SITE.mode);

/**
 * The world a visit begins in, of `worlds`: the hub (the first) on a first visit, and on every
 * visit where that is the site's manner; otherwise one picked by the hour and the visit's number.
 */
export const beginsIn = (visits: number, hour: number, worlds: number, of: Manner = MANNER): number => (visits <= 1 || of.homes ? 0 : (hour + visits) % worlds);

/** How bored the site is to become (0..1) of a visitor idle for `idle` seconds: from 14 s on, where it grows bored at all. */
export const boredom = (idle: number, of: Manner = MANNER): number => (of.bores ? clamp((idle - 14) / 50) : 0);

/**
 * How hard the ghost hands paint (0: not at all) once the visitor has been idle for `idle`
 * seconds, the site being `bored` (0..1) and the room `mic` loud (0..1). A loud room stirs them
 * as much in either mode. This is how much they paint anywhere on the window: that their paint
 * is fainter still over a hung piece is the glass's doing (uCalm in Post.tsx).
 */
export const ghostHands = (idle: number, bored: number, mic: number, of: Manner = MANNER): number =>
  clamp((idle - 2.5) / 4) * (0.45 + 0.55 * bored) * of.ghosts + mic * 0.9;
