// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The site's own sound, off until asked for: a low drone whose note belongs to the world on
// show, the note of whatever colour is touched, a plucked note for every key, and a fifth
// when the place shifts. Made in the browser from oscillators; nothing is downloaded.
import { clamp, on, S, WORLD_NAMES, type WorldName } from "./state";
import { useUi } from "./store";

const SCALE = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22]; // minor pentatonic over two octaves
/** One drone note per world. */
const ROOTS: Record<WorldName, number> = { look: 123.47, gallery: 110, curved: 98, fold: 130.81, fourth: 87.31, dip: 146.83, pour: 116.54 };
/** The drone note of the world on show. Every world has one: undefined (and so silence) only for a world number that names none. */
const rootNow = (): number | undefined => ROOTS[WORLD_NAMES[S.world]];

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let echo: DelayNode | null = null;
let drone: { a: OscillatorNode; b: OscillatorNode; filter: BiquadFilterNode; level: GainNode } | null = null;
let timer = 0;
let tapTimer = 0;
let offs: (() => void)[] = [];

/** A note's nodes are let go once it has played. */
function release(osc: OscillatorNode, gain: GainNode): void {
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };
}

function pluck(step: number, loud: number): void {
  if (!ctx || !master || !echo) return;
  const base = rootNow();
  if (base === undefined) return;
  const now = ctx.currentTime;
  const root = base * 2;
  const note = SCALE[((step % SCALE.length) + SCALE.length) % SCALE.length];
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "triangle";
  osc.frequency.value = root * Math.pow(2, note / 12);
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(0.22 * loud, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.4);
  osc.connect(gain);
  gain.connect(master);
  gain.connect(echo);
  osc.start(now);
  osc.stop(now + 1.5);
  release(osc, gain);
}

const hsl = { h: 0, s: 0, l: 0 };

/** One of the twelve notes above the world's own, whether or not it is in the scale. */
function chromatic(semitone: number, loud: number): void {
  const base = rootNow();
  if (!ctx || !master || !echo || base === undefined) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = base * 2 * Math.pow(2, semitone / 12);
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(0.26 * loud, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + 2.2);
  osc.connect(gain);
  gain.connect(master);
  gain.connect(echo);
  osc.start(now);
  osc.stop(now + 2.3);
  release(osc, gain);
}

/** The drone: two saws a little apart through one low filter, silent until given a note. */
function hum(ctx: AudioContext, master: GainNode): NonNullable<typeof drone> {
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 300;
  filter.Q.value = 6;
  const level = ctx.createGain();
  level.gain.value = 0;
  const a = ctx.createOscillator();
  const b = ctx.createOscillator();
  a.type = "sawtooth";
  b.type = "sawtooth";
  b.detune.value = 9;
  a.connect(filter);
  b.connect(filter);
  filter.connect(level);
  level.connect(master);
  a.start();
  b.start();
  return { a, b, filter, level };
}

function start(): void {
  ctx = new AudioContext();
  master = ctx.createGain();
  master.gain.value = 0;
  master.gain.linearRampToValueAtTime(0.5, ctx.currentTime + 1.5);
  master.connect(ctx.destination);

  // One echo that feeds itself: cheap space.
  echo = ctx.createDelay(1);
  echo.delayTime.value = 0.37;
  const back = ctx.createGain();
  back.gain.value = 0.42;
  echo.connect(back);
  back.connect(echo);
  echo.connect(master);

  offs = [
    // A touch sounds the note of the colour it landed on (read back a moment after the tap):
    // twelve hues round the wheel, twelve notes in the octave.
    on("tap", () => {
      window.clearTimeout(tapTimer);
      tapTimer = window.setTimeout(() => chromatic(Math.floor(S.touch.color.getHSL(hsl).h * 12) % 12, 1), 70);
    }),
    on("key", (key) => pluck(key.toLowerCase().charCodeAt(0), 0.8)),
    on("shift", () => {
      chromatic(0, 0.7);
      chromatic(7, 0.6);
    }),
  ];
  // Ten times a second is enough for a drone to follow the picture.
  timer = window.setInterval(() => {
    const base = rootNow();
    if (!ctx || !master) return;
    // A world with no root note has no drone: none is made for it, and one already sounding
    // fades out, and back in once there is a note again.
    if (base !== undefined) drone ??= hum(ctx, master);
    if (!drone) return;
    const now = ctx.currentTime;
    drone.level.gain.setTargetAtTime(base === undefined ? 0 : 0.11, now, 0.3);
    if (base === undefined) return;
    const root = base / 2;
    drone.a.frequency.setTargetAtTime(root, now, 0.8);
    drone.b.frequency.setTargetAtTime(root * 1.5, now, 0.8);
    drone.filter.frequency.setTargetAtTime(220 + 1800 * clamp(S.energy + S.melt * 0.7) + 500 * S.bored, now, 0.15);
  }, 100);
}

/**
 * Turn the sound on or off. Must be called from a click: browsers let a page's sound start only
 * from one. The button says on only while the sound is really running; a press while it is made
 * but held suspended asks it to run again rather than turning it off.
 */
export function toggleSound(): void {
  if (ctx?.state === "running") {
    window.clearInterval(timer);
    window.clearTimeout(tapTimer);
    for (const off of offs) off();
    offs = [];
    void ctx.close();
    ctx = master = echo = drone = null;
    useUi.getState().set({ sound: false });
    return;
  }
  if (!ctx) start();
  const made = ctx as AudioContext;
  const show = () => {
    if (ctx === made) useUi.getState().set({ sound: made.state === "running" });
  };
  made.onstatechange = show;
  show();
  void made.resume().then(show, show);
}
