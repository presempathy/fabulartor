// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

import { afterAll, beforeEach, expect, test } from "bun:test";
import { godel } from "../src/godel";

// The page's storage, address and window, as godel uses them.
const kept = new Map<string, string>();
const g = globalThis as Record<string, unknown>;
const place = { hash: "", origin: "https://example.test", pathname: "/" };
const stood = {
  localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) },
  // The write that follows a symbol by a moment is never run: nothing here reads it, and a real
  // timer would outlive this file and find these stand-ins gone.
  window: { addEventListener: () => undefined, setTimeout: () => 1, clearTimeout: () => undefined },
  location: place,
};
// What was there before is put back afterwards, so no later test file reads these stand-ins.
const before = Object.fromEntries(Object.keys(stood).map((name) => [name, g[name]]));
Object.assign(g, stood);
afterAll(() => {
  for (const [name, value] of Object.entries(before)) {
    if (value === undefined) delete g[name];
    else g[name] = value;
  }
});

beforeEach(() => {
  kept.clear();
  place.hash = "";
});

test("a symbol that is not a number is not recorded", () => {
  godel.load();
  expect(godel.push(Number.NaN)).toBe(false);
  expect(godel.codes).toEqual([]);
  godel.push(4);
  expect(godel.codes).toEqual([4]);
});

test("a stored record whose `codes` is not a string of the digits 1 to 9 is ignored, and the visit still counted", () => {
  kept.set("fabulartor.godel", JSON.stringify({ codes: "12x0", epoch: 2, visits: 5 }));
  godel.load();
  expect(godel.codes).toEqual([]);
  expect(godel.n).toBe(1n);
  expect([godel.epoch, godel.visits]).toEqual([2, 6]);
});

test("a link opens on its number and epoch, and the page gives the same link back", () => {
  // `g` is not the number in decimal: it is the codes that make it, one digit each. Codes 1 and
  // 2 are the exponents of the first two primes, so this link's number is 2^1 x 3^2, eighteen.
  place.hash = "#g=12&e=3";
  godel.load();
  expect(godel.codes).toEqual([1, 2]);
  expect(godel.n).toBe(2n ** 1n * 3n ** 2n);
  expect(godel.epoch).toBe(3);
  expect(godel.link()).toBe("https://example.test/#g=12&e=3");
});
