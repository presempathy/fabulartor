// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The autopilot of a clear site (src/autopilot.ts), run against a made-up clock, a made-up
// glass that answers what colour is where, and hands that only write down what they were
// asked to do.
import { expect, test } from "bun:test";
import { Color } from "three";
import { Autopilot, candidates, drive, hungAt, mostColourful, worldFor, type Hands, type Now, type Rgb } from "../src/autopilot";
import { Pilot } from "../src/fly";
import type { Spot } from "../src/look";
import { colourRead, DOORS, ELEMENTS, elementOf, emit, on, S, tap, whereToRead, WORLD_NAMES } from "../src/state";
import { closeSheet, hearSheet, toggleSheet, useUi } from "../src/store";

const GREY: Rgb = { r: 0.5, g: 0.5, b: 0.5 };
const PIECE = { x: 0.5, y: 0.52, w: 0.2, h: 0.3 };
const FRAME = 0.1;
/** A stretch of the made-up clock, which is a sum of FRAMEs, to the thousandth of a second. */
const seconds = (span: number) => Math.round(span * 1000) / 1000;

/** A site with nobody at it: what the autopilot is told each frame, and a record of what it did. */
function rig(colourAt: (at: Spot) => Rgb | null = () => GREY) {
  const now: Now = { idle: 6, reading: false, melting: false, here: "look", piece: PIECE, seen: null, colour: "#ff2200" };
  const did: { what: string; at: number }[] = [];
  const probed: Spot[] = [];
  const held = { probe: null as Spot | null, ask: 0, aim: null as Spot | null, taps: [] as { at: Spot; colour: Rgb | null }[] };
  const asks: number[] = [];
  let clock = 0;
  const hands: Hands = {
    show: (what) => did.push({ what: `show ${what}`, at: clock }),
    tap: (at, colour) => {
      held.taps.push({ at, colour });
      did.push({ what: "tap", at: clock });
    },
    go: (to) => did.push({ what: `go ${to}`, at: clock }),
    probe: (at, ask) => {
      held.probe = at;
      held.ask = ask;
      if (at) probed.push(at);
      if (at) asks.push(ask);
    },
    aim: (at) => {
      held.aim = at;
    },
  };
  const pilot = new Autopilot();
  /** One frame: the glass answers what was asked in the frame before, saying which ask it answers. */
  const frame = () => {
    const colour = held.probe ? colourAt(held.probe) : null;
    now.seen = held.probe && colour ? { ask: held.ask, colour } : null;
    pilot.tick(FRAME, now, hands);
    now.idle += FRAME;
    clock += FRAME;
  };
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds / FRAME); i++) frame();
  };
  /** Runs until `what` has been done once more, or `limit` seconds pass. */
  const until = (what: string, limit = 30) => {
    const before = did.filter((d) => d.what === what).length;
    for (let i = 0; i < limit / FRAME && did.filter((d) => d.what === what).length === before; i++) frame();
    expect(did.filter((d) => d.what === what).length, `"${what}" within ${limit} s`).toBe(before + 1);
  };
  return { now, did, probed, asks, held, frame, run, until, whats: () => did.map((d) => d.what) };
}

test("it does nothing until the visitor has been idle for six seconds", () => {
  const site = rig();
  site.now.idle = 0;
  site.run(5.7);
  expect(site.did).toEqual([]);
  expect(site.probed).toEqual([]);
  site.run(0.6);
  expect(site.whats()).toEqual(["show zoom"]);
});

test("at the look its beats come in order, each of four to eight seconds: in, the contours, out, a touch, a world", () => {
  const site = rig();
  site.until("go fold", 60);
  expect(site.whats()).toEqual(["show zoom", "show trace", "show back", "tap", "go fold"]);
  const gaps = site.did.slice(1).map((d, i) => seconds(d.at - site.did[i].at));
  for (const gap of gaps) {
    expect(gap).toBeGreaterThanOrEqual(4);
    expect(gap).toBeLessThanOrEqual(8);
  }
});

test("it tries six to ten places on the hung piece, one at a time, and touches the most colourful", () => {
  const places = candidates(0, PIECE);
  const vivid = places[5];
  const near = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-9;
  const site = rig((at) => (near(at, vivid) ? { r: 0.9, g: 0.1, b: 0.2 } : near(at, places[2]) ? { r: 0.6, g: 0.5, b: 0.4 } : GREY));
  site.until("tap", 60);
  expect(site.probed.length).toBeGreaterThanOrEqual(6);
  expect(site.probed.length).toBeLessThanOrEqual(10);
  expect(site.probed).toEqual(places);
  // Each ask has a number of its own, none of them the pointer's 0.
  expect(site.asks).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  expect(site.held.taps).toEqual([{ at: vivid, colour: { r: 0.9, g: 0.1, b: 0.2 } }]);
  // It turns toward what it touched, and stops asking the glass about places.
  expect(site.held.aim).toEqual(vivid);
  expect(site.held.probe).toBeNull();
});

test("the places it tries are on the piece where one hangs, on the window otherwise, and differ from round to round", () => {
  for (const round of [0, 1, 7]) {
    const on = candidates(round, PIECE);
    expect(on).toHaveLength(8);
    for (const at of on) {
      // The piece is given in the window's 0..1, its w and h being half its width and height;
      // places are in the pointer's -1..1. Well inside its edge: no more than 0.85 of the way
      // out from its middle (a rounding's worth is allowed for).
      expect(Math.abs((at.x * 0.5 + 0.5 - PIECE.x) / PIECE.w)).toBeLessThanOrEqual(0.85 + 1e-9);
      expect(Math.abs((at.y * 0.5 + 0.5 - PIECE.y) / PIECE.h)).toBeLessThanOrEqual(0.85 + 1e-9);
    }
    const loose = candidates(round, null);
    expect(loose).toHaveLength(8);
    for (const at of loose) {
      expect(Math.abs(at.x)).toBeLessThan(0.8);
      expect(Math.abs(at.y)).toBeLessThan(0.8);
    }
    // Spread out, not one place eight times.
    expect(Math.max(...loose.map((at) => at.x)) - Math.min(...loose.map((at) => at.x))).toBeGreaterThan(0.6);
    expect(Math.max(...loose.map((at) => at.y)) - Math.min(...loose.map((at) => at.y))).toBeGreaterThan(0.6);
  }
  expect(candidates(1, PIECE)).not.toEqual(candidates(0, PIECE));
});

test("the most colourful is the one with the most chroma (its strongest channel less its weakest), not the lightest or the darkest; a place never read loses", () => {
  expect(mostColourful([GREY, { r: 1, g: 1, b: 1 }, { r: 0.2, g: 0.6, b: 0.3 }, { r: 0, g: 0, b: 0 }])).toBe(2);
  expect(mostColourful([null, { r: 0.5, g: 0.5, b: 0.52 }, null])).toBe(1);
  expect(mostColourful([{ r: 1, g: 0, b: 0 }, { r: 0, g: 0, b: 1 }])).toBe(0);
  // Chroma, not saturation: a dark pure hue (wholly saturated, hardly a colour on a screen) loses to a brighter, less pure one.
  expect(mostColourful([{ r: 0.1, g: 0, b: 0 }, { r: 0.9, g: 0.5, b: 0.4 }])).toBe(1);
  expect(mostColourful([null, null])).toBe(0);
});

test("the world that suits a piece is the one its first colour's element leads to", () => {
  const samples = ["#e8401c", "#2f9e44", "#1c7ed6", "#9c36b5", "#0b0b0b", "#f6f6f6"];
  expect(samples.map((hex) => ELEMENTS[elementOf(new Color(hex))])).toEqual([...ELEMENTS]);
  expect(samples.map(worldFor)).toEqual(ELEMENTS.map((element) => DOORS[element]));
  expect(samples.map(worldFor)).toEqual(["fold", "dip", "pour", "curved", "fourth", "fourth"]);
});

test("it waits while one world melts into the next, and on arriving lets the place settle", () => {
  const site = rig();
  site.until("go fold", 60);
  const done = site.did.length;
  site.now.melting = true;
  site.run(20);
  expect(site.did).toHaveLength(done);
  site.now.melting = false;
  site.now.here = "fold";
  site.now.piece = null;
  site.run(3.9);
  expect(site.did).toHaveLength(done);
  expect(site.probed).toHaveLength(8);
});

test("elsewhere it touches twice and comes home, where another piece hangs, and lets that be seen whole before going into it", () => {
  const site = rig();
  site.until("go fold", 60);
  site.now.here = "fold";
  site.now.piece = null;
  site.until("go look", 60);
  expect(site.whats().slice(5)).toEqual(["tap", "tap", "go look"]);
  // Those touches were tried anywhere on the window, and at other places the second time.
  expect(site.probed.slice(8, 16)).toEqual(candidates(1, null));
  expect(site.probed.slice(16, 24)).toEqual(candidates(2, null));
  site.now.here = "look";
  site.now.piece = PIECE;
  site.until("show zoom", 30);
  // The look hangs another piece each time it is come to (worlds/Look.tsx): nothing is asked of it but to go in.
  expect(site.whats().slice(8)).toEqual(["show zoom"]);
  const [home, zoom] = site.did.slice(-2);
  expect(seconds(zoom.at - home.at)).toBeGreaterThanOrEqual(4);
  expect(seconds(zoom.at - home.at)).toBeLessThanOrEqual(8);
});

test("a visitor who takes over elsewhere, comes to the look and stops is shown the piece they came to, from the start", () => {
  const site = rig();
  site.until("go fold", 60);
  site.now.here = "fold";
  site.now.piece = null;
  site.run(3);
  // The visitor moves, and goes to the look themselves.
  site.now.idle = 0;
  site.frame();
  site.now.here = "look";
  site.now.piece = PIECE;
  const done = site.did.length;
  site.until("go fold", 60);
  expect(site.whats().slice(done)).toEqual(["show zoom", "show trace", "show back", "tap", "go fold"]);
});

test("a world it asked for that does not come is asked for again", () => {
  const site = rig();
  site.until("go fold", 60);
  site.until("go fold", 9);
  expect(site.whats().slice(-2)).toEqual(["go fold", "go fold"]);
});

test("the visitor's first move takes everything back at once, and it starts over when they stop again", () => {
  const site = rig();
  site.until("show back", 60);
  // Into the touch: asking the glass about a place.
  for (let i = 0; i < 100 && !site.held.probe; i++) site.frame();
  expect(site.held.probe).not.toBeNull();
  site.now.idle = 0;
  site.frame();
  expect(site.whats().slice(-1)).toEqual(["show yours"]);
  expect(site.held.probe).toBeNull();
  expect(site.held.aim).toBeNull();
  const done = site.did.length;
  site.run(5.6);
  expect(site.did).toHaveLength(done);
  site.run(1);
  expect(site.whats().slice(done)).toEqual(["show zoom"]);
});

test("an open help sheet holds it: it does not begin behind the sheet, gives way if the sheet opens, and begins once it closes", () => {
  const site = rig();
  // Reading the sheet for a minute without moving: nothing is shown, touched or asked of the glass.
  site.now.reading = true;
  site.run(60);
  expect(site.did).toEqual([]);
  expect(site.probed).toEqual([]);
  // The flag drops with the visitor idle past the threshold: it begins at once. (A press that
  // closes the sheet is activity of its own: touch in src/inputs.ts sets idle back to 0, so on
  // the page it then waits out the six seconds again.)
  site.now.reading = false;
  site.frame();
  expect(site.whats()).toEqual(["show zoom"]);
  // Into the touch, then the sheet opens: everything is given back, as at the visitor's first move.
  site.until("show back", 60);
  for (let i = 0; i < 100 && !site.held.probe; i++) site.frame();
  expect(site.held.probe).not.toBeNull();
  site.now.reading = true;
  site.frame();
  expect(site.whats().slice(-1)).toEqual(["show yours"]);
  expect(site.held.probe).toBeNull();
  expect(site.held.aim).toBeNull();
  const done = site.did.length;
  site.run(30);
  expect(site.did).toHaveLength(done);
});

test("an answer that is for the place asked about before is not taken for this one", () => {
  const places = candidates(0, PIECE);
  const near = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-9;
  // The glass reads one place at a time: the frame after a new place is asked about, the answer
  // still in hand is the last place's. Only the fourth place is colourful.
  const site = rig((at) => (near(at, places[3]) ? { r: 0.1, g: 0.9, b: 0.3 } : GREY));
  const { now, held } = site;
  const pilot = new Autopilot();
  const taps: { at: Spot; colour: Rgb | null }[] = [];
  const hands: Hands = { show: () => {}, go: () => {}, aim: () => {}, probe: (at, ask) => void Object.assign(held, { probe: at, ask }), tap: (at, colour) => void taps.push({ at, colour }) };
  let answering: { at: Spot; ask: number } | null = null;
  for (let i = 0; i < 400 && taps.length === 0; i++) {
    // What the glass has in hand this frame was asked for last frame.
    now.seen = answering ? { ask: answering.ask, colour: near(answering.at, places[3]) ? { r: 0.1, g: 0.9, b: 0.3 } : GREY } : null;
    answering = held.probe ? { at: held.probe, ask: held.ask } : null;
    pilot.tick(FRAME, now, hands);
    now.idle += FRAME;
  }
  expect(taps).toEqual([{ at: places[3], colour: { r: 0.1, g: 0.9, b: 0.3 } }]);
});

test("a glass that never answers does not hold it up: it touches the first place it tried", () => {
  const site = rig(() => null);
  site.until("tap", 60);
  expect(site.held.taps).toEqual([{ at: candidates(0, PIECE)[0], colour: null }]);
  expect(site.whats()).toEqual(["show zoom", "show trace", "show back", "tap"]);
});

/** Runs `body` and then puts back everything of the shared state these tests touch. */
function withState(body: () => void): void {
  const plain = ["idle", "melt", "world", "pulse", "t", "steering", "strafe", "aiming", "probing", "probeAsk", "hoverAsk"] as const;
  const keep = Object.fromEntries(plain.map((name) => [name, S[name]]));
  const vectors = { pointer: S.pointer.clone(), aim: S.aim.clone(), probe: S.probe.clone(), uv: S.touch.uv.clone() };
  const hung = S.piece.clone();
  const colours = { hover: S.hover.clone(), touched: S.touch.color.clone() };
  const touch = { age: S.touch.age, element: S.touch.element };
  try {
    body();
  } finally {
    Object.assign(S, keep);
    S.pointer.copy(vectors.pointer);
    S.aim.copy(vectors.aim);
    S.probe.copy(vectors.probe);
    S.touch.uv.copy(vectors.uv);
    S.piece.copy(hung);
    S.hover.copy(colours.hover);
    S.touch.color.copy(colours.touched);
    Object.assign(S.touch, touch);
  }
}

test("everything of the shared state these tests touch is put back: the pointer, the last touch and the piece's frame too", () => {
  const all = () =>
    JSON.stringify([
      S.pointer.toArray(),
      S.probe.toArray(),
      S.piece.toArray(),
      S.hover.toArray(),
      [S.touch.uv.toArray(), S.touch.age, S.touch.color.toArray(), S.touch.element],
      [S.probing, S.probeAsk, S.hoverAsk, S.idle, S.pulse],
    ]);
  // What this test sets up for itself is put back the same way, by the outer of two.
  withState(() => {
    // Not the values a touch leaves, so that one left standing shows.
    S.touch.uv.set(0.25, 0.75);
    S.touch.age = 3;
    S.pulse = 0;
    const before = all();
    withState(() => {
      S.pointer.set(0.9, 0.9);
      S.probe.set(-0.4, 0.1);
      S.piece.set(0.5, 0.52, 0.2, 0.3);
      S.hover.setRGB(0.2, 0.9, 0.1);
      Object.assign(S, { probing: true, probeAsk: 12, hoverAsk: 12, idle: 77 });
      tap(0.1, 0.1);
      expect(all()).not.toBe(before);
    });
    expect(all()).toBe(before);
  });
});

test("a touch not made by the visitor is a touch like theirs, says whose it is, and leaves their idleness alone", () => {
  withState(() => {
    const heard: [number, number, string][] = [];
    const off = on("tap", (x, y, by) => void heard.push([x, y, by]));
    try {
      Object.assign(S, { idle: 40, pulse: 0 });
      S.touch.age = 9;
      S.touch.color.set("#888888");
      S.touch.element = 5;
      // The colour last read where it lands: a red, which is fire.
      S.hover.set("#e8401c");
      tap(0.5, -0.25, "autopilot");
      expect(heard).toEqual([[0.5, -0.25, "autopilot"]]);
      expect(S.pulse).toBe(1);
      expect([S.touch.uv.x, S.touch.uv.y, S.touch.age]).toEqual([0.75, 0.375, 0]);
      // The touch keeps that colour and what it is, whoever listens and in whatever order.
      expect(S.touch.color.getHexString()).toBe(S.hover.getHexString());
      expect(ELEMENTS[S.touch.element]).toBe("fire");
      expect(S.idle).toBe(40);
      // Unless told otherwise a touch is the visitor's.
      tap(0, 0);
      expect(heard[1]).toEqual([0, 0, "visitor"]);
    } finally {
      off();
    }
  });
});

test("the glass reads the place the autopilot asks about, not the pointer, and drops an answer nobody is waiting for", () => {
  withState(() => {
    S.pointer.set(0.9, 0.9);
    Object.assign(S, { probing: false, probeAsk: 0 });
    expect(whereToRead()).toEqual({ x: 0.9, y: 0.9, ask: 0 });
    // The autopilot asks about a place of its own: that is where the glass reads, for that ask.
    Object.assign(S, { probing: true, probeAsk: 7 });
    S.probe.set(-0.3, 0.2);
    expect(whereToRead()).toEqual({ x: -0.3, y: 0.2, ask: 7 });
    // A read of the pointer's place that was on its way when it asked is not the colour there:
    // the colour held, and the ask it answered, stay as they were.
    S.hover.setRGB(0.5, 0.5, 0.5);
    S.hoverAsk = 0;
    colourRead(0, 0.9, 0.9, 0.1);
    expect([S.hover.toArray(), S.hoverAsk]).toEqual([[0.5, 0.5, 0.5], 0]);
    colourRead(7, 0.1, 0.8, 0.9);
    expect([S.hover.toArray(), S.hoverAsk]).toEqual([[0.1, 0.8, 0.9], 7]);
    // It has gone on to another place by the time an answer for the last one comes.
    S.probeAsk = 8;
    colourRead(7, 1, 0, 0);
    expect([S.hover.toArray(), S.hoverAsk]).toEqual([[0.1, 0.8, 0.9], 7]);
    // It has stopped asking (it touched, or the visitor moved): the answer still on its way is dropped.
    S.probing = false;
    colourRead(8, 1, 0, 0);
    expect([S.hover.toArray(), S.hoverAsk]).toEqual([[0.1, 0.8, 0.9], 7]);
    // Nobody asking, the pointer's own colour is taken.
    expect(whereToRead()).toEqual({ x: 0.9, y: 0.9, ask: 0 });
    colourRead(0, 0.2, 0.3, 0.4);
    expect([S.hover.toArray(), S.hoverAsk]).toEqual([[0.2, 0.3, 0.4], 0]);
  });
});

test("the flight turns toward what the autopilot touched, but only once the visitor has let go of it", () => {
  withState(() => {
    const turned = (idle: number, aiming: number) => {
      Object.assign(S, { idle, aiming, t: 0, steering: false, strafe: 0 });
      S.aim.set(0.8, -0.5);
      const pilot = new Pilot();
      for (let i = 0; i < 240; i++) pilot.update(1 / 60, 0);
      return { yaw: pilot.yaw, pitch: pilot.pitch };
    };
    const [alone, aimed] = [turned(60, 0), turned(60, 1)];
    // The heading settles where a pointer held there would steer it (1.25 of the place across, 0.95 up and down), and four seconds is long enough to arrive.
    expect(aimed.yaw - alone.yaw).toBeCloseTo(0.8 * 1.25, 3);
    expect(aimed.pitch - alone.pitch).toBeCloseTo(-0.5 * 0.95, 3);
    expect(turned(60, 0.5).yaw - alone.yaw).toBeCloseTo(0.4 * 1.25, 3);
    expect(turned(0, 1)).toEqual(turned(0, 0));
  });
});

test("the page's autopilot asks the glass about its own places, touches as itself with the colour of the place it touches, and gives all of it back", () => {
  withState(() => {
    const heard: string[] = [];
    const taps: { at: [number, number]; by: string; colour: number[]; touched: number[] }[] = [];
    const offs = [
      on("show", (what) => void heard.push(what)),
      on("tap", (x, y, by) => void taps.push({ at: [x, y], by, colour: S.hover.toArray(), touched: S.touch.color.toArray() })),
    ];
    try {
      // A site left alone in a world with no piece hung (this build's first: it is a wild one).
      Object.assign(S, { idle: 60, melt: 0, world: 0 });
      S.pointer.set(0.9, 0.9);
      const asked: [number, number][] = [];
      const colourAt = (i: number) => (i === 3 ? [0.1, 0.8, 0.9] : [0.4, 0.4, 0.45]);
      for (let i = 0; i < 600 && taps.length === 0; i++) {
        // The glass reads where it is told to, and says which ask the colour answers.
        const { x, y, ask } = whereToRead();
        if (S.probing) {
          if (!asked.some(([ax, ay]) => ax === x && ay === y)) asked.push([x, y]);
          const [r, g, b] = colourAt(asked.length - 1);
          colourRead(ask, r, g, b);
        }
        drive(0.05);
      }
      expect(asked.length).toBe(8);
      expect(asked.every(([x, y]) => x !== 0.9 || y !== 0.9)).toBe(true);
      expect(taps).toEqual([{ at: asked[3], by: "autopilot", colour: [0.1, 0.8, 0.9], touched: [0.1, 0.8, 0.9] }]);
      expect(S.probing).toBe(false);
      expect(S.aiming).toBe(1);
      expect([S.aim.x, S.aim.y]).toEqual(asked[3]);
      // The turn toward it fades as the frames go by.
      drive(1.5);
      expect(S.aiming).toBeCloseTo(0.5, 6);
      // The visitor moves.
      S.idle = 0;
      drive(0.05);
      expect(S.aiming).toBe(0);
      expect(S.probing).toBe(false);
      expect(heard).toEqual(["yours"]);
    } finally {
      for (const off of offs) off();
    }
  });
});

test("an answer that comes too late is dropped, and a touch on a place never answered takes the colour last read", () => {
  withState(() => {
    const taps: { at: [number, number]; colour: number[] }[] = [];
    const off = on("tap", (x, y) => void taps.push({ at: [x, y], colour: S.hover.toArray() }));
    try {
      Object.assign(S, { idle: 60, melt: 0, world: 0, hoverAsk: 0 });
      // What the glass last read, under the pointer, before any of this: a vivid colour.
      S.hover.setRGB(1, 0, 0.2);
      const first: [number, number][] = [];
      // Each read takes so long that the autopilot has gone on to the next place when it comes.
      const late: { ask: number; due: number }[] = [];
      for (let i = 0; i < 2000 && taps.length === 0; i++) {
        const { x, y, ask } = whereToRead();
        if (S.probing && first.length === 0) first.push([x, y]);
        if (S.probing && !late.some((read) => read.ask === ask)) late.push({ ask, due: i + 12 });
        for (const read of late.filter((read) => read.due === i)) colourRead(read.ask, 0.1, 0.9, 0.1);
        drive(0.05);
      }
      // No place was ever answered, and no late colour was kept: it touches the first place it
      // tried (a touch whose colour was never read, as the made-up hands above are told), and the
      // page gives that touch the colour last read, which is still the pointer's.
      expect(late.length).toBe(8);
      expect(taps).toEqual([{ at: first[0], colour: [1, 0, 0.2] }]);
    } finally {
      off();
    }
  });
});

test("a piece hangs for the autopilot only at the look, and only while its frame has a width", () => {
  const frame = { x: 0.5, y: 0.52, w: 0.2, h: 0.3 };
  expect(hungAt("look", frame)).toEqual(frame);
  expect(hungAt("look", { ...frame, w: 0 })).toBeNull();
  // A frame the look left behind is no piece anywhere else.
  for (const here of ["gallery", "curved", "fold", "fourth", "dip", "pour"] as const) expect(hungAt(here, frame)).toBeNull();
});

test("the page's autopilot reads the sheet as the page opens and closes it: nothing behind it, its beats again once it is closed", () => {
  withState(() => {
    // The gallery, which every build has: there its first beat is a touch, begun by asking the glass about a place.
    Object.assign(S, { idle: 0, melt: 0, world: WORLD_NAMES.indexOf("gallery") });
    // The page's autopilot is one for every test: a frame of the visitor's brings it to rest.
    drive(0.05);
    const shown: string[] = [];
    let taps = 0;
    const offShow = on("show", (what) => void shown.push(what));
    const offTap = on("tap", () => void taps++);
    // The Hud hears the word and the key this way, and its buttons call the other two. Idle is
    // held past the threshold here, so a closed sheet lets the next beat begin at once; on the
    // page the press that closes it is the visitor doing something (touch in src/inputs.ts sets
    // idle back to 0), so there the six seconds start over first.
    const offSheet = hearSheet();
    try {
      // Typed help opens the sheet: the visitor reads, and the autopilot shows nothing however long.
      emit("word", "help");
      S.idle = 60;
      for (let i = 0; i < 400; i++) drive(0.05);
      expect(shown).toEqual([]);
      expect(taps).toBe(0);
      expect(S.probing).toBe(false);
      // The ? key closes it, and with idle still past the threshold the first beat begins.
      emit("key", "?");
      drive(0.05);
      expect(S.probing).toBe(true);
      // The ? button opens it again in the middle of that beat, which gives the place back...
      toggleSheet();
      drive(0.05);
      expect(S.probing).toBe(false);
      // ...and its close button lets it begin again, idle still past the threshold.
      closeSheet();
      drive(0.05);
      expect(S.probing).toBe(true);
    } finally {
      offSheet();
      offShow();
      offTap();
      // Leave the page's autopilot at rest for the tests after this one.
      S.idle = 0;
      useUi.setState({ sheet: false });
      drive(0.05);
    }
  });
});

test("away from the look the page's autopilot tries places on the window, whatever frame is left in the shared state", () => {
  withState(() => {
    // The gallery, whichever number it has in this build: no piece hangs there to be seen whole.
    const gallery = WORLD_NAMES.indexOf("gallery");
    expect(gallery).toBeGreaterThanOrEqual(0);
    Object.assign(S, { idle: 60, melt: 0, world: gallery });
    // The frame a look left behind: 0.3 to 0.7 of the window across, 0.22 to 0.82 up it.
    const left = { x: 0.5, y: 0.52, w: 0.2, h: 0.3 };
    S.piece.set(left.x, left.y, left.w, left.h);
    const asked: Spot[] = [];
    let taps = 0;
    const off = on("tap", () => void taps++);
    try {
      for (let i = 0; i < 600 && taps === 0; i++) {
        const { x, y, ask } = whereToRead();
        if (S.probing) {
          if (!asked.some((at) => at.x === x && at.y === y)) asked.push({ x, y });
          colourRead(ask, 0.4, 0.4, 0.45);
        }
        drive(0.05);
      }
    } finally {
      off();
    }
    expect(asked).toHaveLength(8);
    // Whichever round of touches this is for the page's autopilot, the places are the window's:
    // within the middle of it, and not all on that frame (of eight spread across the window, at
    // least one lies outside that frame, on any side of it).
    for (const at of asked) {
      expect(Math.abs(at.x)).toBeLessThanOrEqual(0.75);
      expect(Math.abs(at.y)).toBeLessThanOrEqual(0.7);
    }
    const beside = (at: Spot) => Math.abs(at.x * 0.5 + 0.5 - left.x) > left.w || Math.abs(at.y * 0.5 + 0.5 - left.y) > left.h;
    expect(asked.some(beside)).toBe(true);
  });
});
