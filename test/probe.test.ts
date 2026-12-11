// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The probe against a stand-in renderer: the real one needs a graphics card. Each read of the
// four pixels is held until the test answers it or fails it.
import { afterAll, afterEach, expect, spyOn, test } from "bun:test";
import type { ShaderMaterial, WebGLRenderer } from "three";
import { PROBE_FAR, RayProbe } from "../src/probe";

type Read = { bytes: Uint8Array; done: () => void; fail: (error: Error) => void };

function renderer() {
  const reads: Read[] = [];
  const gl = {
    getRenderTarget: () => null,
    setRenderTarget: () => undefined,
    render: () => undefined,
    readRenderTargetPixelsAsync: (_target: unknown, _x: number, _y: number, _w: number, _h: number, bytes: Uint8Array) =>
      new Promise<void>((done, fail) => reads.push({ bytes, done, fail })),
  } as unknown as WebGLRenderer;
  return { gl, reads };
}

const material = { uniforms: { uProbe: { value: 0 } } } as unknown as ShaderMaterial;
/** Long enough for a settled read's handlers to have run. */
const turn = () => new Promise((done) => setTimeout(done, 0));
const warn = spyOn(console, "warn").mockImplementation(() => undefined);
let clock = 0;
const now = spyOn(performance, "now").mockImplementation(() => clock);

afterAll(() => {
  warn.mockRestore();
  now.mockRestore();
});

afterEach(() => {
  warn.mockClear();
  clock = 0;
});

test("a read that fails is said once, and the next question is still asked", async () => {
  const { gl, reads } = renderer();
  const probe = new RayProbe();
  probe.ask(gl, material);
  reads[0].fail(new Error("the context was lost"));
  await turn();
  expect(warn).toHaveBeenCalledTimes(1);
  expect(probe.ready).toBe(false);
  probe.ask(gl, material);
  expect(reads).toHaveLength(2);
  reads[1].fail(new Error("the context was lost"));
  await turn();
  expect(warn).toHaveBeenCalledTimes(1);
});

test("a read that fails after the probe was let go is not reported", async () => {
  const { gl, reads } = renderer();
  const probe = new RayProbe();
  probe.ask(gl, material);
  probe.dispose();
  reads[0].fail(new Error("its target was deleted"));
  await turn();
  expect(warn).not.toHaveBeenCalled();
});

test("a read given up on after a second may fail unreported, and the question after it is the one answered", async () => {
  const { gl, reads } = renderer();
  const probe = new RayProbe();
  probe.ask(gl, material);
  clock = 500;
  probe.ask(gl, material); // still waiting on the first
  expect(reads).toHaveLength(1);
  clock = 1500;
  probe.ask(gl, material); // the first is given up on, and its target let go
  expect(reads).toHaveLength(2);
  reads[0].fail(new Error("its target was deleted"));
  await turn();
  expect(warn).not.toHaveBeenCalled();
  // The second is still on its way: no third question meanwhile.
  clock = 1600;
  probe.ask(gl, material);
  expect(reads).toHaveLength(2);
  // Its answer: half of the far distance for the pointer, the far distance's start for the rest.
  reads[1].bytes.set([128, 0, 0, 0]);
  reads[1].done();
  await turn();
  expect(probe.ready).toBe(true);
  expect(probe.pointer).toBeCloseTo((128 / 255) * PROBE_FAR, 5);
  expect([probe.ahead, probe.here]).toEqual([0, 0]);
  expect(probe.touched).toBe(true);
});

test("an answer that comes to a read given up on changes nothing", async () => {
  const { gl, reads } = renderer();
  const probe = new RayProbe();
  probe.ask(gl, material);
  clock = 1500;
  probe.ask(gl, material); // the first is given up on, and stays unanswered
  reads[1].bytes.set([128, 0, 0, 0]);
  reads[1].done();
  await turn();
  expect(probe.pointer).toBeCloseTo((128 / 255) * PROBE_FAR, 5);
  // The first answers after all, with another distance: it is not the question in flight.
  reads[0].bytes.set([255, 0, 0, 0]);
  reads[0].done();
  await turn();
  expect(probe.pointer).toBeCloseTo((128 / 255) * PROBE_FAR, 5);
  expect(warn).not.toHaveBeenCalled();
});

test("the pointer has touched nothing before the first answer, nor when its ray meets nothing", async () => {
  const { gl, reads } = renderer();
  const probe = new RayProbe();
  expect(probe.touched).toBe(false);
  probe.ask(gl, material);
  // A ray that meets nothing: bytes that unpack to just under the far distance, the most the
  // shader packs (it clamps to 0.999999 of it).
  reads[0].bytes.set([254, 254, 254, 3]);
  reads[0].done();
  await turn();
  expect(probe.pointer).toBeCloseTo(0.999999 * PROBE_FAR, 3);
  expect(probe.touched).toBe(false);
  // Something a long way off, short of that, is still something.
  clock = 2000;
  probe.ask(gl, material);
  reads[1].bytes.set([250, 0, 0, 0]);
  reads[1].done();
  await turn();
  expect(probe.touched).toBe(true);
});
