// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// Turns what the visitor does into the numbers in state.ts. Each sense is kept apart so that
// each can do something of its own:
//   moved   pointer position and speed, circling (swirl), shaking, resting on a spot (dwell)
//   touched taps (their colour is read back from the picture in Post.tsx)
//   keyed   every letter turns one of eight dials; arrows fly; some typed words are known
//   scrolled wheel and pinch
//   heard   microphone level, three bands, pitch and sudden sounds
//   tilted  the phone's lean and shakes
import { godel } from "./godel";
import { boredom } from "./manner";
import { SITE, WORDS_TAKEN } from "./site";
import { askShift, clamp, damp, emit, S, tap } from "./state";
import { useUi } from "./store";

let lastX = 0;
let lastY = 0;
let lastMoveAt = 0;
let downAt = 0;
let downX = 0;
let downY = 0;
const rawVel = { x: 0, y: 0 };
const prevDir = { x: 0, y: 0 };
const touches = new Map<number, { x: number; y: number }>();
let pinch = 0;
let wheelSymbolAt = 0;
let pointerHere = false;
const held = new Set<string>();
let typed = "";

/** How far the eye opens for a pointer that is only resting (1 is all the way). */
const HOVER_EYE = 0.45;

/** Words the site knows when typed. */
const WORDS = [...WORDS_TAKEN, SITE.word];

function touch(): void {
  S.idle = 0;
}

/** Record a symbol in the visitor's number; a full sequence turns the epoch and the world. */
function symbol(code: number): void {
  if (godel.push(code)) emit("next");
}

function toNdc(e: { clientX: number; clientY: number }): [number, number] {
  return [(e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2];
}

/** True when the event began on one of the page's own buttons: those are not for the picture. */
const onButton = (e: Event) => e.target instanceof Element && e.target.closest("nav, .sheet") !== null;
let ignoreUp = false;
/** The pointer whose release may be a tap: one that went down alone; -1 once a second joins or it is cancelled. */
let tapId = -1;

function onMove(e: PointerEvent): void {
  const [x, y] = toNdc(e);
  const now = performance.now();
  const dt = Math.max(1, now - lastMoveAt) / 1000;
  if (lastMoveAt && dt < 0.25) {
    rawVel.x = (x - lastX) / dt;
    rawVel.y = (y - lastY) / dt;
    // Circling and shaking are read from how the direction of travel changes.
    const len = Math.hypot(x - lastX, y - lastY);
    if (len > 0.004) {
      const dx = (x - lastX) / len;
      const dy = (y - lastY) / len;
      const cross = prevDir.x * dy - prevDir.y * dx;
      const dot = prevDir.x * dx + prevDir.y * dy;
      if (prevDir.x !== 0 || prevDir.y !== 0) {
        if (dot > 0.2) S.swirl = clamp(S.swirl + Math.asin(clamp(cross, -1, 1)) * 0.22, -1, 1);
        if (dot < -0.5 && len > 0.01) S.shake = clamp(S.shake + 0.2);
      }
      prevDir.x = dx;
      prevDir.y = dy;
    }
  }
  if (Math.hypot(x - lastX, y - lastY) > 0.006) S.dwell = 0;
  S.moved = 0;
  lastX = x;
  lastY = y;
  lastMoveAt = now;
  S.pointer.set(x, y);
  pointerHere = true;
  if (e.pointerType === "mouse") S.steering = true;
  touch();
  if (touches.has(e.pointerId)) {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) {
      const [a, b] = [...touches.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) S.depthVel += (d - pinch) * 0.02;
      pinch = d;
    }
  }
}

function onDown(e: PointerEvent): void {
  // A press is the visitor doing something, on one of the page's own buttons too.
  touch();
  ignoreUp = onButton(e);
  if (ignoreUp) return;
  const [x, y] = toNdc(e);
  S.down = true;
  S.steering = true;
  S.pointer.set(x, y);
  pointerHere = true;
  lastX = x;
  lastY = y;
  downAt = performance.now();
  downX = e.clientX;
  downY = e.clientY;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touches.size < 2) pinch = 0;
  tapId = touches.size === 1 ? e.pointerId : -1;
}

function onUp(e: PointerEvent): void {
  const tapping = e.type === "pointerup" && e.pointerId === tapId;
  if (e.pointerId === tapId) tapId = -1;
  touches.delete(e.pointerId);
  pinch = 0;
  if (touches.size === 0) {
    S.down = false;
    S.eyeSpent = false;
    if (e.pointerType !== "mouse") {
      S.steering = false;
      pointerHere = false;
    }
  }
  if (ignoreUp) return;
  const quick = performance.now() - downAt < 450;
  const still = Math.hypot(e.clientX - downX, e.clientY - downY) < 14;
  // A tap is one pointer, down alone and let go: not a cancelled one, nor one of a pinch.
  if (tapping && quick && still) {
    const [x, y] = toNdc(e);
    symbol(1 + (x > 0 ? 1 : 0) + (y > 0 ? 2 : 0));
    tap(x, y);
  }
  touch();
}

function onLeave(): void {
  pointerHere = false;
}

function onWheel(e: WheelEvent): void {
  // Whatever the wheel is for, the visitor turned it.
  touch();
  // Ctrl or Cmd with the wheel (a trackpad pinch among them) zooms the page, and the wheel over
  // the buttons or the sheet scrolls it: both are the browser's.
  if (e.ctrlKey || e.metaKey || onButton(e)) return;
  e.preventDefault();
  const lines = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
  S.depthVel -= clamp(lines, -240, 240) * 0.004; // wheel forward is "go forward"
  const now = performance.now();
  if (now - wheelSymbolAt > 900) {
    wheelSymbolAt = now;
    symbol(8);
  }
}

function readHeld(): void {
  S.thrust = (held.has("ArrowUp") ? 1 : 0) - (held.has("ArrowDown") ? 1 : 0);
  S.strafe = (held.has("ArrowRight") ? 1 : 0) - (held.has("ArrowLeft") ? 1 : 0);
  S.boost = held.has("Shift");
}

function onKey(e: KeyboardEvent): void {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key.startsWith("Arrow") || e.key === "Shift") {
    held.add(e.key);
    readHeld();
    touch();
    if (e.key !== "Shift") e.preventDefault();
    return;
  }
  // On a button or link, Tab, Space and Enter do what they always do there, and so does Tab
  // with Shift (which reaches the buttons from the picture). Anywhere else they are the page's,
  // held-down repeats included, which do nothing more.
  const onControl = e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement;
  const pageKey = (e.key === "Tab" && !e.shiftKey) || e.key === " " || e.key === "Enter";
  if (pageKey && !onControl) e.preventDefault();
  if (e.repeat) return;
  touch();
  if (e.key === "Tab") {
    // Another way of seeing the same place.
    if (!pageKey || onControl) return;
    S.seeMode = (S.seeMode + 1) % 3;
    S.pulse = 1;
    return;
  }
  if (e.key === "Escape") {
    emit("word", "zoom back camera");
    return;
  }
  S.pulse = 1;
  if (e.key === " " || e.key === "Enter") {
    if (onControl) return;
    symbol(5);
    if (e.key === " ") typed += " ";
    if (e.key === "Enter") emit("next");
    else askShift("key");
    checkWords();
    return;
  }
  if (e.key.length !== 1) return;
  const lower = e.key.toLowerCase();
  symbol(5 + (lower.charCodeAt(0) % 3));
  if (lower >= "a" && lower <= "z") {
    // Twenty-six letters turn eight dials: a-h up, i-p down, q-x up again; y stills them, z scrambles.
    const n = lower.charCodeAt(0) - 97;
    if (lower === "y") S.spell.fill(0);
    else if (lower === "z") for (let i = 0; i < 8; i++) S.spell[i] = Math.random() * 2 - 1;
    else S.spell[n % 8] = clamp(S.spell[n % 8] + (Math.floor(n / 8) % 2 === 0 ? 0.34 : -0.34), -1, 1);
    typed = (typed + lower).slice(-24);
    checkWords();
  }
  emit("key", e.key);
}

function checkWords(): void {
  for (const word of WORDS) {
    if (typed.endsWith(word)) {
      typed = "";
      emit("word", word);
      return;
    }
  }
}

function onKeyUp(e: KeyboardEvent): void {
  held.delete(e.key);
  readHeld();
}

// --- tilt and shake -------------------------------------------------------------------------

function onOrientation(e: DeviceOrientationEvent): void {
  if (e.beta === null || e.gamma === null) return;
  // gamma: left-right lean; beta: front-back. Upright in the hand (beta near 90) is "down = down".
  const gx = clamp(e.gamma / 45, -1, 1);
  const gy = -clamp(e.beta / 60, -1, 1);
  S.gravity.set(gx, Math.abs(gy) < 0.15 && Math.abs(gx) < 0.15 ? -1 : gy).normalize();
}

let shakeAt = 0;
function onMotion(e: DeviceMotionEvent): void {
  const a = e.acceleration;
  if (!a) return;
  const g = Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0);
  const now = performance.now();
  if (g > 22 && now - shakeAt > 1500) {
    shakeAt = now;
    S.pulse = 1;
    S.shake = 1;
    symbol(9);
    askShift("shake");
  }
}

type Askable = { requestPermission?: () => Promise<"granted" | "denied"> };

/**
 * One sensor's answer: "granted" where nothing needs asking; "denied" for a refusal, a failure,
 * or a browser that has no such sensor. A failure (a request made outside a tap, say) is said
 * in the console, since it is not the visitor's answer.
 */
function askFor(sensor: unknown): Promise<"granted" | "denied"> {
  const failed = (error: unknown) => {
    console.warn("fabulartor: a motion sensor could not be asked for", error);
    return "denied" as const;
  };
  try {
    if (sensor == null) return Promise.resolve("denied");
    const request = (sensor as Askable).requestPermission;
    if (!request) return Promise.resolve("granted");
    return request.call(sensor).catch(failed);
  } catch (error) {
    return Promise.resolve(failed(error));
  }
}

/**
 * Ask for the phone's motion sensors and listen to each one granted; true when any is. Both are
 * asked in the same turn as the tap, since iOS grants a request only inside the tap.
 */
export async function startTilt(): Promise<boolean> {
  const [orientation, motion] = await Promise.all([askFor(globalThis.DeviceOrientationEvent), askFor(globalThis.DeviceMotionEvent)]);
  if (orientation === "granted") window.addEventListener("deviceorientation", onOrientation);
  if (motion === "granted") window.addEventListener("devicemotion", onMotion);
  const any = orientation === "granted" || motion === "granted";
  useUi.getState().set({ tilt: any });
  return any;
}

export const canTilt = () => typeof DeviceOrientationEvent !== "undefined" && "ontouchstart" in window;

// --- microphone -----------------------------------------------------------------------------

let analyser: AnalyserNode | null = null;
let micStream: MediaStream | null = null;
let micContext: AudioContext | null = null;
let bins = new Uint8Array(0);
let lastLevel = 0;
let beatAt = 0;

/** True while the permission prompt is open: a second press then does nothing. */
let micAsking = false;
/** Counts stops: a microphone that starts after one (the page left, say) is let go at once. */
let micStops = 0;
/** A stream allowed but not yet listened to (its sound is still starting): a stop lets go of it too. */
let micStarting: MediaStream | null = null;
/** Ends the wait for a sound that is starting, while there is one: a stop does not sit it out. */
let micWake: (() => void) | null = null;

function stopMic(): void {
  micStops++;
  micWake?.();
  for (const stream of [micStream, micStarting]) for (const track of stream?.getTracks() ?? []) track.stop();
  micStream = micStarting = null;
  analyser = null;
  void micContext?.close();
  micContext = null;
  S.mic = S.bass = S.mid = S.treble = S.beat = 0;
  useUi.getState().set({ mic: false });
}

/**
 * Turn the microphone on or off; true when it is now on, undefined when the press was ignored
 * because the permission prompt is still open. The sound is measured on this device and goes
 * nowhere. Never rejects: a refusal or a failure leaves it off, with nothing held.
 */
export async function toggleMic(): Promise<boolean | undefined> {
  if (micAsking) return undefined;
  if (micStream) {
    stopMic();
    return false;
  }
  micAsking = true;
  const stops = micStops;
  let stream: MediaStream | null = null;
  let context: AudioContext | null = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } });
    // Stopped while the prompt was open: the stream is let go below, and no sound is made for it.
    if (stops !== micStops) throw new Error("stopped while starting");
    micStarting = stream;
    context = new AudioContext();
    // Made after the permission prompt, by when the tap that asked may no longer count as one,
    // so the context can start suspended. A capture in progress lets it start, and it has two
    // seconds to: one that fails to, or is not running by then, is a start that failed, since
    // it would measure silence with the button lit. The next press, the permission by then
    // given, asks inside its own tap.
    let wait = 0;
    try {
      await Promise.race([context.resume(), new Promise<void>((done) => ((micWake = done), (wait = window.setTimeout(done, 2000))))]);
    } finally {
      window.clearTimeout(wait);
      micWake = null;
    }
    if (stops !== micStops) throw new Error("stopped while starting");
    if (context.state !== "running") throw new Error("its sound did not start within two seconds");
    const node = context.createAnalyser();
    node.fftSize = 1024;
    node.smoothingTimeConstant = 0.55;
    context.createMediaStreamSource(stream).connect(node);
    [micStream, micContext, analyser] = [stream, context, node];
    bins = new Uint8Array(node.frequencyBinCount);
    useUi.getState().set({ mic: true });
    return true;
  } catch (error) {
    // A refusal is the visitor's answer; anything else is worth a line in the console.
    const refused = error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "SecurityError");
    if (!refused && stops === micStops) console.warn("fabulartor: the microphone could not start", error);
    for (const track of stream?.getTracks() ?? []) track.stop();
    void context?.close();
    // Nothing of a start that failed is kept, however far it got. (No other start can have
    // run meanwhile: `micAsking` holds until this one ends.)
    micStream = micContext = analyser = null;
    return false;
  } finally {
    if (micStarting === stream) micStarting = null;
    micAsking = false;
  }
}

function band(from: number, to: number): number {
  let sum = 0;
  for (let i = from; i < to; i++) sum += bins[i];
  return sum / ((to - from) * 255);
}

function readMic(dt: number): void {
  if (!analyser || !micContext) return;
  analyser.getByteFrequencyData(bins);
  const bass = band(2, 12);
  const mid = band(12, 80);
  const treble = band(80, 300);
  S.bass = damp(S.bass, clamp(bass * 1.4), 0.05, dt);
  S.mid = damp(S.mid, clamp(mid * 1.9), 0.05, dt);
  S.treble = damp(S.treble, clamp(treble * 3.2), 0.05, dt);
  S.mic = clamp(Math.max(S.bass, S.mid, S.treble));

  // The loudest bin between about 90 Hz and 2 kHz is taken as the note being sung or played;
  // only its place in the octave is kept, so a low C and a high C mean the same.
  const hz = micContext.sampleRate / analyser.fftSize;
  let best = 0;
  let bestAt = 0;
  for (let i = Math.floor(90 / hz); i < Math.floor(2000 / hz); i++) {
    if (bins[i] > best) {
      best = bins[i];
      bestAt = i;
    }
  }
  if (best > 110) {
    const octave = Math.log2((bestAt * hz) / 55);
    const place = octave - Math.floor(octave);
    // Move the short way round the octave, so a note just under C glides to one just over it.
    let gap = place - S.pitch;
    if (gap > 0.5) gap -= 1;
    if (gap < -0.5) gap += 1;
    S.pitch = (S.pitch + gap * (1 - Math.pow(0.5, dt / 0.12)) + 1) % 1;
  }

  // A sudden rise is a beat.
  const level = bass * 1.2 + mid;
  const now = performance.now();
  if (level - lastLevel > 0.09 && level > 0.2 && now - beatAt > 140) {
    beatAt = now;
    S.beat = 1;
    if (S.mic > 0.8) {
      symbol(9);
      touch();
    }
  }
  lastLevel = damp(lastLevel, level, 0.08, dt);
}

// --- per frame --------------------------------------------------------------------------------

/** Advance the smoothed inputs by one frame. */
export function tickInputs(dt: number): void {
  // The pointer's speed falls away quickly once it stops moving.
  if (performance.now() - lastMoveAt > 60) {
    rawVel.x = 0;
    rawVel.y = 0;
  }
  S.vel.x = damp(S.vel.x, rawVel.x, 0.06, dt);
  S.vel.y = damp(S.vel.y, rawVel.y, 0.06, dt);
  S.speed = S.vel.length();
  S.pulse = damp(S.pulse, 0, 0.3, dt);
  S.beat = damp(S.beat, 0, 0.12, dt);
  S.swirl = damp(S.swirl, 0, 1.6, dt);
  S.shake = damp(S.shake, 0, 0.7, dt);
  S.depthVel = damp(S.depthVel, 0, 0.45, dt);
  S.touch.age += dt;
  S.moved += dt;
  for (let i = 0; i < S.el.length; i++) S.el[i] = damp(S.el[i], 0, 1.4, dt);
  for (let i = 0; i < S.spell.length; i++) S.spell[i] = damp(S.spell[i], 0, 22, dt);
  S.see = damp(S.see, S.seeMode, 0.25, dt);
  readMic(dt);

  const busy = clamp(S.speed * 0.35 + Math.abs(S.depthVel) * 0.4 + S.pulse + S.mic * 0.8 + Math.abs(S.thrust) * 0.5);
  S.energy = damp(S.energy, busy, busy > S.energy ? 0.15 : 1.6, dt);
  S.idle += dt;
  S.bored = damp(S.bored, boredom(S.idle), 2, dt);

  // Resting the pointer on a spot opens an eye there: a lens, no more. A mouse always comes
  // to rest after a click, so resting alone must never move the visitor on. Pressing and
  // holding on one spot is the deliberate version: the eye opens all the way, and through it
  // is somewhere else. Either way the visitor has to be present: a pointer left lying on the
  // window for a minute is not looking at anything.
  const still = pointerHere && S.speed < 0.02 && S.thrust === 0;
  const holding = still && S.down && !S.eyeSpent;
  const hovering = still && S.steering && S.idle < 12 && S.energy < 0.2;
  S.dwell = holding || hovering ? S.dwell + dt * (holding ? 1.5 : 1) : 0;
  const want = holding ? clamp((S.dwell - 0.9) / 4.5) : Math.min(HOVER_EYE, clamp((S.dwell - 1.6) / 4.5));
  if (want > 0 && S.eye < 0.02) S.eyeAt.set(S.pointer.x * 0.5 + 0.5, S.pointer.y * 0.5 + 0.5);
  S.eye = damp(S.eye, want, want > S.eye ? 0.5 : 0.18, dt);
}

export function attachInputs(): () => void {
  S.aspect = window.innerWidth / window.innerHeight;
  const onResize = () => {
    S.aspect = window.innerWidth / window.innerHeight;
  };
  // A window that loses focus mid-press never hears the release: let go of everything held.
  const onBlur = () => {
    held.clear();
    readHeld();
    touches.clear();
    pinch = 0;
    S.down = false;
    S.steering = false;
    S.eyeSpent = false;
    pointerHere = false;
    // A press that began before the focus went is not finished by a release after it.
    ignoreUp = true;
    tapId = -1;
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerdown", onDown);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  document.documentElement.addEventListener("pointerleave", onLeave);
  window.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("resize", onResize);
  window.addEventListener("blur", onBlur);
  return () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    document.documentElement.removeEventListener("pointerleave", onLeave);
    window.removeEventListener("wheel", onWheel);
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("blur", onBlur);
    window.removeEventListener("deviceorientation", onOrientation);
    window.removeEventListener("devicemotion", onMotion);
    useUi.getState().set({ tilt: false });
    // Also lets go of a microphone still starting, once it has.
    stopMic();
  };
}
