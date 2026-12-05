// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

import { expect, test } from "bun:test";
import { stride } from "../src/state";

test("the walk through the pieces visits every one, for every set size up to the cap", () => {
  for (let n = 1; n <= 256; n++) {
    const step = stride(n);
    const seen = new Set<number>();
    for (let i = 0, at = 0; i < n; i++, at = (at + step) % n) seen.add(at);
    expect(seen.size).toBe(n);
  }
});

test("a set of 37 or 74 pieces is walked through, not stuck on one", () => {
  expect(stride(37) % 37).not.toBe(0);
  expect(stride(74) % 37).not.toBe(0);
});
