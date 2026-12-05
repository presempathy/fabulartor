// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The Fourth. The bodies here have four directions to them, and a screen can only hold three,
// so what you see of each is one slice: where it happens to cross our space. They are Julia
// sets over the quaternions (square a four-part number, add a constant, repeat; the body is
// every starting point that never runs away). Turn the slice through the fourth direction and
// a body does not move, it changes: bulges come from nowhere, holes close, two things turn
// out to have been one. Nothing is changing shape. You are seeing another side.
// The paintings are laid on each body the way a dip film takes to a form; the fourth
// direction is read off as depth in the solid block of paintings, so a turn through it also
// moves through the work.
//   pointer: steer     wheel / pinch / arrows: fly     circle the pointer: turn through the fourth
//   tap a body: it rings, and takes another painting    space, or flying into one: a quarter turn
//   letters: the four parts of the constant, two more turns, the slice, the spacing
//   tab: lines, then heat (heat is the fourth coordinate itself, shown as colour)
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Color, Matrix3, Matrix4, ShaderMaterial, Vector2, Vector3, Vector4 } from "three";
import { bank } from "../art";
import { Flight } from "../fly";
import { COMMON, FULLSCREEN_VERT, glsl } from "../glsl";
import { godel } from "../godel";
import { PROBE_FAR, PROBE_GLSL, RayProbe } from "../probe";
import { nextPiece, setPalette, Slot } from "../slots";
import { askShift, clamp, damp, on, S, slotOf } from "../state";
import { FullscreenTriangle } from "./parts";

const FRAG = (steps: number, iterations: number) => glsl`
precision highp sampler3D;
uniform sampler3D uVol;
uniform sampler2D uH0, uH1, uH2, uH3;
uniform vec4 uHA, uC, uEye;
uniform mat4 uTurn;
uniform mat3 uCam;
uniform vec3 uCamPos, uTintA, uTintB, uRipple, uDeep;
uniform float uFocal, uAspect, uTime, uSlice, uGrid, uSee, uEyeSee, uRippleAge, uRippleAmp, uGlow, uVoid, uLight, uStretch;
varying vec2 vUv;
${COMMON}
${PROBE_GLSL}

float hashCell(vec3 c) { return fract(sin(dot(c, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }

// Which of the four paintings the body in cell id wears. Integer arithmetic, so the tap handler
// (slotOf in state.ts) gets the same answer bit for bit: a float hash of sin() is
// computed differently on the graphics card and in JavaScript.
int slotOf(vec3 id) {
  uvec3 u = uvec3(ivec3(id));
  uint h = (u.x * 73856093u) ^ (u.y * 19349663u) ^ (u.z * 83492791u);
  h ^= h >> 13u;
  h *= 1540483477u;
  h ^= h >> 15u;
  return int(h & 3u);
}

// The body in the cell round q. Returns how far its surface is; w4 is where the point sits
// in the fourth direction once the slice has been turned.
float body(vec3 q, vec3 id, out float w4) {
  vec3 away = q + id * uGrid - uRipple;
  float far = length(away);
  q += away / (far + 1e-4) * sin(far * 9.0 - uRippleAge * 8.0) * uRippleAmp * exp(-far * 0.5 - uRippleAge * 0.9);
  vec4 z = uTurn * vec4(q, uSlice);
  w4 = z.w;
  // Each cell has its own constant, a little off the shared one: no two bodies are the same.
  vec4 c = uC + (vec4(hashCell(id), hashCell(id + 7.1), hashCell(id + 13.7), hashCell(id + 23.3)) - 0.5) * 0.22;
  float m2 = dot(z, z);
  float d2 = 1.0;
  for (int i = 0; i < ${iterations}; i++) {
    d2 *= 4.0 * m2;
    z = vec4(z.x * z.x - dot(z.yzw, z.yzw), 2.0 * z.x * z.yzw) + c;
    m2 = dot(z, z);
    if (m2 > 256.0) break;
  }
  return 0.25 * sqrt(m2 / d2) * log(m2);
}

float cellOf(vec3 p, out vec3 q, out vec3 id) {
  id = floor(p / uGrid + 0.5);
  q = p - id * uGrid;
  float w;
  return body(q, id, w);
}

float mapOnly(vec3 p) { vec3 q, id; return cellOf(p, q, id); }

vec2 sheet(vec2 q, float aspect) {
  vec2 uv = q * (aspect > 1.0 ? vec2(1.0 / aspect, 1.0) : vec2(1.0, aspect)) * 0.5 + 0.5;
  return 1.0 - abs(1.0 - mod(uv, 2.0));
}

void main() {
  vec2 uv = vUv;
  bool probing = uProbe > 0.5;
  float pixel = floor(gl_FragCoord.x);
  if (probing) {
    if (pixel > 1.5) { gl_FragColor = packDistance(max(mapOnly(uCamPos), 0.0)); return; }
    uv = pixel < 0.5 ? uProbePointer : vec2(0.5);
  }
  vec3 rd = normalize(uCam * vec3((uv - 0.5) * vec2(uAspect, 1.0) * 2.0, uFocal));
  float t = 0.0, used = 0.0;
  bool hit = false;
  vec3 q, id;
  float far = uGrid * 5.5;
  for (int i = 0; i < ${steps}; i++) {
    vec3 p = uCamPos + rd * t;
    float d = cellOf(p, q, id);
    if (d < 0.0012 * (1.0 + t)) { hit = true; break; }
    // Never step past the edge of this cell: the next one holds a body of its own.
    vec3 along = mix(rd, vec3(1e-4), step(abs(rd), vec3(1e-4)));
    vec3 toEdge = (sign(along) * uGrid * 0.5 - q) / along;
    t += min(d, min(toEdge.x, min(toEdge.y, toEdge.z)) + 0.02);
    used += 1.0;
    if (t > far) break;
  }
  if (probing) { gl_FragColor = packDistance(hit ? t : ${PROBE_FAR}.0); return; }

  vec3 mist = textureLod(uVol, rd * 0.4 + vec3(0.0, uTime * 0.008, uSlice * 0.3), 2.0).rgb;
  vec3 fog = mix(mix(uDeep * 0.55 + mist * mist * 0.3, vec3(0.0), uVoid), vec3(1.0), uLight * 0.7);
  vec3 col = fog;
  vec3 lines = vec3(0.0);
  vec3 heat = fog * 0.3;

  if (hit) {
    vec3 P = uCamPos + rd * t;
    float e = max(t * 0.0015, 0.0006);
    vec2 h = vec2(1.0, -1.0);
    vec3 N = normalize(h.xyy * mapOnly(P + h.xyy * e) + h.yyx * mapOnly(P + h.yyx * e) + h.yxy * mapOnly(P + h.yxy * e) + h.xxx * mapOnly(P + h.xxx * e));
    float w4;
    body(q, id, w4);

    // The coat, laid the way a dip film lands: flat on what faces up, drawn in and slid down the sides.
    float steep = length(N.xz);
    vec2 f = q.xz + N.xz / max(steep, 1e-3) * max(0.0, 1.5 - q.y) * uStretch * smoothstep(0.0, 0.5, steep);
    f = f * 0.36 + id.xz * 0.37 + w4 * 0.25;
    vec2 gx = dFdx(f), gy = dFdy(f);
    float pick = float(slotOf(id));
    vec3 art;
    if (pick < 0.5) { vec2 k = uHA.x > 1.0 ? vec2(0.5 / uHA.x, 0.5) : vec2(0.5, 0.5 * uHA.x); art = textureGrad(uH0, sheet(f, uHA.x), gx * k, gy * k).rgb; }
    else if (pick < 1.5) { vec2 k = uHA.y > 1.0 ? vec2(0.5 / uHA.y, 0.5) : vec2(0.5, 0.5 * uHA.y); art = textureGrad(uH1, sheet(f, uHA.y), gx * k, gy * k).rgb; }
    else if (pick < 2.5) { vec2 k = uHA.z > 1.0 ? vec2(0.5 / uHA.z, 0.5) : vec2(0.5, 0.5 * uHA.z); art = textureGrad(uH2, sheet(f, uHA.z), gx * k, gy * k).rgb; }
    else { vec2 k = uHA.w > 1.0 ? vec2(0.5 / uHA.w, 0.5) : vec2(0.5, 0.5 * uHA.w); art = textureGrad(uH3, sheet(f, uHA.w), gx * k, gy * k).rgb; }
    // The fourth direction, read as depth in the block of paintings, shows through a little.
    art = mix(art, texture(uVol, vec3(f * 0.6, w4 * 0.35 + uTime * 0.003)).rgb, 0.22);

    vec3 light = normalize(vec3(0.4, 0.8, 0.3));
    float diff = max(dot(N, light), 0.0);
    float lamp = max(dot(N, -rd), 0.0);
    float rim = pow(1.0 - lamp, 3.0);
    float occlusion = 1.0 - 0.55 * used / ${steps}.0;
    col = art * (0.3 + 0.55 * diff + 0.45 * lamp) * occlusion;
    col += vec3(1.0) * pow(max(dot(N, normalize(light - rd)), 0.0), 50.0) * 0.5;
    col += mix(uTintA, uTintB, 0.5 + 0.5 * sin(w4 * 5.0 + uTime * 0.4)) * (rim * 0.6 + uGlow * (0.2 + rim));
    col = mix(col, vec3(1.0) - col, uVoid * 0.85);

    float band = abs(fract(w4 * 7.0) - 0.5);
    lines = ((1.0 - smoothstep(0.0, 0.07, band)) + pow(rim, 2.0) * 1.5) * mix(vec3(0.96, 0.94, 0.9), uTintA, 0.35);
    // Heat here is the fourth coordinate itself: the part of each body you cannot otherwise see.
    heat = hueShift(vec3(1.0, 0.25, 0.1), w4 * 0.6 + 0.5) * (0.35 + 0.65 * lamp);
    float haze = smoothstep(far * 0.35, far, t);
    col = mix(col, fog, haze);
    lines *= 1.0 - haze;
    heat = mix(heat, fog * 0.3, haze);
  }

  vec2 d2 = (vUv - uEye.xy) * vec2(uAspect, 1.0);
  float inEye = (1.0 - smoothstep(uEye.z * 0.82, uEye.z, length(d2))) * step(0.001, uEye.z);
  float see = mix(uSee, uEyeSee, inEye);
  vec3 seen = col * max(0.0, 1.0 - abs(see)) + lines * max(0.0, 1.0 - abs(see - 1.0)) + heat * max(0.0, 1.0 - abs(see - 2.0));
  if (see > 2.0) seen = mix(heat, col, see - 2.0);
  gl_FragColor = vec4(seen, 1.0);
}
`;

/** Constants that give bodies worth looking at. */
const CONSTANTS = [
  [-0.2, 0.6, 0.2, 0.2],
  [-0.291, -0.399, 0.339, 0.437],
  [-0.2, 0.4, -0.4, -0.4],
  [-0.213, -0.041, -0.563, -0.56],
  [-0.162, 0.163, 0.56, -0.599],
  [-0.445, 0.339, -0.0889, -0.562],
  [0.185, 0.478, 0.125, -0.392],
  [-0.45, -0.447, 0.181, 0.306],
  [-0.137, -0.63, -0.475, -0.046],
];

const plane = new Matrix4();

/** A turn in the plane of two of the four axes. */
function turnIn(out: Matrix4, a: number, b: number, angle: number): void {
  plane.identity();
  const e = plane.elements;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  e[a * 4 + a] = c;
  e[b * 4 + b] = c;
  e[b * 4 + a] = -s;
  e[a * 4 + b] = s;
  out.multiply(plane);
}

export function Fourth() {
  const gl = useThree((s) => s.gl);
  const flight = useMemo(() => {
    const f = new Flight();
    f.pos.set(2.4, 0.6, -2.4);
    f.cruise = 0.2;
    f.top = 1.6;
    return f;
  }, []);
  const probe = useMemo(() => new RayProbe(), []);
  useEffect(() => () => probe.dispose(), [probe]);
  const slots = useMemo(() => Array.from({ length: 4 }, () => new Slot(nextPiece())), []);
  const run = useRef({ which: 0, c: new Vector4(-0.2, 0.6, 0.2, 0.2), xw: 0, yw: 0, zw: 0, quarter: 0, quarterPlane: 0, slice: 0, room: 1, shiftIn: 0, paletteIn: 0 });

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: FRAG(S.mobile ? 60 : 100, S.mobile ? 8 : 10),
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uVol: { value: bank.volume },
          uH0: slots[0].uniform,
          uH1: slots[1].uniform,
          uH2: slots[2].uniform,
          uH3: slots[3].uniform,
          uHA: { value: new Vector4(1, 1, 1, 1) },
          uC: { value: new Vector4(-0.2, 0.6, 0.2, 0.2) },
          uTurn: { value: new Matrix4() },
          uCam: { value: new Matrix3() },
          uCamPos: { value: flight.pos },
          uFocal: { value: 1.2 },
          uAspect: { value: 1 },
          uTime: { value: 0 },
          uSlice: { value: 0 },
          uGrid: { value: 4.8 },
          uStretch: { value: 0.45 },
          uSee: { value: 0 },
          uEyeSee: { value: 1 },
          uEye: { value: new Vector4(0.5, 0.5, 0, 0) },
          uRipple: { value: new Vector3(99, 99, 99) },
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
    [flight, slots],
  );
  useEffect(() => () => material.dispose(), [material]);

  useEffect(() => {
    const r = run.current;
    const u = material.uniforms;
    r.which = Math.floor(godel.pick(51) * CONSTANTS.length);
    // A quarter turn through the fourth direction, in one of its three planes.
    const offShift = on("shift", () => {
      if (r.shiftIn > 0) return;
      r.shiftIn = 1.4;
      r.quarter += Math.PI / 2;
      r.quarterPlane = Math.floor(Math.random() * 3);
      r.which = (r.which + 1 + Math.floor(Math.random() * (CONSTANTS.length - 1))) % CONSTANTS.length;
      S.pulse = 1;
    });
    const offTap = on("tap", () => {
      if (probe.pointer > PROBE_FAR - 1) return;
      // The touch lands on a body: it rings from there, and its kind take another painting.
      const dir = new Vector3(S.pointer.x * S.aspect, S.pointer.y, u.uFocal.value).applyMatrix3(u.uCam.value as Matrix3).normalize();
      const at = (u.uRipple.value as Vector3).copy(flight.pos).addScaledVector(dir, probe.pointer);
      u.uRippleAge.value = 0;
      const grid = u.uGrid.value as number;
      const id = at.clone().divideScalar(grid).addScalar(0.5).floor();
      slots[slotOf(id.x, id.y, id.z)].set(nextPiece());
    });
    return () => {
      offShift();
      offTap();
    };
  }, [flight, material, probe, slots]);

  const eased = useRef({ quarter: 0 });

  useFrame(() => {
    const r = run.current;
    const u = material.uniforms;
    const dt = S.dt;
    const sp = S.spell;
    const want = CONSTANTS[r.which];

    // The constant every body grows from: drifting toward its preset, leaned on by letters and sound.
    r.c.x = damp(r.c.x, want[0] + sp[0] * 0.25, 0.9, dt);
    r.c.y = damp(r.c.y, want[1] + sp[1] * 0.25 + Math.sin(S.t * 0.13) * 0.03, 0.9, dt);
    r.c.z = damp(r.c.z, want[2] + sp[2] * 0.25, 0.9, dt);
    r.c.w = damp(r.c.w, want[3] + sp[3] * 0.25 + S.bass * 0.15, 0.9, dt);
    (u.uC.value as Vector4).copy(r.c);

    // Turning through the fourth: circling the pointer, the air element, letters, and the slow drift.
    r.xw += (S.swirl * 1.6 + S.el[3] * 1.2 + 0.03) * dt;
    r.yw = damp(r.yw, sp[4] * 1.5 + Math.sin(S.t * 0.07) * 0.3, 0.6, dt);
    r.zw = damp(r.zw, sp[5] * 1.5 + S.gravity.x * 0.8, 0.6, dt);
    eased.current.quarter = damp(eased.current.quarter, r.quarter, 0.3, dt);
    const turn = (u.uTurn.value as Matrix4).identity();
    turnIn(turn, 0, 3, r.xw + (r.quarterPlane === 0 ? eased.current.quarter : 0));
    turnIn(turn, 1, 3, r.yw + (r.quarterPlane === 1 ? eased.current.quarter : 0));
    turnIn(turn, 2, 3, r.zw + (r.quarterPlane === 2 ? eased.current.quarter : 0));
    r.slice = damp(r.slice, sp[6] * 0.6 + (S.mic > 0.25 ? (S.pitch - 0.5) * 0.8 : 0) + S.el[0] * 0.2, 0.4, dt);
    u.uSlice.value = r.slice;
    u.uGrid.value = 4.8 + sp[7] * 1.2;
    u.uStretch.value = 0.45 + S.el[1] * 1.5;

    if (probe.ready) r.room = damp(r.room, clamp(probe.here, 0.02, 1.6), 0.15, dt);
    const pushing = flight.update(dt, r.room * 2.2, probe.ahead);
    (u.uCam.value as Matrix3).copy(flight.basis);
    r.shiftIn = Math.max(0, r.shiftIn - dt);
    if (pushing > 0.2 && probe.ready && probe.here < 0.03 && probe.ahead < 0.15) askShift("wall");
    if (S.shake > 0.9) askShift("shake");

    u.uAspect.value = S.aspect;
    u.uTime.value = S.t;
    u.uSee.value = S.see;
    u.uEyeSee.value = (S.seeMode + 1) % 3;
    (u.uEye.value as Vector4).set(S.eyeAt.x, S.eyeAt.y, S.eye * 0.75, 0);
    u.uRippleAge.value += dt;
    u.uRippleAmp.value = 0.05 + S.el[2] * 0.12;
    u.uGlow.value = S.pulse * 0.5 + S.treble + S.beat * 0.6 + S.el[0] * 0.5;
    u.uVoid.value = S.el[4];
    u.uLight.value = S.el[5];
    (u.uHA.value as Vector4).set(slots[0].aspect, slots[1].aspect, slots[2].aspect, slots[3].aspect);
    (u.uProbePointer.value as Vector2).set(S.pointer.x * 0.5 + 0.5, S.pointer.y * 0.5 + 0.5);

    r.paletteIn -= dt;
    if (r.paletteIn < 0) {
      r.paletteIn = 5;
      setPalette(slots[Math.floor(S.t / 5) % 4].piece);
      (u.uTintA.value as Color).set(S.palette[0]);
      (u.uTintB.value as Color).set(S.palette[1] ?? S.palette[0]);
      // The far distance is the strongest colour on show, taken right down.
      (u.uDeep.value as Color).set(S.palette[0] ?? "#7b2dff").multiplyScalar(0.3);
    }
    probe.ask(gl, material);
  });

  return <FullscreenTriangle material={material} />;
}
