// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

import { expect, test } from "bun:test";
import { slotOf } from "../src/state";

// The expected slots are the fourth world's shader hash worked in unsigned 32-bit arithmetic
// (Python, masking every product to 32 bits), so the tap handler must agree with the graphics
// card on which painting a tapped body wears, negative cells included.
test("slotOf agrees with the shader's 32-bit hash", () => {
  const cells: [number, number, number][] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, -1, -1], [5, -3, 12], [-200, 7, 999], [123456, -654321, 42]];
  expect(cells.map(([x, y, z]) => slotOf(x, y, z))).toEqual([0, 3, 1, 0, 3, 1, 3, 2]);
});
