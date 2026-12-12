// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The microphone's start and stop against stand-ins: there is no microphone, sound or window
// here. The permission prompt, the sound's start and the two-second wait for it are each held
// until the test lets them go.
import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";

type Track = { stopped: boolean; stop: () => void };
const track = (): Track => {
  const t = { stopped: false, stop: () => void (t.stopped = true) };
  return t;
};
const streamOf = (t: Track) => ({ getTracks: () => [t] });

/** The permission prompt: answered by the test, with a stream or a refusal. */
let prompt: { grant: (stream: object) => void; refuse: (error: Error) => void };
/** The waits the page has started and not given up (its two seconds for the sound to run); `ring` ends them. */
const waits = new Map<number, () => void>();
let waited = 0;
/** How long each of those waits was asked to be, in milliseconds. */
let delays: number[] = [];
const ring = () => {
  const due = [...waits.values()];
  waits.clear();
  due.forEach((done) => done());
};
/** How many times the page has asked for the microphone. */
let asked = 0;
/** Every sound context the page has made: `run` lets its sound start, `fail` fails that start. */
let contexts: { closed: boolean; state: string; run: () => void; fail: (error: Error) => void }[] = [];
/** What the page says in the console of a start that failed. */
const warn = spyOn(console, "warn").mockImplementation(() => undefined);

const g = globalThis as Record<string, unknown>;
const before = { window: g.window, document: g.document, AudioContext: g.AudioContext, navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator") };
afterAll(() => {
  warn.mockRestore();
  Object.assign(g, { window: before.window, document: before.document, AudioContext: before.AudioContext });
  if (before.navigator) Object.defineProperty(globalThis, "navigator", before.navigator);
  else delete g.navigator;
});
g.window = {
  innerWidth: 800,
  innerHeight: 600,
  setTimeout: (done: () => void, delay: number) => (waits.set(++waited, done), delays.push(delay), waited),
  clearTimeout: (wait: number) => void waits.delete(wait),
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
};
g.document = { documentElement: { addEventListener: () => undefined, removeEventListener: () => undefined } };
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: { mediaDevices: { getUserMedia: () => (asked++, new Promise((grant, refuse) => (prompt = { grant, refuse }))) } },
});
g.AudioContext = class {
  closed = false;
  // Held suspended, as a context made after the prompt can be, until the test lets it run.
  state = "suspended";
  run = () => undefined;
  fail: (error: Error) => void = () => undefined;
  constructor() {
    contexts.push(this);
  }
  resume = () =>
    new Promise<void>((done, fail) => {
      this.run = () => {
        this.state = "running";
        done();
      };
      this.fail = fail;
    });
  createAnalyser = () => ({ fftSize: 0, smoothingTimeConstant: 0, frequencyBinCount: 512 });
  createMediaStreamSource = () => ({ connect: () => undefined });
  close = () => {
    this.closed = true;
    return Promise.resolve();
  };
};

const { attachInputs, toggleMic } = await import("../src/inputs");
const { useUi } = await import("../src/store");
/** Long enough for whatever was just let go to have run on. */
const turn = () => new Promise((done) => setTimeout(done, 0));

beforeEach(() => {
  waits.clear();
  contexts = [];
  warn.mockClear();
});

test("the microphone turns on once its sound runs, and off again, letting go of all it held", async () => {
  const detach = attachInputs();
  const mic = track();
  const on = toggleMic();
  prompt.grant(streamOf(mic));
  await turn();
  // Allowed, and its sound not yet running: not on, and the two-second wait is under way.
  expect([useUi.getState().mic, waits.size]).toEqual([false, 1]);
  contexts[0].run();
  expect(await on).toBe(true);
  // On, and the wait given up, not left to ring.
  expect([useUi.getState().mic, mic.stopped, contexts.map((c) => c.closed), waits.size]).toEqual([true, false, [false], 0]);
  expect(await toggleMic()).toBe(false);
  expect([useUi.getState().mic, mic.stopped, contexts.map((c) => c.closed)]).toEqual([false, true, [true]]);
  expect(warn).not.toHaveBeenCalled();
  detach();
});

test("a microphone whose sound is still not running after two seconds, or fails to start, is let go, and the page says so", async () => {
  const detach = attachInputs();
  for (const end of [() => ring(), () => contexts[0].fail(new Error("the sound could not start"))]) {
    contexts = [];
    delays = [];
    warn.mockClear();
    const mic = track();
    const on = toggleMic();
    prompt.grant(streamOf(mic));
    await turn();
    expect(delays).toEqual([2000]);
    end();
    expect(await on).toBe(false);
    expect([useUi.getState().mic, mic.stopped, contexts.map((c) => c.closed), waits.size]).toEqual([false, true, [true], 0]);
    expect(warn).toHaveBeenCalledTimes(1);
    // Nothing of it is kept: the next press asks again rather than turning a dead microphone off.
    const earlier = asked;
    const again = toggleMic();
    await turn();
    expect(asked).toBe(earlier + 1);
    prompt.refuse(new DOMException("no", "NotAllowedError")); // that second prompt
    expect(await again).toBe(false);
  }
  detach();
});

test("a microphone allowed after the page let go is stopped as it arrives, and no sound is made for it", async () => {
  const detach = attachInputs();
  const mic = track();
  const on = toggleMic();
  detach(); // the prompt is still open
  prompt.grant(streamOf(mic));
  await turn();
  expect([mic.stopped, contexts.length]).toEqual([true, 0]);
  expect(await on).toBe(false);
  expect(useUi.getState().mic).toBe(false);
});

test("a microphone let go while its sound is still starting is stopped at once and its press answered, not when the wait ends", async () => {
  const detach = attachInputs();
  const mic = track();
  const on = toggleMic();
  prompt.grant(streamOf(mic));
  await turn(); // allowed; the sound is made and has up to two seconds to run
  expect(contexts).toHaveLength(1);
  detach();
  expect(mic.stopped).toBe(true);
  // The wait is not rung: letting go ends it.
  expect(await on).toBe(false);
  expect([useUi.getState().mic, contexts[0].closed, waits.size]).toEqual([false, true, 0]);
  expect(warn).not.toHaveBeenCalled(); // letting go is not a failure
  // Nothing of it is kept: the next press asks again rather than turning a dead microphone off.
  const earlier = asked;
  const again = toggleMic();
  await turn();
  expect(asked).toBe(earlier + 1);
  prompt.refuse(new DOMException("no", "NotAllowedError")); // that second prompt
  expect(await again).toBe(false);
});
