// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

import { beforeEach, expect, test } from "bun:test";
import { askShift, on, S } from "../src/state";

// S.t is the page's clock, and like the page each test only moves it forward: winding it back
// would put it before the last shift askShift remembers. Each test starts well past that shift.
beforeEach(() => {
  S.t += 100;
});

/** Runs `frames` frames at 60 a second, asking for a shift on each; returns when each shift came. */
function hold(frames: number): number[] {
  const start = S.t;
  const heard: number[] = [];
  const off = on("shift", () => heard.push(+(S.t - start).toFixed(3)));
  for (let i = 0; i < frames; i++) {
    S.t += 1 / 60;
    askShift("wall");
  }
  off();
  return heard;
}

test("a wall held for a second is one shift, not one a frame", () => {
  expect(hold(60)).toEqual([0.017]);
});

test("held on, the next shift comes once the last one has had its time", () => {
  // The first frame, then the first frame at least 1.5 s after the shift before it.
  expect(hold(60 * 4)).toEqual([0.017, 1.517, 3.017]);
});
