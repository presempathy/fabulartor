// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

import { expect, test } from "bun:test";
import { light, rollOff, wordElements } from "../src/light";

const calm = { t: 0, bored: 0, pulse: 0, bass: 0, melt: 0, pale: 0 };
const wild = { t: 1, bored: 1, pulse: 1, bass: 1, melt: 1, pale: 1 };

test("with whiteouts, a frame is as bright as it always was", () => {
  // The numbers Post.tsx used before there was a choice (docs/plan-clear-mode.md, step 2).
  expect(light(wild, true)).toEqual({
    invert: 0.5 + 0.5 * Math.sin(0.6),
    bloom: 0.5 + 0.9 + 1.2 + 0.8 + 0.8,
    flood: 0.4,
    negative: 1,
    ring: 1.6,
    knee: 0,
  });
  // The invert waits until the page is bored past 0.9.
  expect(light({ ...wild, bored: 0.9 }, true).invert).toBe(0);
  expect(light(calm, true).bloom).toBe(0.5);
});

test("without whiteouts, nothing inverts, the bloom is capped and the light is softened", () => {
  for (const moment of [calm, wild, { ...wild, t: 2.6 }]) {
    const soft = light(moment, false);
    expect(soft.invert).toBe(0);
    expect(soft.bloom).toBeLessThanOrEqual(0.9);
    expect(soft.flood).toBeCloseTo(0.4 / 3, 6);
    expect(soft.negative).toBe(0.5);
    expect(soft.ring).toBe(0.8);
    // Above 0.8 a channel rolls off towards 1 rather than clipping to flat white.
    expect(soft.knee).toBe(0.8);
  }
  // A calm frame's bloom is what it was.
  expect(light(calm, false).bloom).toBe(0.5);
});

test("above the knee a channel rolls off towards white and never reaches it", () => {
  // At or under the knee, unchanged.
  for (const c of [0, 0.3, 0.8]) expect(rollOff(c, 0.8)).toBe(c);
  // Above it, under 1 however bright, and brighter for a brighter channel.
  const above = [0.81, 1, 2, 8, 100].map((c) => rollOff(c, 0.8));
  for (const c of above) expect(c).toBeLessThan(1);
  for (let i = 1; i < above.length; i++) expect(above[i]).toBeGreaterThan(above[i - 1]);
  // A worked point: 2 is 1.2 over the knee, so 2 / 2.2.
  expect(rollOff(2, 0.8)).toBeCloseTo(2 / 2.2, 12);
});

test("the site's word sets every element with whiteouts, and all but void and light without", () => {
  // Elements, as state.ts's ELEMENTS names them: 0 fire, 1 earth, 2 water, 3 air, 4 void, 5 light.
  expect(wordElements(true)).toEqual([0, 1, 2, 3, 4, 5]);
  expect(wordElements(false)).toEqual([0, 1, 2, 3]);
});
