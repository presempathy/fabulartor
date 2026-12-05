// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

const SAMPLE = 0.25; // seconds of frames in one sample
const WINDOW = 10; // samples weighed at a time
const SLOW_FPS = 40;
const SLOW = 8; // three in four of the window, rounded up

/**
 * A frame-rate watch. Each call is one frame `dt` seconds long, and returns true when frames
 * keep coming too slowly: eight of the last ten quarter-second samples under 40 a second. The
 * window empties after it says so, so the resolution steps down one notch at a time.
 */
export function frameWatch(): (dt: number) => boolean {
  let frames = 0;
  let time = 0;
  let samples: number[] = [];
  return (dt) => {
    frames++;
    time += dt;
    if (time < SAMPLE) return false;
    samples.push(frames / time);
    frames = 0;
    time = 0;
    if (samples.length < WINDOW) return false;
    const slow = samples.filter((fps) => fps < SLOW_FPS).length >= SLOW;
    samples = slow ? [] : samples.slice(1);
    return slow;
  };
}
