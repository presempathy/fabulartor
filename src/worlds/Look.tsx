// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The Look: the hub of a site in clear mode (VITE_SITE_MODE=clear), where the art is seen. One
// piece hangs in the middle of the window: flat, whole and unbent, from its full picture. What
// is round it is made of it: slow rings in the piece's own five colours, following the shape of
// its frame outward, with the block of paintings seen through them. The glass keeps off the
// piece too (Post.tsx). The piece can be gone into, never out of: at any zoom nothing but the
// piece is in its frame (look.ts). Its contours can be traced: from a touch a front spreads
// across it, and the lines it passes light in the piece's colours and stay a while.
//   wheel / pinch / arrows up, down: into the piece and back out
//   pointer, while in: moves what shows       tap the piece: its contours light from the touch
//   tap beside it, or a shift (space, the shift button, a shake): another piece
//   circle the pointer: what is round it turns
//   letters a, i: the rings flow faster, slower; b, j: closer, wider; c, k: the piece's lines
// Asked to show the piece (the "show" event, the autopilot's), it goes into the piece's striking
// spots in turn, traces it from the one it is at, and draws back; told the visitor is back, it
// leaves what shows where it is and lets their pointer, once it moves, move it again.
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Color, ShaderMaterial, Vector2, Vector4 } from "three";
import { bank, N_COLOR, paletteOf } from "../art";
import { COMMON, FULLSCREEN_VERT, glsl } from "../glsl";
import { frameOf, fromTile, hungWhole, movedFrom, salientSpots, touchAt, TRACE, traceEnds, windowOf, type Frame, type Spot } from "../look";
import { nextPiece, setPalette, Slot } from "../slots";
import { clamp, damp, on, S } from "../state";
import { FullscreenTriangle } from "./parts";

/** How far in the visitor can go, and how far the piece is gone into when it is shown. */
const MAX_ZOOM = 4;
const SHOWN_ZOOM = 2.4;
/** Where the middle of the frame is, up the window: a little above the middle, clear of the buttons. */
const MIDDLE = 0.52;

const FRAG = glsl`
precision highp sampler3D;
uniform sampler2D uPic;
uniform sampler3D uVol;
uniform vec3 uPal[5];
uniform vec4 uFrame;   // where the piece hangs: its middle, half its width and height (0..1 of the window)
uniform vec4 uWin;     // the part of it showing: its middle, half its side, and the piece's width over height
uniform vec4 uTrace;   // a trace: where on the piece it began, how far its front has spread (under 0: none), its tail
uniform vec2 uTexel;   // one pixel of the window, on the piece
uniform float uShown, uTime, uAspect, uSpin, uFlow, uRings, uSteady;
varying vec2 vUv;
${COMMON}

vec3 pal(float i) { return uPal[int(mod(i, 5.0))]; }
// The piece's light a little out of focus, so that its shapes are what is traced, not its grain.
float lightAt(vec2 at) { return sqrt(luma(texture2D(uPic, clamp(at, 0.0, 1.0), 1.5).rgb)); }

// What is round the piece, d away from its frame: rings in its colours that keep the frame's
// shape and drift outward, with the block of paintings seen through them.
vec3 surroundings(vec2 p, float d) {
  float n = fbm(p * 1.7 + vec2(uTime * 0.03, -uTime * 0.021));
  float ang = atan(p.y, p.x) + uSpin;
  float rings = log(d + 0.07) * uRings - uFlow + n * 0.9 + sin(ang * 5.0) * 0.12;
  float ring = floor(rings);
  float across = rings - ring;
  vec3 c = mix(pal(ring), pal(ring + 1.0), smoothstep(0.15, 0.85, across));
  vec3 block = textureLod(uVol, vec3(rot(uSpin * 0.3) * p * 0.32 + (n - 0.5) * 0.3, ring * 0.137 + uTime * 0.005), 2.0).rgb;
  c = mix(c, block, 0.42);
  // A dark seam where one ring meets the next, so they read as depth.
  c *= 0.45 + 0.55 * smoothstep(0.0, 0.16, across) * (1.0 - smoothstep(0.84, 1.0, across));
  return c * 0.6;
}

void main() {
  vec2 asp = vec2(uAspect, 1.0);
  vec2 p = (vUv - uFrame.xy) * asp;   // from the middle of the frame, in window heights
  vec2 past = abs(p) - uFrame.zw * asp;
  float d = length(max(past, 0.0)) + min(max(past.x, past.y), 0.0);   // from the frame's edge: under 0 inside it

  vec3 col = surroundings(p, max(d, 0.0));
  // The piece casts a soft shadow on what is behind it.
  col *= 1.0 - 0.6 * exp(-max(d, 0.0) * 30.0) * uShown;

  // The piece itself: the part of it showing, straight on.
  vec2 uv = uWin.xy + (vUv - uFrame.xy) / uFrame.zw * uWin.z;
  vec3 art = texture2D(uPic, clamp(uv, 0.0, 1.0)).rgb;

  // Its contours: where its light changes fastest.
  vec2 e = uTexel * 2.0;
  float tl = lightAt(uv + vec2(-e.x, e.y)), tc = lightAt(uv + vec2(0.0, e.y)), tr = lightAt(uv + e);
  float ml = lightAt(uv - vec2(e.x, 0.0)), mr = lightAt(uv + vec2(e.x, 0.0));
  float bl = lightAt(uv - e), bc = lightAt(uv - vec2(0.0, e.y)), br = lightAt(uv + vec2(e.x, -e.y));
  float line = smoothstep(0.07, 0.3, length(vec2(tr + 2.0 * mr + br - tl - 2.0 * ml - bl, tl + 2.0 * tc + tr - bl - 2.0 * bc - br)));

  // A trace: lines the front has passed are lit, until it is its tail beyond them.
  float away = length((uv - uTrace.xy) * vec2(uWin.w, 1.0));
  float lit = uSteady * 0.7;
  float front = 0.0;
  if (uTrace.z >= 0.0) {
    float behind = uTrace.z - away;
    lit = max(lit, smoothstep(0.0, 0.03, behind) * (1.0 - smoothstep(uTrace.w * 0.55, uTrace.w, behind)));
    front = exp(-abs(behind) * 38.0);
  }
  float band = away * 6.0;
  vec3 tint = mix(mix(pal(floor(band)), pal(floor(band) + 1.0), fract(band)), vec3(1.0), 0.15);
  art = mix(art, art * 0.4, line * lit * 0.8);
  art += tint * (line * (lit * 1.1 + front * 1.6) + front * 0.08);

  col = mix(col, art, (1.0 - smoothstep(-0.0015, 0.0015, d)) * uShown);
  // A thin bright edge, so the piece ends cleanly against whatever is behind it.
  col += mix(uPal[0], vec3(1.0), 0.6) * (1.0 - smoothstep(0.0, 0.004, abs(d))) * 0.35 * uShown;
  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * The striking spots of colour piece `piece`, as places on the piece: found in its square tile,
 * the middle of it, which the bank has held since the art loaded (the worlds mount only then).
 */
function spotsOf(piece: number, aspect: number): Spot[] {
  const { data, width, height } = bank.color.image as { data: Uint8Array; width: number; height: number };
  const tile = data.subarray(piece * width * height * 4, (piece + 1) * width * height * 4);
  return salientSpots(tile, width, height, 4, (spot) => fromTile(spot, aspect));
}

export function Look() {
  const size = useThree((s) => s.size);
  const slot = useMemo(() => new Slot(nextPiece()), []);
  const state = useRef({
    /** The piece the colours and spots were taken from, and the one asked for. */
    piece: -1,
    wanted: slot.piece,
    spots: [] as Spot[],
    /** The spot last gone into when shown, and whether what shows is being led rather than the pointer's. */
    spot: -1,
    led: false,
    /** Where the pointer lay when what shows was handed back to the visitor: it stays put until the pointer moves. */
    rest: null as Spot | null,
    /** How far the piece has come up (0..1), whether it is on its way out, and how long it has been missing. */
    shown: 0,
    leaving: false,
    missing: 0,
    zoom: 1,
    want: 1,
    /** The place on the piece that what shows is about, and the place it is going to. */
    at: { x: 0.5, y: 0.5 },
    aim: { x: 0.5, y: 0.5 },
    /** Seconds since the trace began (under 0: none), where on the piece it began, and when it ends. */
    trace: -1,
    from: { x: 0.5, y: 0.5 },
    ends: 0,
    flow: 0,
    spin: 0,
    frame: { x: 0.5, y: MIDDLE, w: 0, h: 0 } as Frame,
    showing: windowOf({ x: 0.5, y: 0.5 }, 1),
  });

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: FRAG,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uPic: slot.uniform,
          uVol: { value: bank.volume },
          uPal: { value: Array.from({ length: 5 }, () => new Color()) },
          uFrame: { value: new Vector4(0.5, MIDDLE, 0.1, 0.1) },
          uWin: { value: new Vector4(0.5, 0.5, 0.5, 1) },
          uTrace: { value: new Vector4(0.5, 0.5, -1, TRACE.tail) },
          uTexel: { value: new Vector2(0.001, 0.001) },
          uShown: { value: 0 },
          uTime: { value: 0 },
          uAspect: { value: 1 },
          uSpin: { value: 0 },
          uFlow: { value: 0 },
          uRings: { value: 2.6 },
          uSteady: { value: 0 },
        },
      }),
    [slot],
  );
  useEffect(() => () => material.dispose(), [material]);

  useEffect(() => {
    const s = state.current;
    const trace = (from: Spot) => {
      s.from = from;
      s.trace = 0;
      s.ends = traceEnds(from, slot.aspect);
    };
    // A touch on the piece traces it from there; a visitor's beside it brings another piece.
    const offTap = on("tap", (x, y, by) => {
      const does = touchAt({ x: x * 0.5 + 0.5, y: y * 0.5 + 0.5 }, s.frame, s.showing, by);
      if (does === "next") s.leaving = true;
      else if (does) trace(does.trace);
    });
    const offShift = on("shift", () => {
      s.leaving = true;
    });
    const offShow = on("show", (what) => {
      if (what === "zoom" && s.spots.length) {
        s.spot = (s.spot + 1) % s.spots.length;
        s.aim = { ...s.spots[s.spot] };
        s.want = SHOWN_ZOOM;
        s.led = true;
      } else if (what === "trace") {
        trace({ ...s.aim });
      } else if (what === "back") {
        s.want = 1;
        s.led = false;
      } else if (what === "yours") {
        s.led = false;
        s.rest = { x: S.pointer.x, y: S.pointer.y };
      }
    });
    return () => {
      offTap();
      offShift();
      offShow();
      // No piece hangs once this world has gone.
      S.piece.set(0.5, 0.5, 0, 0);
    };
  }, [slot]);

  useFrame(() => {
    const s = state.current;
    const u = material.uniforms;
    const dt = S.dt;

    // A new piece: its colours are what is round it, and its striking spots are found. It
    // comes up whole: until its picture came the spots were still the last piece's, so nothing
    // asked for in that wait (to go into one of them, to trace from it) is carried over to it.
    if (slot.piece !== s.piece) {
      s.piece = slot.piece;
      setPalette(s.piece);
      const colours = paletteOf(s.piece);
      (u.uPal.value as Color[]).forEach((colour, i) => colour.set(colours[i % colours.length]));
      s.spots = spotsOf(s.piece, slot.aspect);
      s.spot = -1;
      Object.assign(s, hungWhole());
    }

    // One piece gives way to the next: down, the next picture awaited, and up. A piece whose
    // picture will not come (the bank gives up on a download after thirty seconds, art.ts) shows
    // as its colour for a moment, and then the next is asked for; a set of one piece stays on it.
    const here = slot.piece === s.wanted && (slot.ready || slot.missing);
    s.missing = here && slot.missing ? s.missing + dt : 0;
    if (s.missing > 2 && N_COLOR > 1) s.leaving = true;
    if (s.leaving) {
      s.shown = Math.max(0, s.shown - dt / 0.45);
      if (s.shown === 0) {
        s.leaving = false;
        s.wanted = nextPiece();
        slot.set(s.wanted);
        Object.assign(s, hungWhole());
      }
    } else if (here) {
      s.shown = Math.min(1, s.shown + dt / 0.7);
    }

    // Where it hangs.
    const half = frameOf(slot.aspect, S.aspect);
    s.frame = { x: 0.5, y: MIDDLE, w: half.w, h: half.h };
    S.piece.set(s.frame.x, s.frame.y, s.frame.w, s.frame.h);

    // Into the piece and back out. While in, and not being led, the pointer's place in the
    // frame is the place on the piece that shows; just handed back, only once the pointer moves.
    s.want = clamp(s.want * Math.exp((S.depthVel * 1.1 + S.thrust * 0.9) * dt), 1, MAX_ZOOM);
    s.zoom = damp(s.zoom, s.want, 0.3, dt);
    if (movedFrom(s.rest, S.pointer)) s.rest = null;
    if (!s.led && !s.rest && S.steering && s.want > 1.02) {
      s.aim.x = clamp(0.5 + ((S.pointer.x * 0.5 + 0.5 - s.frame.x) / s.frame.w) * 0.5);
      s.aim.y = clamp(0.5 + ((S.pointer.y * 0.5 + 0.5 - s.frame.y) / s.frame.h) * 0.5);
    }
    s.at.x = damp(s.at.x, s.aim.x, 0.35, dt);
    s.at.y = damp(s.at.y, s.aim.y, 0.35, dt);
    s.showing = windowOf(s.at, s.zoom);

    if (s.trace >= 0) {
      s.trace += dt;
      if (s.trace > s.ends) s.trace = -1;
    }

    // What is round it flows outward, faster with the bass, and turns with a circling pointer.
    s.flow += dt * Math.max(0.02, 0.1 + S.energy * 0.12 + S.bass * 0.7 + S.spell[0] * 0.25);
    s.spin += dt * (0.012 + S.swirl * 1.4);

    (u.uFrame.value as Vector4).set(s.frame.x, s.frame.y, s.frame.w, s.frame.h);
    (u.uWin.value as Vector4).set(s.showing.x, s.showing.y, s.showing.half, slot.aspect);
    (u.uTrace.value as Vector4).set(s.from.x, s.from.y, s.trace < 0 ? -1 : s.trace * TRACE.speed, TRACE.tail);
    (u.uTexel.value as Vector2).set(s.showing.half / (s.frame.w * size.width), s.showing.half / (s.frame.h * size.height));
    u.uShown.value = s.shown * s.shown * (3 - 2 * s.shown);
    u.uTime.value = S.t;
    u.uAspect.value = S.aspect;
    u.uSpin.value = s.spin;
    u.uFlow.value = s.flow;
    u.uRings.value = 2.6 + S.spell[1] * 1.2;
    u.uSteady.value = Math.max(0, S.spell[2]);
  });

  return <FullscreenTriangle material={material} />;
}
