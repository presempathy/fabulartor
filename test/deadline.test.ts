// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

import { expect, test } from "bun:test";
import { deadline } from "../src/deadline";
import { worldForKey } from "../src/state";

const never = new Promise<void>(() => undefined);
/** What `p` has done after `ms`: its value, its error's message, or "pending". */
const after = (p: Promise<unknown>, ms: number) =>
  Promise.race([p.then((v) => v, (e: Error) => e.message), new Promise((r) => setTimeout(() => r("pending"), ms))]);

test("a load that finishes in time is ready", async () => {
  expect(await after(deadline(Promise.resolve("loaded"), 50, "too long").done, 20)).toBe("loaded");
});

test("a load that fails says why", async () => {
  expect(await after(deadline(Promise.reject(new Error("bad index")), 50, "too long").done, 20)).toBe("bad index");
});

test("a load that never settles fails with the deadline's words", async () => {
  expect(await after(deadline(never, 10, "the art took too long to load").done, 60)).toBe("the art took too long to load");
});

test("a cancelled deadline never fires", async () => {
  const load = deadline(never, 10, "too long");
  load.cancel();
  expect(await after(load.done, 60)).toBe("pending");
});

test("the number keys open the worlds in order, 1 the first; other keys none", () => {
  expect(["1", "2", "3", "4", "5", "6"].map((key) => worldForKey(key))).toEqual([0, 1, 2, 3, 4, 5]);
  expect(["0", "7", "1.5", "a", ""].map((key) => worldForKey(key))).toEqual([null, null, null, null, null]);
});
