// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The Fold. Take all of space, fold it into one small room with mirrors on every wall, then turn
// the room inside out through a sphere, and do that again and again. What is left is a place
// with no flat geometry in it: bubbles inside bubbles, every wall a curved mirror of every
// other, the same at every size. There is no outside and no smallest scale; you can fly into
// it for ever. The paintings are laid on its surfaces the way a dip film takes to a form:
// flat on whatever each surface faces, a different painting in every room, and the same
// paintings again, smaller, in the folded coordinates, so the detail never runs out.
//   pointer: steer            wheel / pinch / arrows: fly (you slow as you near anything)
//   tap: the place rings from where you touched it, in the way of the colour you touched
//   circle the pointer: twist the folds     letters: eight dials of the fold itself
//   fly on into a wall: you come out the other side of the sphere
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Color, Matrix3, ShaderMaterial, Vector2, Vector3, Vector4 } from "three";
import { bank, N_COLOR, wrapColor } from "../art";
import { Flight } from "../fly";
import { COMMON, FULLSCREEN_VERT, glsl } from "../glsl";
import { godel } from "../godel";
import { PROBE_FAR, PROBE_GLSL, RayProbe } from "../probe";
import { setPalette } from "../slots";
import { askShift, clamp, damp, on, S } from "../state";
import { FullscreenTriangle } from "./parts";

const FRAG = (steps: number, iterations: number) => glsl`
precision highp sampler2DArray;
precision highp sampler3D;
uniform sampler2DArray uColor;
uniform sampler3D uVol;
uniform vec3 uCamPos, uCell, uOff, uTintA, uTintB, uRipple, uDeep;
uniform mat3 uCam;
uniform float uFocal, uAspect, uTime, uInv, uTwistA, uTwistB, uThick, uBase, uRange, uSee, uEyeSee, uRippleAge, uRippleAmp, uGlow, uVoid, uLight;
uniform vec4 uEye;
varying vec2 vUv;
${COMMON}
${PROBE_GLSL}

// One fold: mirror the point into the room, then turn the room inside out through a sphere.
// s keeps count of how much the folds have magnified, so a distance can be scaled back.
float map(vec3 p, out vec3 pf, out float trap) {
  // A touch rings the place: a shell of displacement spreading from where it landed.
  vec3 away = p - uRipple;
  float far = length(away);
  p += away / (far + 1e-4) * sin(far * 10.0 - uRippleAge * 8.0) * uRippleAmp * exp(-far * 0.7 - uRippleAge * 0.9);
  float s = 1.0;
  trap = 1e9;
  for (int i = 0; i < ${iterations}; i++) {
    p = uCell - abs(mod(p + uCell, 4.0 * uCell) - 2.0 * uCell);
    float r2 = dot(p, p);
    float k = uInv / max(r2, 1e-5);
    p *= k;
    s *= k;
    p.xz = rot(uTwistA) * p.xz;
    p.xy = rot(uTwistB) * p.xy;
    p += uOff;
    trap = min(trap, r2);
  }
  pf = p;
  return 0.32 * (abs(p.y) - uThick) / s;
}

float mapOnly(vec3 p) { vec3 a; float b; return map(p, a, b); }

float hashCell(vec3 c) { return fract(sin(dot(c, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }

void main() {
  vec2 uv = vUv;
  bool probing = uProbe > 0.5;
  float pixel = floor(gl_FragCoord.x);
  if (probing) {
    if (pixel > 1.5) { gl_FragColor = packDistance(mapOnly(uCamPos)); return; }
    uv = pixel < 0.5 ? uProbePointer : vec2(0.5);
  }
  vec3 rd = normalize(uCam * vec3((uv - 0.5) * vec2(uAspect, 1.0) * 2.0, uFocal));
  float range = uRange;   // how far it is worth looking from here
  float t = 0.0;
  float used = 0.0;
  bool hit = false;
  vec3 pf;
  float trap = 1.0;
  for (int i = 0; i < ${steps}; i++) {
    float d = map(uCamPos + rd * t, pf, trap);
    if (d < t * 0.0011 + 1e-6) { hit = true; break; }
    t += d;
    used += 1.0;
    if (t > range * 3.0) break;
  }
  if (probing) { gl_FragColor = packDistance(hit ? t : ${PROBE_FAR}.0); return; }

  // The air between things is the solid block of paintings, thinned to a mist.
  vec3 mist = textureLod(uVol, (uCamPos + rd * min(t, range) * 0.5) * 0.11 + vec3(0.0, 0.0, uTime * 0.01), 2.0).rgb;
  vec3 fog = mix(mix(uDeep * 0.55 + mist * 0.14, vec3(0.0), uVoid), vec3(1.0), uLight * 0.7);
  float haze = 1.0 - exp(-t / range * 1.6);
  vec3 col = fog;
  vec3 lines = vec3(0.0);
  vec3 heat = hueShift(vec3(1.0, 0.25, 0.1), used / ${steps}.0 * 0.9 + uTime * 0.02) * (0.25 + used / ${steps}.0);

  // The paintings' level of detail, worked out here, where every pixel of a quad still runs:
  // the samples below are inside the hit branch, where derivatives are not defined. The walls'
  // comes from how wide a pixel is at the distance hit; the bubbles' from how fast the folded
  // point moves across the screen.
  float size = float(textureSize(uColor, 0).x);
  float pixelWide = t * 2.0 * abs(dFdy(uv.y)) / uFocal;
  float lodWall = log2(max(pixelWide / (2.0 * dot(uCell, vec3(1.0 / 3.0))) * size, 1.0));
  vec2 fineAt = pf.xz * 0.5 + 0.5;
  float lodFine = log2(max(max(length(dFdx(fineAt)), length(dFdy(fineAt))) * size, 1.0));

  if (hit) {
    vec3 P = uCamPos + rd * t;
    float e = max(t * 0.0012, 2e-6);
    vec2 h = vec2(1.0, -1.0);
    vec3 N = normalize(h.xyy * mapOnly(P + h.xyy * e) + h.yyx * mapOnly(P + h.yyx * e) + h.yxy * mapOnly(P + h.yxy * e) + h.xxx * mapOnly(P + h.xxx * e));

    // The painting for this room, laid flat on each of the three ways a surface can face.
    vec3 room = floor((P + uCell) / (2.0 * uCell));
    float layer = floor(mod(uBase + hashCell(room) * 53.0, ${N_COLOR}.0));
    // q runs on past 0..1 from room to room, and the colour stack is sampled with mirrored
    // repeat (art.ts, finish()): each room's painting is its neighbour's in a mirror, so the
    // pictures meet without a seam where the rooms do. fract(q) would cut them at every wall.
    vec3 q = P / (2.0 * uCell) + 0.5;
    vec3 w = pow(abs(N), vec3(7.0));
    w /= w.x + w.y + w.z;
    vec3 art = textureLod(uColor, vec3(q.zy, layer), lodWall).rgb * w.x
             + textureLod(uColor, vec3(q.xz, mod(layer + 17.0, ${N_COLOR}.0)), lodWall).rgb * w.y
             + textureLod(uColor, vec3(q.xy, mod(layer + 41.0, ${N_COLOR}.0)), lodWall).rgb * w.z;
    // The same idea in folded space: the painting repeats on every bubble at every size.
    // pf is the point in folded space, mostly within -1..1; past that it mirrors as q does.
    vec3 fine = textureLod(uColor, vec3(fineAt, mod(layer + 7.0, ${N_COLOR}.0)), lodFine).rgb;
    float close = (1.0 - smoothstep(range * 0.05, range * 0.5, t));
    art = mix(art, art * (0.35 + 1.5 * fine), 0.45 * close + 0.2);

    float occlusion = clamp(0.25 + 0.9 * pow(clamp(trap, 0.0, 1.0), 0.35), 0.0, 1.0) * (1.0 - 0.6 * used / ${steps}.0);
    float lamp = max(dot(N, -rd), 0.0);
    float sky = 0.5 + 0.5 * N.y;
    float rim = pow(1.0 - lamp, 3.0);
    col = art * (0.25 + 0.75 * lamp + 0.35 * sky) * occlusion;
    col += mix(uTintA, uTintB, 0.5 + 0.5 * sin(trap * 9.0 + uTime * 0.4)) * (rim * 0.5 + uGlow * (0.15 + rim));
    col = mix(vec3(luma(col)), col, 1.25);
    col = mix(col, vec3(1.0) - col, uVoid * 0.85);

    // Seen as lines: only contours of depth and the edges of things, like the ink drawings.
    float band = abs(fract(log(t + 1e-4) * 6.0 + trap * 2.0) - 0.5);
    lines = ((1.0 - smoothstep(0.0, 0.08, band)) + pow(rim, 2.0) * 1.5) * mix(vec3(0.96, 0.94, 0.9), uTintA, 0.35);
    heat += vec3(0.6, 0.2, 1.0) * pow(clamp(trap, 0.0, 1.0), 0.5) * 0.5;
    col = mix(col, fog, haze);
    lines *= 1.0 - haze;
  }

  // Which way of seeing: everywhere by the Tab key, and inside the eye wherever it has opened.
  vec2 d2 = (vUv - uEye.xy) * vec2(uAspect, 1.0);
  float inEye = (1.0 - smoothstep(uEye.z * 0.82, uEye.z, length(d2))) * step(0.001, uEye.z);
  float see = mix(uSee, uEyeSee, inEye);
  vec3 seen = col * max(0.0, 1.0 - abs(see)) + lines * max(0.0, 1.0 - abs(see - 1.0)) + heat * max(0.0, 1.0 - abs(see - 2.0));
  if (see > 2.0) seen = mix(heat, col, see - 2.0);
  gl_FragColor = vec4(seen, 1.0);
}
`;

/** Places in the space of folds that are worth being in: room size, sphere, twists, offset, wall. */
const CHAMBERS = [
  { cell: [1, 1, 1], inv: 1.12, a: 0, b: 0, off: [0, 0, 0], thick: 0.0 },
  { cell: [1, 1.15, 0.9], inv: 1.28, a: 0.22, b: 0, off: [0.08, 0, 0], thick: 0.02 },
  { cell: [1.2, 0.85, 1], inv: 1.05, a: 0, b: 0.3, off: [0, 0.12, 0], thick: 0.0 },
  { cell: [0.95, 1, 1.25], inv: 1.4, a: -0.35, b: 0.12, off: [0.1, -0.06, 0.05], thick: 0.04 },
  { cell: [1.1, 1.1, 1.1], inv: 0.95, a: 0.6, b: -0.2, off: [-0.05, 0.05, 0.1], thick: 0.0 },
];

export function Fold() {
  const gl = useThree((s) => s.gl);
  const flight = useMemo(() => {
    const f = new Flight();
    f.pos.set(0.55, 0.42, -0.2);
    return f;
  }, []);
  const probe = useMemo(() => new RayProbe(), []);
  useEffect(() => () => probe.dispose(), [probe]);
  const run = useRef({ chamber: 0, cell: new Vector3(1, 1, 1), inv: 1.12, a: 0, b: 0, off: new Vector3(), thick: 0, room: 0.2, range: 8, base: 0, shiftIn: 0, paletteIn: 0, twist: 0 });

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: FRAG(S.mobile ? 80 : 96, S.mobile ? 7 : 8),
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uColor: { value: bank.color },
          uVol: { value: bank.volume },
          uCamPos: { value: flight.pos },
          uCam: { value: new Matrix3() },
          uFocal: { value: 1.25 },
          uAspect: { value: 1 },
          uTime: { value: 0 },
          uCell: { value: new Vector3(1, 1, 1) },
          uInv: { value: 1.12 },
          uTwistA: { value: 0 },
          uTwistB: { value: 0 },
          uOff: { value: new Vector3() },
          uThick: { value: 0 },
          uBase: { value: 0 },
          uRange: { value: 8 },
          uSee: { value: 0 },
          uEyeSee: { value: 1 },
          uEye: { value: new Vector4(0.5, 0.5, 0, 0) },
          uRipple: { value: new Vector3() },
          uRippleAge: { value: 99 },
          uRippleAmp: { value: 0 },
          uGlow: { value: 0 },
          uVoid: { value: 0 },
          uLight: { value: 0 },
          uDeep: { value: new Color("#1a0b3a") },
          uTintA: { value: new Color("#ffd23f") },
          uTintB: { value: new Color("#3ddcff") },
          uProbe: { value: 0 },
          uProbePointer: { value: new Vector2(0.5, 0.5) },
        },
      }),
    [flight],
  );
  useEffect(() => () => material.dispose(), [material]);

  useEffect(() => {
    const r = run.current;
    r.chamber = Math.floor(godel.pick(31) * CHAMBERS.length);
    r.base = Math.floor(godel.pick(32) * N_COLOR);
    // Another chamber of the fold, and out through the sphere: near things become far ones.
    const shift = () => {
      if (r.shiftIn > 0) return;
      r.shiftIn = 1.2;
      r.chamber = (r.chamber + 1 + Math.floor(Math.random() * (CHAMBERS.length - 1))) % CHAMBERS.length;
      r.base = Math.floor(Math.random() * N_COLOR);
      // The middle of the nearest sphere: they sit two room-widths apart.
      const span = r.cell.clone().multiplyScalar(2);
      const c = flight.pos.clone().divide(span).round().multiply(span);
      const rel = flight.pos.clone().sub(c);
      const d2 = Math.max(rel.lengthSq(), 0.02);
      flight.pos.copy(c).addScaledVector(rel, clamp(r.inv / d2, 0.3, 3));
      S.pulse = 1;
    };
    const offShift = on("shift", shift);
    const offTap = on("tap", () => {
      // The touch lands in the world: the ring starts there.
      const u = material.uniforms;
      // A touch that meets nothing (no answer yet, or the miss the probe reports as far) starts no ring.
      if (!probe.touched) return;
      const reach = Math.min(probe.pointer, 20);
      const dir = new Vector3(S.pointer.x * S.aspect, S.pointer.y, u.uFocal.value).applyMatrix3(u.uCam.value as Matrix3).normalize();
      (u.uRipple.value as Vector3).copy(flight.pos).addScaledVector(dir, reach);
      u.uRippleAge.value = 0;
    });
    return () => {
      offShift();
      offTap();
    };
  }, [flight, material, probe]);

  useFrame(() => {
    const r = run.current;
    const u = material.uniforms;
    const dt = S.dt;
    const want = CHAMBERS[r.chamber];
    const sp = S.spell;

    // The fold drifts toward its chamber; letters, sound and touch lean on it.
    const slow = 0.7;
    r.cell.x = damp(r.cell.x, want.cell[0] + sp[0] * 0.3, slow, dt);
    r.cell.y = damp(r.cell.y, want.cell[1] + sp[1] * 0.3, slow, dt);
    r.cell.z = damp(r.cell.z, want.cell[2] + sp[4] * 0.3, slow, dt);
    r.inv = damp(r.inv, want.inv + sp[2] * 0.3 + S.el[0] * 0.18 + S.bass * 0.2 + Math.sin(S.t * 0.11) * 0.03, 0.4, dt);
    r.twist += (S.swirl * 0.9 + S.el[3] * 0.6) * dt;
    r.a = damp(r.a, want.a + sp[3] * 0.7 + r.twist + S.mid * 0.3, slow, dt);
    r.b = damp(r.b, want.b + sp[5] * 0.7, slow, dt);
    r.off.x = damp(r.off.x, want.off[0] + sp[6] * 0.25, slow, dt);
    r.off.y = damp(r.off.y, want.off[1], slow, dt);
    r.off.z = damp(r.off.z, want.off[2], slow, dt);
    r.thick = damp(r.thick, want.thick + S.el[1] * 0.12 + Math.max(0, sp[7]) * 0.12, 0.4, dt);
    (u.uCell.value as Vector3).copy(r.cell);
    u.uInv.value = r.inv;
    u.uTwistA.value = r.a;
    u.uTwistB.value = r.b;
    (u.uOff.value as Vector3).copy(r.off);
    u.uThick.value = r.thick;
    u.uBase.value = r.base;

    // Fly. Room to move is whatever the world says is nearest.
    if (probe.ready) r.room = damp(r.room, clamp(probe.here, 0.0004, 0.6), 0.12, dt);
    const pushing = flight.update(dt, Math.max(r.room, 0.0006) * 4, probe.ahead);
    (u.uCam.value as Matrix3).copy(flight.basis);
    // Look as far as there is something to see: by the room here, or by what lies ahead.
    r.range = damp(r.range, clamp(Math.max(r.room * 70, Math.min(probe.ahead, 30) * 2.5), 0.6, 40), 0.4, dt);
    u.uRange.value = r.range;
    r.shiftIn = Math.max(0, r.shiftIn - dt);
    // Walls are doors: keep pushing into one and you come out somewhere else.
    if (pushing > 0.2 && probe.ready && probe.ahead < r.room * 2 && r.room < 0.004) askShift("wall");
    if (S.shake > 0.9) askShift("shake");

    u.uAspect.value = S.aspect;
    u.uTime.value = S.t;
    u.uSee.value = S.see;
    u.uEyeSee.value = (S.seeMode + 1) % 3;
    (u.uEye.value as Vector4).set(S.eyeAt.x, S.eyeAt.y, S.eye * 0.75, 0);
    u.uRippleAge.value += dt;
    u.uRippleAmp.value = (0.02 + S.el[2] * 0.05) * r.room * 6;
    u.uGlow.value = S.pulse * 0.5 + S.treble + S.beat * 0.6 + S.el[0] * 0.5;
    u.uVoid.value = S.el[4];
    u.uLight.value = S.el[5];
    (u.uProbePointer.value as Vector2).set(S.pointer.x * 0.5 + 0.5, S.pointer.y * 0.5 + 0.5);

    r.paletteIn -= dt;
    if (r.paletteIn < 0) {
      r.paletteIn = 4;
      setPalette(wrapColor(r.base + Math.floor(flight.pos.x * 0.5) * 7));
      (u.uTintA.value as Color).set(S.palette[0]);
      (u.uTintB.value as Color).set(S.palette[1] ?? S.palette[0]);
      // The far distance is the strongest colour on show, taken right down.
      (u.uDeep.value as Color).set(S.palette[0] ?? "#7b2dff").multiplyScalar(0.3);
    }
    probe.ask(gl, material);
  });

  return <FullscreenTriangle material={material} />;
}
