// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// Asking for the phone's motion sensors: each is asked on its own, and a browser that has only
// one of them, or refuses one, still listens to the other.
import { afterAll, expect, spyOn, test } from "bun:test";
import { startTilt } from "../src/inputs";
import { useUi } from "../src/store";

/** What the page says in the console of a sensor it could not ask for. */
const warn = spyOn(console, "warn").mockImplementation(() => undefined);

const g = globalThis as Record<string, unknown>;
const before = { window: g.window, DeviceOrientationEvent: g.DeviceOrientationEvent, DeviceMotionEvent: g.DeviceMotionEvent };
afterAll(() => {
  warn.mockRestore();
  for (const [name, value] of Object.entries(before)) {
    if (value === undefined) delete g[name];
    else g[name] = value;
  }
});

/** What the page listens to, by event. */
let heard: string[] = [];
g.window = { addEventListener: (type: string) => void heard.push(type) };

/** Ask with these sensors in the browser (undefined: it has none of that kind); what was granted and listened to. */
async function tilt(orientation: unknown, motion: unknown) {
  heard = [];
  for (const [name, sensor] of [["DeviceOrientationEvent", orientation], ["DeviceMotionEvent", motion]] as const) {
    if (sensor === undefined) delete g[name];
    else g[name] = sensor;
  }
  return { any: await startTilt(), heard, button: useUi.getState().tilt };
}

const asks = (answer: () => Promise<string>) => ({ requestPermission: answer });

test("each motion sensor is asked on its own: one missing, refused or failing does not stop the other", async () => {
  // iOS: both ask, and say yes.
  expect(await tilt(asks(async () => "granted"), asks(async () => "granted"))).toEqual({ any: true, heard: ["deviceorientation", "devicemotion"], button: true });
  // A browser with no motion sensor at all still tilts.
  expect(await tilt(asks(async () => "granted"), undefined)).toEqual({ any: true, heard: ["deviceorientation"], button: true });
  // Android: nothing to ask.
  expect(await tilt({}, {})).toEqual({ any: true, heard: ["deviceorientation", "devicemotion"], button: true });
  // One allowed and the other refused, then the other way round with a request that fails (asked
  // outside a tap): the one allowed is listened to, and the page tilts.
  const fails = () => Promise.reject(new Error("not in a tap"));
  expect(await tilt(asks(async () => "granted"), asks(async () => "denied"))).toEqual({ any: true, heard: ["deviceorientation"], button: true });
  expect(await tilt(asks(fails), asks(async () => "granted"))).toEqual({ any: true, heard: ["devicemotion"], button: true });
  // Refused, and a request that fails: neither is listened to.
  expect(await tilt(asks(async () => "denied"), asks(fails))).toEqual({ any: false, heard: [], button: false });
  // Neither sensor there: no tilt, and no failure.
  expect(await tilt(undefined, undefined)).toEqual({ any: false, heard: [], button: false });
});

test("a request that fails is said in the console, once for each sensor; a refusal is the visitor's answer, and is not", async () => {
  warn.mockClear();
  await tilt(asks(async () => "denied"), asks(async () => "denied"));
  expect(warn).not.toHaveBeenCalled();
  // One request rejects, and the other throws where it is called.
  const throws = () => {
    throw new Error("not in a tap");
  };
  expect(await tilt(asks(() => Promise.reject(new Error("not in a tap"))), asks(throws))).toEqual({ any: false, heard: [], button: false });
  expect(warn).toHaveBeenCalledTimes(2);
});
