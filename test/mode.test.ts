// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// What a site's mode (VITE_SITE_MODE) changes: which worlds there are and in what order, which
// world each element's colour leads to, and how the site carries itself.
import { expect, test } from "bun:test";
import { beginsIn, boredom, ghostHands, manner } from "../src/manner";
import { DOORS, ELEMENTS, worldForKey, worldNames } from "../src/state";

test("wild has the six worlds it always had; clear puts the look first, as its hub, and keeps the six", () => {
  expect(worldNames("wild")).toEqual(["gallery", "curved", "fold", "fourth", "dip", "pour"]);
  expect(worldNames("clear")).toEqual(["look", "gallery", "curved", "fold", "fourth", "dip", "pour"]);
});

test("the number keys open as many worlds as there are, 1 the first", () => {
  const keys = ["0", "1", "6", "7", "8", "1.5", "a", ""];
  expect(keys.map((key) => worldForKey(key, worldNames("wild")))).toEqual([null, 0, 5, null, null, null, null, null]);
  expect(keys.map((key) => worldForKey(key, worldNames("clear")))).toEqual([null, 0, 5, 6, null, null, null, null]);
});

test("every element's colour leads to a world there is in both modes, and never to a hub", () => {
  expect(Object.keys(DOORS)).toEqual([...ELEMENTS]);
  // Fire the fold, earth the dip, water the pour, air the curved, the dark and the pale the fourth.
  expect(ELEMENTS.map((element) => DOORS[element])).toEqual(["fold", "dip", "pour", "curved", "fourth", "fourth"]);
  for (const mode of ["wild", "clear"] as const) {
    for (const element of ELEMENTS) expect(worldNames(mode).indexOf(DOORS[element]), `${mode} ${element}`).toBeGreaterThan(0);
  }
});

test("wild carries itself as the engine always did", () => {
  const wild = manner("wild");
  expect(wild).toEqual({ homes: false, meltOut: 1.1, meltIn: 1.7, guides: 3, guidesMobile: 2, bores: true, autopilot: false, ghosts: 1 });
  // Its boredom and its ghost hands are the sums they always were.
  expect([0, 14, 39, 64, 500].map((idle) => boredom(idle, wild))).toEqual([0, 0, 0.5, 1, 1]);
  expect(ghostHands(2.5, 0, 0, wild)).toBe(0);
  expect(ghostHands(4.5, 0, 0, wild)).toBeCloseTo(0.225, 10);
  expect(ghostHands(60, 0, 0, wild)).toBeCloseTo(0.45, 10);
  expect(ghostHands(60, 1, 0, wild)).toBeCloseTo(1, 10);
  expect(ghostHands(60, 1, 0.5, wild)).toBeCloseTo(1.45, 10);
});

test("left alone, clear shows the art where wild wanders: an autopilot, no boredom, and ghost hands that paint less", () => {
  const [wild, clear] = [manner("wild"), manner("clear")];
  expect([wild.autopilot, clear.autopilot]).toEqual([false, true]);
  expect([0, 14, 39, 64, 500].map((idle) => boredom(idle, clear))).toEqual([0, 0, 0, 0, 0]);
  // About a third as much paint from the ghost hands (0.45 of it in wild, once the visitor has long stopped).
  expect(ghostHands(60, 0, 0, wild)).toBeCloseTo(0.45, 10);
  expect(ghostHands(60, 0, 0, clear) / 0.45).toBeCloseTo(1 / 3, 1);
  // A loud room still stirs them as much, whether or not the visitor has stopped.
  for (const idle of [0, 60]) {
    expect(ghostHands(idle, 0, 0.5, clear) - ghostHands(idle, 0, 0, clear)).toBeCloseTo(0.45, 10);
    expect(ghostHands(idle, 0, 0.5, wild) - ghostHands(idle, 0, 0, wild)).toBeCloseTo(0.45, 10);
  }
});

test("a first visit begins at the hub; later ones by the hour, or at the hub again where that is the site's manner", () => {
  expect(beginsIn(1, 14, 6, manner("wild"))).toBe(0);
  expect(beginsIn(3, 14, 6, manner("wild"))).toBe(5);
  expect(beginsIn(4, 23, 6, manner("wild"))).toBe(3);
  expect(beginsIn(1, 14, 7, manner("clear"))).toBe(0);
  expect(beginsIn(3, 14, 7, manner("clear"))).toBe(0);
});

test("clear begins every visit at its hub, changes worlds more slowly and shows fewer guides", () => {
  const [wild, clear] = [manner("wild"), manner("clear")];
  expect(clear.homes).toBe(true);
  expect(clear.meltOut).toBeGreaterThan(wild.meltOut);
  expect(clear.meltIn).toBeGreaterThan(wild.meltIn);
  expect(clear.guides).toBeLessThan(wild.guides);
  expect(clear.guidesMobile).toBeLessThan(wild.guidesMobile);
  // Still someone to speak: the guides are how the page says what can be done.
  expect(clear.guidesMobile).toBeGreaterThan(0);
});
