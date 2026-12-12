// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// What counts as a tap, what the wheel does and whose the Tab, Space and Enter keys are, against
// stand-ins: there is no window, pointer or key here. Each event is an object with the fields the
// page reads, handed to the listener the page put on the window.
import { afterAll, beforeEach, expect, test } from "bun:test";

/** An element, by where it is: in the buttons ("nav"), in the sheet (".sheet"), or in neither. */
class Element {
  constructor(readonly inside = "") {}
  closest(selector: string): Element | null {
    return selector.split(", ").includes(this.inside) ? this : null;
  }
}
class HTMLButtonElement extends Element {}
class HTMLAnchorElement extends Element {}

const listeners = new Map<string, (event: object) => void>();
const g = globalThis as Record<string, unknown>;
const stood = {
  window: {
    innerWidth: 800,
    innerHeight: 600,
    // A timer the page asks for is never armed: none can then fire during a later file's tests,
    // which run in this same process.
    setTimeout: () => 0,
    clearTimeout: () => undefined,
    addEventListener: (type: string, on: (event: object) => void) => void listeners.set(type, on),
    removeEventListener: (type: string) => void listeners.delete(type),
  },
  document: { documentElement: { addEventListener: () => undefined, removeEventListener: () => undefined } },
  Element,
  HTMLButtonElement,
  HTMLAnchorElement,
};
const before = Object.fromEntries(Object.keys(stood).map((name) => [name, g[name]]));
Object.assign(g, stood);
/** What is undone when this file ends, and then the globals put back, whatever happened below. */
const undo: (() => void)[] = [];
afterAll(() => {
  try {
    undo.forEach((stop) => stop());
  } finally {
    for (const [name, value] of Object.entries(before)) {
      if (value === undefined) delete g[name];
      else g[name] = value;
    }
  }
});

const { attachInputs } = await import("../src/inputs");
const { on, S } = await import("../src/state");
const { godel } = await import("../src/godel");
// Every tap below adds a symbol to the visitor's number, which is this whole process's: the
// files run after this one get it back as it was.
const number = { codes: [...godel.codes], n: godel.n, epoch: godel.epoch };
undo.push(() => void Object.assign(godel, number));
undo.push(attachInputs());
/** What the page made of the events: taps, moves to the next world, and shifts. */
const seen = { taps: 0, nexts: 0, shifts: 0 };
undo.push(on("tap", () => void seen.taps++), on("next", () => void seen.nexts++), on("shift", () => void seen.shifts++));

const picture = new Element();
/** Sends one event to the page's listener for it; how often the page kept it from the browser. */
function send(type: string, fields: object = {}): number {
  let prevented = 0;
  listeners.get(type)?.({ type, target: picture, clientX: 400, clientY: 300, pointerType: "touch", preventDefault: () => void prevented++, ...fields });
  return prevented;
}
const down = (pointerId: number, fields: object = {}) => send("pointerdown", { pointerId, ...fields });
const up = (pointerId: number, fields: object = {}) => send("pointerup", { pointerId, ...fields });
const key = (name: string, fields: object = {}) => send("keydown", { key: name, ...fields });

beforeEach(() => {
  send("blur"); // lets go of every pointer and key still held
  Object.assign(seen, { taps: 0, nexts: 0, shifts: 0 });
  S.depthVel = 0;
  S.seeMode = 0;
  S.t += 10; // long enough since the last shift for the next one to be let through
});

test("a visitor's tap adds a symbol to their number: which quarter of the window it was in", () => {
  const from = godel.codes.length;
  // Lower left, lower right, upper left, upper right (the window here is 800 by 600).
  for (const [clientX, clientY] of [[100, 500], [700, 500], [100, 100], [700, 100]]) {
    down(1, { clientX, clientY });
    up(1, { clientX, clientY });
  }
  expect(seen.taps).toBe(4);
  expect(godel.codes.slice(from)).toEqual([1, 2, 3, 4]);
});

test("a tap is one pointer, down alone and let go: not one of two, a cancelled one, one on a button, or one let go after the window lost focus", () => {
  down(1);
  up(1);
  expect(seen.taps).toBe(1);
  // A second pointer joins: neither release is a tap, whichever comes first.
  down(1);
  down(2);
  up(2);
  up(1);
  down(1);
  down(2);
  up(1);
  up(2);
  expect(seen.taps).toBe(1);
  // The browser took the pointer away (a scroll began, say).
  down(1);
  send("pointercancel", { pointerId: 1 });
  expect(seen.taps).toBe(1);
  // Pressed on one of the page's own buttons, and on the sheet.
  for (const inside of ["nav", ".sheet"]) {
    const target = new HTMLButtonElement(inside);
    down(1, { target });
    up(1, { target });
  }
  expect(seen.taps).toBe(1);
  // The window lost focus mid-press: the release that follows is not a tap, nor a sign of life.
  down(1);
  send("blur");
  S.idle = 5;
  up(1);
  expect([seen.taps, S.idle]).toEqual([1, 5]);
  // And the press after that is a tap again.
  down(1);
  up(1);
  expect([seen.taps, S.idle]).toEqual([2, 0]);
});

test("a press on one of the page's own buttons, and the wheel over the sheet, are not for the picture but are the visitor doing something", () => {
  for (const inside of ["nav", ".sheet"]) {
    S.idle = 9;
    down(1, { target: new HTMLButtonElement(inside) });
    expect(S.idle).toBe(0);
    up(1, { target: new HTMLButtonElement(inside) });
    S.idle = 9;
    expect(send("wheel", { deltaY: 40, deltaMode: 0, target: new Element(inside) })).toBe(0);
    expect(S.idle).toBe(0);
  }
  expect([seen.taps, S.depthVel]).toEqual([0, 0]);
});

test("the wheel flies and is kept from the browser; with Ctrl or Cmd (a trackpad pinch), or over the buttons or the sheet, it is the browser's", () => {
  expect(send("wheel", { deltaY: -100, deltaMode: 0 })).toBe(1);
  expect(S.depthVel).toBeGreaterThan(0); // the wheel pushed away goes forward
  S.depthVel = 0;
  for (const how of [{ ctrlKey: true }, { metaKey: true }, { target: new Element("nav") }, { target: new Element(".sheet") }]) {
    expect(send("wheel", { deltaY: -100, deltaMode: 0, ...how })).toBe(0);
  }
  expect(S.depthVel).toBe(0);
});

test("Tab, Space and Enter are the page's off a button or link, their held-down repeats too, which do nothing more; on one they are the browser's", () => {
  const button = new HTMLButtonElement("nav");
  const link = new HTMLAnchorElement();
  // Tab: another way of seeing. Shift with it reaches the buttons, so that one is the browser's.
  expect([key("Tab"), S.seeMode]).toEqual([1, 1]);
  expect([key("Tab", { repeat: true }), S.seeMode]).toEqual([1, 1]);
  expect([key("Tab", { shiftKey: true }), S.seeMode]).toEqual([0, 1]);
  expect([key("Tab", { target: button }), S.seeMode]).toEqual([0, 1]);
  // Enter: the next world.
  expect([key("Enter"), seen.nexts]).toEqual([1, 1]);
  expect([key("Enter", { repeat: true }), seen.nexts]).toEqual([1, 1]);
  expect([key("Enter", { target: link }), seen.nexts]).toEqual([0, 1]);
  // Space: a shift. Time moves on before each, so only the key decides whether another follows.
  expect([key(" "), seen.shifts]).toEqual([1, 1]);
  S.t += 10;
  expect([key(" ", { repeat: true }), seen.shifts]).toEqual([1, 1]);
  S.t += 10;
  expect([key(" ", { target: button }), seen.shifts]).toEqual([0, 1]);
});
