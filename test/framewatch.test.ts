// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

import { expect, test } from "bun:test";
import { frameWatch } from "../src/framewatch";

// 32 and 64 frames a second fill a quarter-second sample exactly (8 and 16 frames of 1/32 and
// 1/64 s, both exact in binary): one is under 40, the other is not.
const SLOW = 32;
const FAST = 64;

/** Feeds one sample's frames at `fps`; true when the watch said "step down" on any of them. */
function sample(tick: (dt: number) => boolean, fps: number): boolean {
  let declined = false;
  for (let i = 0; i < fps / 4; i++) declined = tick(1 / fps) || declined;
  return declined;
}

const feed = (tick: (dt: number) => boolean, rates: number[]) => rates.map((fps) => sample(tick, fps));

test("eight slow samples of ten step down once, on the tenth", () => {
  const tick = frameWatch();
  const said = feed(tick, [...Array(8).fill(SLOW), FAST, FAST]);
  expect(said).toEqual([...Array(9).fill(false), true]);
});

test("seven slow samples of ten do not", () => {
  const tick = frameWatch();
  expect(feed(tick, [...Array(7).fill(SLOW), FAST, FAST, FAST])).not.toContain(true);
});

test("smooth frames never step down", () => {
  const tick = frameWatch();
  expect(feed(tick, Array(40).fill(FAST))).not.toContain(true);
});

test("after stepping down, the next step waits for ten fresh samples", () => {
  const tick = frameWatch();
  const said = feed(tick, Array(20).fill(SLOW));
  expect(said.flatMap((d, i) => (d ? [i] : []))).toEqual([9, 19]);
});

test("the window slides: slow samples that arrive late still count", () => {
  const tick = frameWatch();
  const said = feed(tick, [FAST, FAST, FAST, ...Array(8).fill(SLOW)]);
  expect(said.flatMap((d, i) => (d ? [i] : []))).toEqual([10]);
});
