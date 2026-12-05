// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The Gallery: the hub. Escher drew a gallery that contains a picture that contains the
// gallery; this is that map (z -> z^a in the plane, a twist of the logarithm) run on the
// paintings. Each painting holds the next one in its middle, forever, and the twist winds the
// whole stack into one spiral ribbon, which cycles through four paintings. Now and then (one
// new painting in six) one of those four is the site itself, as it looked a frame ago, so every
// fourth picture down the ribbon shows it until that painting is replaced; and when you come
// back here from another world, the picture you fall away from is that world as you left it.
// Every painting is also a door: touch one and you dive into it, and where you land depends on
// the colour you touched (fire: the fold, earth: the dip, water: the pour, air: the curved,
// the dark and the pale: the fourth).
//   pointer: moves the eye of the spiral      wheel / pinch: fall in or climb out
//   circle the pointer or press space: wind the spiral another way
//   tap a painting: dive into it              letters a, i: fall faster, slower; c, k: ink
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Color, ShaderMaterial, Vector2, Vector4 } from "three";
import { ART, bank, N_INK } from "../art";
import { COMMON, FULLSCREEN_VERT, glsl } from "../glsl";
import { nextPiece, setPalette, Slot } from "../slots";
import { damp, elementOf, emit, on, S } from "../state";
import { FullscreenTriangle } from "./parts";

const SCALE = 4.2; // how many times smaller each picture is than the one holding it
const SLOTS = 4;
const TWISTS = [1, 0, -1, 2, -2];
/** Which world each element's colour leads to (see ELEMENTS in state.ts). */
const DOORS = [2, 4, 5, 1, 3, 3];

const FRAG = glsl`
precision highp sampler2DArray;
uniform sampler2D uS0, uS1, uS2, uS3, uSelf, uMemory;
uniform sampler2DArray uInk;
uniform vec4 uA;
uniform float uSelfSlot, uMemSlot, uZoom, uTwistA, uTwistB, uTwistMix, uAspect, uTime, uInkLayers, uInkAmount, uSelfAspect;
uniform vec2 uCenter;
uniform vec3 uTintA, uTintB;
varying vec2 vUv;
${COMMON}
const float L = ${Math.log(SCALE).toFixed(6)};

// Fit the unit disc into a picture of the given width over height.
vec2 fit(float a) { return a > 1.0 ? vec2(0.5 / a, 0.5) : vec2(0.5, 0.5 * a); }

vec3 slotColor(float level, vec2 q, vec2 gx, vec2 gy) {
  float s = mod(level, ${SLOTS}.0);
  // The site itself, and the world last left: neither is mipmapped, so read them plainly.
  if (abs(s - uSelfSlot) < 0.5) return textureLod(uSelf, 0.5 + q * fit(uSelfAspect), 0.0).rgb;
  if (abs(s - uMemSlot) < 0.5) return textureLod(uMemory, 0.5 + q * fit(uSelfAspect), 0.0).rgb;
  vec3 c;
  if (s < 0.5) { vec2 k = fit(uA.x); c = textureGrad(uS0, 0.5 + q * k, gx * k, gy * k).rgb; }
  else if (s < 1.5) { vec2 k = fit(uA.y); c = textureGrad(uS1, 0.5 + q * k, gx * k, gy * k).rgb; }
  else if (s < 2.5) { vec2 k = fit(uA.z); c = textureGrad(uS2, 0.5 + q * k, gx * k, gy * k).rgb; }
  else { vec2 k = fit(uA.w); c = textureGrad(uS3, 0.5 + q * k, gx * k, gy * k).rgb; }
  return c;
}

// One winding of the spiral: twist is how many pictures deeper a full turn takes you.
// pix is the size of one screen pixel in p's units.
vec3 droste(vec2 p, float twist, float pix) {
  float r = max(length(p), 1e-6);
  float x = log(r);
  float th = atan(p.y, p.x);
  float k = twist * L / TAU;
  float u = (x + k * th) / L - uZoom;   // which picture, counted along the ribbon
  float ang = th - k * x;               // the angle inside that picture
  float level = floor(u);
  float f = u - level;
  float rho = exp((f - 1.0) * L);
  vec2 q = rho * vec2(cos(ang), sin(ang));
  // The map keeps angles, so one number says how much picture a screen pixel covers. Asking the
  // card for it instead would go wrong along the rims and the cut, where q jumps.
  float grad = length(vec2(1.0, k)) * rho / r * pix;
  vec2 gx = vec2(grad, 0.0), gy = vec2(0.0, grad);

  vec3 c = slotColor(level, q, gx, gy);
  // Where the ribbon closes on itself after a full turn, one picture hands over to the next.
  // Crossing the cut from th = PI to th = -PI, u drops by exactly twist (k * TAU / L), so the
  // picture just past the cut is level - twist. Blending towards it on the PI side alone makes
  // the two sides meet: at PI the colour is already the one the -PI side starts with. Blending
  // on the -PI side as well would fade towards level - twist there too, the wrong way.
  float cut = smoothstep(PI - 0.9, PI, th) * step(0.5, abs(twist));
  if (cut > 0.0) c = mix(c, slotColor(level - twist, q, gx, gy), cut);

  // A dark lip and a bright line where one picture ends and the one inside it begins.
  float rim = smoothstep(0.0, 0.035, f) * (1.0 - smoothstep(0.965, 1.0, f));
  float line = (1.0 - smoothstep(0.0, 0.05, abs(f - 0.045))) + (1.0 - smoothstep(0.0, 0.05, abs(f - 0.955)));
  c = c * (0.25 + 0.75 * rim) + mix(uTintA, uTintB, 0.5 + 0.5 * sin(level * 2.4 + uTime)) * line * 0.5;
  return c;
}

void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) * 2.0 - uCenter;
  float pix = abs(dFdy(p.y));
  vec3 col = droste(p, uTwistA, pix);
  if (uTwistMix > 0.001) col = mix(col, droste(p, uTwistB, pix), uTwistMix);

  // Ink drawings in plain rings, each ring turning the opposite way to its neighbours.
  float x = log(max(length(p), 1e-6)) / L - uZoom * 1.6 + 0.37;
  float level = floor(x);
  float f = x - level;
  float dir = mod(level, 2.0) < 0.5 ? 1.0 : -1.0;
  float ang = atan(p.y, p.x) + dir * uTime * 0.07 + level * 1.3;
  vec2 q = exp((f - 1.0) * L) * vec2(cos(ang), sin(ang));
  float ink = texture(uInk, vec3(0.5 + q * 0.5, mod(level * 7.0 + 3.0, uInkLayers))).r;
  ink *= smoothstep(0.0, 0.1, f) * (1.0 - smoothstep(0.85, 1.0, f)) * (1.0 - smoothstep(0.8, 1.0, length(q)));
  col += mix(uTintB, uTintA, 0.5 + 0.5 * sin(level + uTime * 0.3)) * ink * uInkAmount;

  // The eye of the spiral glows faintly, so the vanishing point is never a dead pixel.
  col += uTintA * 0.08 / (0.02 + dot(p, p) * 30.0);
  gl_FragColor = vec4(col, 1.0);
}
`;

const paletteColor = new Color();

/** The piece whose colours come closest to a colour: the connection a touch makes. */
function nearestPiece(color: Color): number {
  let best = 0;
  let bestGap = Infinity;
  ART.color.forEach((piece, i) => {
    for (const hex of piece.p.slice(0, 3)) {
      paletteColor.set(hex);
      const gap = (paletteColor.r - color.r) ** 2 + (paletteColor.g - color.g) ** 2 + (paletteColor.b - color.b) ** 2;
      if (gap < bestGap) {
        bestGap = gap;
        best = i;
      }
    }
  });
  return best;
}

const wrapTwist = (i: number) => TWISTS[((i % TWISTS.length) + TWISTS.length) % TWISTS.length];

export function Gallery() {
  const slots = useMemo(() => Array.from({ length: SLOTS }, () => new Slot(nextPiece())), []);
  const state = useRef({
    zoom: 0,
    edge: 0,
    twist: 0,
    mix: 1,
    assigned: 0,
    selfSlot: -1,
    memSlot: -1,
    speed: 0.1,
    kick: 0,
    wound: 0,
    /** A winding asked for while the last one was still cross-fading: it starts when that ends. */
    pending: 0,
    dive: -1,
    /** The colour and element of the touch that started the dive, kept for its landing. */
    diveColor: new Color(),
    diveElement: 0,
    center: new Vector2(),
    aim: new Vector2(),
  });

  const windRef = useRef<(step: number) => void>(() => undefined);

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: FRAG,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uS0: slots[0].uniform,
          uS1: slots[1].uniform,
          uS2: slots[2].uniform,
          uS3: slots[3].uniform,
          uSelf: S.self,
          uMemory: S.memory,
          uInk: { value: bank.ink },
          uA: { value: new Vector4(1, 1, 1, 1) },
          uSelfSlot: { value: -1 },
          uMemSlot: { value: -1 },
          uSelfAspect: { value: 1 },
          uZoom: { value: 0 },
          uTwistA: { value: TWISTS[0] },
          uTwistB: { value: TWISTS[0] },
          uTwistMix: { value: 0 },
          uAspect: { value: 1 },
          uTime: { value: 0 },
          uInkLayers: { value: N_INK },
          uInkAmount: { value: 0.5 },
          uCenter: { value: new Vector2() },
          uTintA: { value: new Color("#ffd23f") },
          uTintB: { value: new Color("#3ddcff") },
        },
      }),
    [slots],
  );
  useEffect(() => () => material.dispose(), [material]);

  useEffect(() => {
    const s = state.current;
    // Coming back from another world: that world is the picture you are falling away from.
    if (S.remembered) {
      s.memSlot = 0;
      s.kick = -2.2;
    }
    // Wind the spiral one way or the other: both windings are drawn and cross-faded.
    const wind = (step: number) => {
      if (s.mix < 1) {
        s.pending = step;
        return;
      }
      material.uniforms.uTwistA.value = wrapTwist(s.twist);
      s.twist += step;
      material.uniforms.uTwistB.value = wrapTwist(s.twist);
      s.mix = 0;
    };
    windRef.current = wind;
    const offShift = on("shift", () => wind(1));
    // A touch on a painting is a dive into it. The colour touched picks the door.
    const offTap = on("tap", (x, y) => {
      if (s.dive >= 0) return;
      // Kept now, from the colour under the pointer (as Post does for S.touch): a tap during the
      // dive would change S.touch before it lands.
      s.diveColor.copy(S.hover);
      s.diveElement = elementOf(S.hover);
      s.aim.set(x * S.aspect, y);
      s.kick = 3.2;
      s.dive = 0;
    });
    return () => {
      offShift();
      offTap();
    };
  }, [material]);

  useFrame(() => {
    const s = state.current;
    const u = material.uniforms;
    const dt = S.dt;

    // Falling in, steered by the wheel; a bored site falls faster, bass shoves, letters trim it.
    s.kick = damp(s.kick, 0, 0.45, dt);
    s.speed = damp(s.speed, 0.09 + S.bored * 0.25 + S.bass * 0.9 + S.spell[0] * 0.3, 0.5, dt);
    s.zoom += (s.speed + s.kick + S.depthVel * 0.45) * dt;
    u.uZoom.value = s.zoom;
    // Circling the pointer winds the spiral the same way.
    s.wound += S.swirl * dt;
    if (Math.abs(s.wound) > 0.5) {
      windRef.current(Math.sign(s.wound));
      s.wound = 0;
    }

    // A dive: the eye of the spiral goes to where the touch was, and at the bottom of the
    // plunge the door opens onto the world that colour belongs to.
    if (s.dive >= 0) {
      s.dive += dt;
      if (s.dive > 0.75) {
        s.dive = -1;
        S.focus = nearestPiece(s.diveColor);
        emit("next", DOORS[s.diveElement]);
      }
    }

    // When a picture has grown past the edge of the screen its slot is free: the same slot is
    // the next to appear, four pictures deeper, still a speck. Give it a new painting now.
    const edge = Math.floor(0.8 - s.zoom);
    if (edge !== s.edge) {
      const slot = ((Math.max(edge, s.edge) % SLOTS) + SLOTS) % SLOTS;
      s.edge = edge;
      s.assigned++;
      if (s.memSlot === slot) s.memSlot = -1;
      if (s.assigned % 6 === 3 && S.self.value) {
        s.selfSlot = slot;
      } else {
        if (s.selfSlot === slot) s.selfSlot = -1;
        slots[slot].set(nextPiece());
      }
      const outer = slots[(((edge - 1) % SLOTS) + SLOTS) % SLOTS];
      setPalette(outer.piece);
      (u.uTintA.value as Color).set(S.palette[0]);
      (u.uTintB.value as Color).set(S.palette[1] ?? S.palette[0]);
    }
    u.uSelfSlot.value = s.selfSlot;
    u.uMemSlot.value = s.memSlot;
    u.uSelfAspect.value = S.aspect;
    (u.uA.value as Vector4).set(slots[0].aspect, slots[1].aspect, slots[2].aspect, slots[3].aspect);

    if (s.mix < 1) {
      s.mix = Math.min(1, s.mix + dt / 1.6);
      const e = s.mix * s.mix * (3 - 2 * s.mix);
      u.uTwistMix.value = e;
      if (s.mix >= 1) {
        u.uTwistA.value = u.uTwistB.value;
        u.uTwistMix.value = 0;
        if (s.pending) {
          const step = s.pending;
          s.pending = 0;
          windRef.current(step);
        }
      }
    }

    const diving = s.dive >= 0;
    s.center.x = damp(s.center.x, diving ? s.aim.x : S.pointer.x * 0.55 * S.aspect, diving ? 0.12 : 0.35, dt);
    s.center.y = damp(s.center.y, diving ? s.aim.y : S.pointer.y * 0.55, diving ? 0.12 : 0.35, dt);
    (u.uCenter.value as Vector2).copy(s.center);
    u.uAspect.value = S.aspect;
    u.uTime.value = S.t;
    u.uInkAmount.value = Math.max(0, 0.12 + S.energy * 0.3 + S.mid * 0.8 + S.bored * 0.3 + S.spell[2] * 0.6);
  });

  return <FullscreenTriangle material={material} />;
}
