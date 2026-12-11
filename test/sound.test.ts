// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The drone against a stand-in for the browser's sound: nothing is heard here. What is counted
// is which oscillators were started, and the level the drone was last told to go to.
import { afterAll, expect, test } from "bun:test";

type Param = { value: number; target?: number };
const param = (): Param & Record<string, unknown> => {
  const p: Param & Record<string, unknown> = {
    value: 0,
    setValueAtTime: () => undefined,
    linearRampToValueAtTime: () => undefined,
    exponentialRampToValueAtTime: () => undefined,
    setTargetAtTime: (to: number) => void (p.target = to),
  };
  return p;
};
const node = (extra: Record<string, unknown> = {}) => ({ connect: () => undefined, disconnect: () => undefined, ...extra });

/** The oscillators started, by kind, and every gain made (the drone's own level is the last). */
let started: string[] = [];
let gains: { gain: Param }[] = [];
/** The page's ten-a-second tick, run by the test. */
let tick: () => void = () => undefined;

/** How the next sound context made starts out. */
let state = "running";
/** The last one made. */
let made: { state: string; onstatechange: (() => void) | null } | null = null;

const g = globalThis as Record<string, unknown>;
const before = { window: g.window, AudioContext: g.AudioContext };
g.window = {
  setInterval: (run: () => void) => ((tick = run), 1),
  clearInterval: () => undefined,
  setTimeout: () => 0,
  clearTimeout: () => undefined,
};
g.AudioContext = class {
  state = state;
  constructor() {
    made = this;
  }
  currentTime = 0;
  destination = {};
  onstatechange: (() => void) | null = null;
  resume = () => Promise.resolve();
  close = () => Promise.resolve();
  createGain = () => {
    const made = node({ gain: param() }) as unknown as { gain: Param };
    gains.push(made);
    return made;
  };
  createDelay = () => node({ delayTime: param() });
  createBiquadFilter = () => node({ type: "", frequency: param(), Q: param() });
  createOscillator = () => {
    const osc = node({ type: "", frequency: param(), detune: param(), stop: () => undefined, start: () => void started.push(osc.type as string) });
    return osc;
  };
};

const { toggleSound } = await import("../src/sound");
const { S, WORLD_NAMES } = await import("../src/state");
const { useUi } = await import("../src/store");
const world = S.world;

afterAll(() => {
  Object.assign(g, before);
  S.world = world;
});

test("the sound shows on only while it runs: one the browser holds back shows off until it starts", () => {
  state = "suspended";
  toggleSound();
  expect(useUi.getState().sound).toBe(false);
  if (!made) throw new Error("no sound was made");
  made.state = "running";
  made.onstatechange?.();
  expect(useUi.getState().sound).toBe(true);
  toggleSound();
  expect(useUi.getState().sound).toBe(false);
  state = "running";
});

test("in every world the drone's two saws start, once, at one level; where there is no root note none starts, and one sounding fades", () => {
  started = [];
  gains = [];
  // A world past the last has no note: the sound is on, and the two saws are not made.
  S.world = WORLD_NAMES.length;
  toggleSound();
  expect(useUi.getState().sound).toBe(true);
  tick();
  expect(started).toEqual([]);
  // Each world there is starts them, once.
  for (let world = 0; world < WORLD_NAMES.length; world++) {
    S.world = world;
    tick();
    expect([world, started]).toEqual([world, ["sawtooth", "sawtooth"]]);
    expect([world, gains.at(-1)?.gain.target]).toEqual([world, 0.11]);
  }
  // Back where there is no note, the drone already sounding is taken down to nothing.
  S.world = WORLD_NAMES.length;
  tick();
  expect(gains.at(-1)?.gain.target).toBe(0);
  expect(started).toHaveLength(2);
  toggleSound();
  expect(useUi.getState().sound).toBe(false);
});
