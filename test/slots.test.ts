// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// A slot against a stand-in bank: the real one needs a browser to decode pictures. Each ask
// for a full picture is held until the test answers it, with a texture or with null (will not come).
import { expect, mock, test } from "bun:test";

type Answer = (texture: { name: string } | null) => void;
const asked: [number, Answer][] = [];
const blank = (i: number) => ({ name: `blank ${i}` });
mock.module("../src/art", () => ({
  ART: { color: Array.from({ length: 4 }, (_, i) => ({ a: 1 + i / 10, p: [] })) },
  bank: { blank, hero: (i: number, onReady: Answer) => void asked.push([i, onReady]) },
  paletteOf: () => [],
  wrapColor: (i: number) => ((Math.floor(i) % 4) + 4) % 4,
}));
const { Slot } = await import("../src/slots");

/** Answers every ask still held for piece `i`. */
function answer(i: number, texture: { name: string } | null): void {
  const now = asked.filter(([k]) => k === i);
  asked.splice(0, asked.length, ...asked.filter(([k]) => k !== i));
  for (const [, fn] of now) fn(texture);
}

test("a picture that will not come leaves the piece's own average colour, and says so", () => {
  const slot = new Slot(0);
  answer(0, { name: "picture 0" });
  slot.set(2);
  answer(2, null);
  expect(slot.uniform.value).toEqual(blank(2));
  expect([slot.piece, slot.aspect, slot.ready, slot.missing]).toEqual([2, 1.2, false, true]);
  // Asked for again, it is no longer missing while it is on its way.
  slot.set(2);
  expect(slot.missing).toBe(false);
  answer(2, { name: "picture 2" });
  expect([slot.uniform.value, slot.ready, slot.missing]).toEqual([{ name: "picture 2" }, true, false]);
});

test("a slot that takes a piece still on its way gets the picture when it comes", () => {
  const first = new Slot(0);
  const second = new Slot(1);
  answer(0, { name: "picture 0" });
  first.take(second); // second's picture has not come yet
  expect([first.piece, first.ready]).toEqual([1, false]);
  answer(1, { name: "picture 1" });
  expect([first.uniform.value, first.ready]).toEqual([{ name: "picture 1" }, true]);
  expect(second.uniform.value).toEqual({ name: "picture 1" });
});

test("a slot that takes a piece known not to come says so at once, and asks for nothing", () => {
  const first = new Slot(0);
  const second = new Slot(3);
  answer(0, { name: "picture 0" });
  answer(3, null);
  expect(second.missing).toBe(true);
  first.take(second);
  expect([first.uniform.value, first.piece, first.aspect, first.ready, first.missing]).toEqual([blank(3), 3, 1.3, false, true]);
  expect(asked).toEqual([]);
});
