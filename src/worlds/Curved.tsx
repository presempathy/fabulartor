// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The Curved. A space that is not flat, flown through from the inside.
//
// It is tiled with twelve-sided rooms (dodecahedra), every wall a painting with a round window
// cut in it. In ordinary space such rooms cannot fill space. Here they do, in two ways:
//   - hyperbolic space, where four rooms meet round every edge and every corner is a right
//     angle. There is more room the further you look: the rooms recede faster than they should.
//   - the 3-sphere, where three meet round every edge and there are exactly 120 rooms in the
//     whole universe. Fly straight and you come back; look far enough and things grow again.
// Light travels along the curved space's own straight lines, so what you see is what a person
// living in there would see. Each room is the mirror image of its neighbours, so touching one
// wall repaints that wall in every room there is.
//   pointer: steer    wheel / pinch / arrows: fly    circle the pointer: roll
//   tap a wall: a new painting on it, in every room   fly into a wall or press space: the
//   curvature flips between the two spaces            letters: windows, walls, fog, swirl ...
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Color, Matrix4, ShaderMaterial, Vector2, Vector3, Vector4 } from "three";
import { bank, N_INK, wrapInk } from "../art";
import { Pilot } from "../fly";
import { COMMON, FULLSCREEN_VERT, glsl } from "../glsl";
import { godel } from "../godel";
import { PROBE_GLSL, RayProbe } from "../probe";
import { nextPiece, setPalette, Slot } from "../slots";
import { askShift, clamp, damp, on, S } from "../state";
import { FullscreenTriangle } from "./parts";

const PHI = (1 + Math.sqrt(5)) / 2;
/** The six lines through the middles of opposite walls of a dodecahedron. */
const AXES = [
  [0, 1, PHI],
  [0, 1, -PHI],
  [1, PHI, 0],
  [1, -PHI, 0],
  [PHI, 0, 1],
  [-PHI, 0, 1],
].map(([x, y, z]) => new Vector3(x, y, z).normalize());
/** Two directions across each wall, for laying a painting on it. */
const ACROSS = AXES.map((axis) => {
  const a = new Vector3().crossVectors(axis, Math.abs(axis.z) < 0.9 ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0)).normalize();
  return [a, new Vector3().crossVectors(axis, a)];
});

/**
 * The two spaces. `sigma` is the sign that makes the difference (the w term of the dot product),
 * `inradius` how far a wall is from the middle of its room, `apothem` how far a wall's edge is
 * from the wall's middle, `faceR` the wall's size in the flat picture used to lay the painting.
 */
const SPACES = [
  { name: "hyperbolic", sigma: -1, inradius: Math.atanh(Math.pow(5, -0.25)), apothem: 0.6268, far: 7.5, fog: 0.4, step: 0.6, wall: 0.035, cruise: 0.22, top: 1.3 },
  { name: "spherical", sigma: 1, inradius: Math.PI / 10, apothem: 0.1888, far: 6.2, fog: 0.26, step: 0.22, wall: 0.012, cruise: 0.1, top: 0.55 },
].map((space) => {
  const hyper = space.sigma < 0;
  const c = hyper ? Math.cosh(space.inradius) : Math.cos(space.inradius);
  const s = hyper ? Math.sinh(space.inradius) : Math.sin(space.inradius);
  // A wall's corner, seen in the flat picture: the wall is a regular pentagon there.
  const faceR = ((s / c) * (1 / PHI)) / Math.cos(Math.PI / 5);
  return { ...space, c, s, faceR };
});

const FRAG = (steps: number) => glsl`
precision highp sampler2DArray;
precision highp sampler3D;
uniform sampler2DArray uInk;
uniform sampler3D uVol;
uniform sampler2D uH0, uH1, uH2, uH3, uH4, uH5;
uniform float uHA[6];
uniform mat4 uCam;
uniform vec3 uAx[6], uPa[6], uPb[6], uTintA, uTintB, uDeep;
uniform float uSigma, uC, uS, uFocal, uAspect, uTime, uWindow, uThick, uFaceR, uBase, uSym, uFog, uFar, uStep, uSwirl, uGlow, uVoid, uLight, uSee, uEyeSee, uWobble;
uniform vec4 uEye;
varying vec2 vUv;
${COMMON}
${PROBE_GLSL}

// The dot product of the space: plus on the last term for the sphere, minus for hyperbolic.
float form(vec4 a, vec4 b) { return dot(a.xyz, b.xyz) + uSigma * a.w * b.w; }
// Going a distance t along a straight line of the space turns position and direction by this.
vec2 turnBy(float t) { return uSigma < 0.0 ? vec2(cosh(t), sinh(t)) : vec2(cos(t), sin(t)); }
float arc(float h) { return uSigma < 0.0 ? asinh(h) : asin(clamp(h, -1.0, 1.0)); }

// The painting on the wall across axis k, cropped to fill the wall whatever its shape.
vec3 wallArt(int k, vec2 c, vec2 gx, vec2 gy) {
  float a = uHA[k];
  vec2 f = a > 1.0 ? vec2(0.5 / a, 0.5) : vec2(0.5, 0.5 * a);
  vec2 uv = 0.5 + c * f;
  gx *= f;
  gy *= f;
  if (k == 0) return textureGrad(uH0, uv, gx, gy).rgb;
  if (k == 1) return textureGrad(uH1, uv, gx, gy).rgb;
  if (k == 2) return textureGrad(uH2, uv, gx, gy).rgb;
  if (k == 3) return textureGrad(uH3, uv, gx, gy).rgb;
  if (k == 4) return textureGrad(uH4, uv, gx, gy).rgb;
  return textureGrad(uH5, uv, gx, gy).rgb;
}

// How far the nearest wall is. A wall is a thin slab with a round window through its middle.
float room(vec4 x, out float face, out float rim) {
  float best = 1e9;
  for (int k = 0; k < 6; k++) {
    float a = dot(x.xyz, uAx[k]);
    float toWall = -arc(uC * abs(a) - uS * x.w) - uThick;
    float fromAxis = arc(sqrt(max(dot(x.xyz, x.xyz) - a * a, 0.0)));
    float inWindow = uWindow - fromAxis;
    float d = max(toWall, inWindow);
    if (d < best) {
      best = d;
      face = float(k) * 2.0 + (a < 0.0 ? 1.0 : 0.0);
      rim = toWall > inWindow ? 0.0 : 1.0;
    }
  }
  return best;
}

void main() {
  vec2 uv = vUv;
  bool probing = uProbe > 0.5;
  float pixel = floor(gl_FragCoord.x);
  float face = 0.0, rim = 0.0;
  vec4 x = uCam[3];
  if (probing) {
    if (pixel > 1.5) { gl_FragColor = packDistance(max(room(x, face, rim), 0.0)); return; }
    uv = pixel < 0.5 ? uProbePointer : vec2(0.5);
  }
  vec3 rd = normalize(vec3((uv - 0.5) * vec2(uAspect, 1.0) * 2.0, uFocal));
  vec4 v = uCam[0] * rd.x + uCam[1] * rd.y + uCam[2] * rd.z;
  float t = 0.0, used = 0.0, rooms = 0.0;
  bool hit = false;
  for (int i = 0; i < ${steps}; i++) {
    // Past a wall? Then we are in the next room, which is this room in a mirror.
    for (int k = 0; k < 6; k++) {
      float a = dot(x.xyz, uAx[k]);
      float h = uC * abs(a) - uS * x.w;
      if (h > 0.0) {
        vec4 n = vec4(uC * (a < 0.0 ? -1.0 : 1.0) * uAx[k], -uSigma * uS);
        x -= 2.0 * h * n;
        v -= 2.0 * form(v, n) * n;
        rooms += 1.0;
      }
    }
    float d = room(x, face, rim);
    if (d < 0.0012 * (1.0 + t * 2.0)) { hit = true; break; }
    vec2 cs = turnBy(min(d, uStep));
    vec4 nx = cs.x * x + cs.y * v;
    v = cs.x * v - uSigma * cs.y * x;
    x = nx;
    // Keep the point in the space and the direction along it: rounding drifts.
    x /= sqrt(abs(form(x, x)));
    v -= form(v, x) / form(x, x) * x;
    v /= sqrt(max(form(v, v), 1e-9));
    t += min(d, uStep);
    used += 1.0;
    if (t > uFar) break;
  }
  if (probing) {
    gl_FragColor = packDistance(pixel < 0.5 ? (hit ? face + rim * 16.0 + 0.5 : 63.0) : (hit ? t : 63.0));
    return;
  }

  vec3 mist = textureLod(uVol, rd * 0.35 + vec3(uTime * 0.006, 0.0, uTime * 0.01), 2.5).rgb;
  vec3 fog = mix(mix(uDeep * 0.5 + mist * 0.12, vec3(0.0), uVoid), vec3(1.0), uLight * 0.7);
  vec3 col = fog;
  vec3 lines = vec3(0.0);
  // Seen as heat: every room further away is another colour, which shows how the rooms are stacked.
  vec3 heat = hueShift(vec3(1.0, 0.2, 0.15), rooms * 0.13 + uTime * 0.02) * (0.35 + 0.65 * exp(-t * 0.25));

  // Where on its wall and on its window's tube each pixel lands, and how fast that changes
  // across the screen, worked out for every pixel before any branch that differs from pixel to
  // pixel: a derivative is defined only where the four pixels of a quad take the same path.
  // face starts at 0, so k names one of the six walls even where nothing was hit.
  int k = int(face) / 2;
  float side = mod(face, 2.0) < 0.5 ? 1.0 : -1.0;
  float a = dot(x.xyz, uAx[k]);
  // The painting, laid flat on the wall in the picture where the space's lines are straight.
  vec3 flat3 = x.xyz / (abs(x.w) > 1e-6 ? x.w : 1e-6);
  vec2 c = vec2(dot(flat3, uPa[k]), dot(flat3, uPb[k])) / uFaceR;
  float r = length(c);
  c = rot(uSwirl * (1.0 - r) + uWobble * sin(r * 14.0 - uTime * 3.0) * 0.15) * c;
  if (uSym > 0.5) {
    float ang = atan(c.y, c.x);
    float seg = TAU / 5.0;
    ang = abs(mod(ang, seg) - seg * 0.5);
    c = r * vec2(cos(ang), sin(ang));
  }
  // Opposite walls are a pair: one is the other in a mirror.
  c.x *= side;
  vec2 cdx = dFdx(c), cdy = dFdy(c);
  // The inside of a window: a short tube with an ink drawing wound round it.
  vec2 tube = vec2(atan(dot(x.xyz, uPb[k]), dot(x.xyz, uPa[k])) / TAU * 3.0, 0.5 + 0.5 * arc(uC * abs(a) - uS * x.w) / max(uThick, 1e-4));
  vec2 tdx = dFdx(tube), tdy = dFdy(tube);

  if (hit) {
    float fromAxis = arc(sqrt(max(dot(x.xyz, x.xyz) - a * a, 0.0)));
    vec3 tint = mix(uTintA, uTintB, 0.5 + 0.5 * sin(face * 1.7 + uTime * 0.3));
    if (rim < 0.5) {
      vec3 art = wallArt(uSym > 0.5 ? 0 : k, c, cdx, cdy);
      // Each room further off is turned a little round the colour wheel, so depth shows.
      art = hueShift(art, rooms * 0.045);
      float facing = abs(dot(v.xyz, uC * side * uAx[k]) - uS * v.w);
      col = art * (0.5 + 0.65 * facing);
      col += tint * (1.0 - smoothstep(0.0, 0.06, fromAxis - uWindow)) * (0.7 + uGlow);
    } else {
      float ink = textureGrad(uInk, vec3(tube, mod(face * 5.0 + uBase, ${N_INK}.0)), tdx, tdy).r;
      col = tint * (0.3 + 1.6 * ink + uGlow);
    }
    col = mix(col, vec3(1.0) - col, uVoid * 0.85);
    float band = abs(fract(t * 3.0) - 0.5);
    float inkLine = rim > 0.5 ? luma(col) * 0.6 : (1.0 - smoothstep(0.0, 0.03, abs(fromAxis - uWindow))) * 2.0;
    lines = ((1.0 - smoothstep(0.0, 0.07, band)) * (1.0 - rim) + inkLine) * mix(vec3(0.96, 0.94, 0.9), tint, 0.4);
    float haze = 1.0 - exp(-t * uFog);
    col = mix(col, fog, haze);
    lines *= 1.0 - haze;
  }

  vec2 d2 = (vUv - uEye.xy) * vec2(uAspect, 1.0);
  float inEye = (1.0 - smoothstep(uEye.z * 0.82, uEye.z, length(d2))) * step(0.001, uEye.z);
  float see = mix(uSee, uEyeSee, inEye);
  vec3 seen = col * max(0.0, 1.0 - abs(see)) + lines * max(0.0, 1.0 - abs(see - 1.0)) + heat * max(0.0, 1.0 - abs(see - 2.0));
  if (see > 2.0) seen = mix(heat, col, see - 2.0);
  gl_FragColor = vec4(seen, 1.0);
}
`;

type V4 = [number, number, number, number];

/** Where the visitor is and which way they face, as four vectors of the space's own geometry. */
class Rig {
  sigma = -1;
  c = 1;
  s = 0;
  right: V4 = [1, 0, 0, 0];
  up: V4 = [0, 1, 0, 0];
  forward: V4 = [0, 0, 1, 0];
  pos: V4 = [0, 0, 0, 1];
  readonly matrix = new Matrix4();

  private form(a: V4, b: V4): number {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + this.sigma * a[3] * b[3];
  }

  /** Enter one of the spaces at the middle of a room, keeping the way you were facing. */
  enter(space: (typeof SPACES)[number]): void {
    this.sigma = space.sigma;
    this.c = space.c;
    this.s = space.s;
    this.pos = [0, 0, 0, 1];
    for (const v of [this.right, this.up, this.forward]) v[3] = 0;
    this.tidy();
  }

  /** Turn two of the facing vectors into each other by an angle. */
  turn(a: V4, b: V4, angle: number): void {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    for (let i = 0; i < 4; i++) {
      const p = a[i];
      const q = b[i];
      a[i] = c * p + s * q;
      b[i] = c * q - s * p;
    }
  }

  /** Go a distance along `dir` (one of the facing vectors), which is carried along. */
  go(dir: V4, distance: number): void {
    const hyper = this.sigma < 0;
    const c = hyper ? Math.cosh(distance) : Math.cos(distance);
    const s = hyper ? Math.sinh(distance) : Math.sin(distance);
    for (let i = 0; i < 4; i++) {
      const p = this.pos[i];
      const d = dir[i];
      this.pos[i] = c * p + s * d;
      dir[i] = c * d - this.sigma * s * p;
    }
  }

  /**
   * Through a wall is into the next room: mirror everything back into this one, wall by wall,
   * until no wall has the point outside it. A step crosses one wall, two at an edge; the cap
   * only guards against a point rounding has left exactly on a wall.
   */
  private recentre(): void {
    for (let pass = 0; pass < 32; pass++) {
      let moved = false;
      for (const axis of AXES) {
        const a = this.pos[0] * axis.x + this.pos[1] * axis.y + this.pos[2] * axis.z;
        if (this.c * Math.abs(a) - this.s * this.pos[3] <= 0) continue;
        moved = true;
        const e = a < 0 ? -1 : 1;
        const n: V4 = [this.c * e * axis.x, this.c * e * axis.y, this.c * e * axis.z, -this.sigma * this.s];
        for (const v of [this.pos, this.right, this.up, this.forward]) {
          const k = 2 * this.form(v, n);
          for (let i = 0; i < 4; i++) v[i] -= k * n[i];
        }
      }
      if (!moved) return;
    }
  }

  /** Remove what rounding has added: the four vectors stay unit and at right angles. */
  private tidy(): void {
    const scale = (v: V4, by: number) => {
      for (let i = 0; i < 4; i++) v[i] *= by;
    };
    scale(this.pos, 1 / Math.sqrt(Math.abs(this.form(this.pos, this.pos))));
    const done: V4[] = [this.pos];
    for (const v of [this.forward, this.up, this.right]) {
      for (const d of done) {
        const k = this.form(v, d) / this.form(d, d);
        for (let i = 0; i < 4; i++) v[i] -= k * d[i];
      }
      scale(v, 1 / Math.sqrt(Math.max(this.form(v, v), 1e-12)));
      done.push(v);
    }
  }

  update(): void {
    this.recentre();
    this.tidy();
    const [r, u, f, p] = [this.right, this.up, this.forward, this.pos];
    this.matrix.set(r[0], u[0], f[0], p[0], r[1], u[1], f[1], p[1], r[2], u[2], f[2], p[2], r[3], u[3], f[3], p[3]);
  }
}

export function Curved() {
  const gl = useThree((s) => s.gl);
  const rig = useMemo(() => new Rig(), []);
  const pilot = useMemo(() => new Pilot(), []);
  const probe = useMemo(() => new RayProbe(), []);
  useEffect(() => () => probe.dispose(), [probe]);
  // One full picture for each pair of opposite walls.
  const slots = useMemo(() => Array.from({ length: 6 }, () => new Slot(nextPiece())), []);
  const run = useRef({ space: 0, base: 0, window: 0.44, thick: 0.035, speed: 0, shiftIn: 0, paletteIn: 0, swirl: 0, aspects: new Float32Array(6) });

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: FRAG(S.mobile ? 60 : 110),
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uInk: { value: bank.ink },
          uH0: slots[0].uniform,
          uH1: slots[1].uniform,
          uH2: slots[2].uniform,
          uH3: slots[3].uniform,
          uH4: slots[4].uniform,
          uH5: slots[5].uniform,
          uHA: { value: run.current.aspects },
          uDeep: { value: new Color("#1a0b3a") },
          uVol: { value: bank.volume },
          uCam: { value: rig.matrix },
          uAx: { value: AXES },
          uPa: { value: ACROSS.map((p) => p[0]) },
          uPb: { value: ACROSS.map((p) => p[1]) },
          uSigma: { value: -1 },
          uC: { value: 1 },
          uS: { value: 0 },
          uFocal: { value: 0.95 },
          uAspect: { value: 1 },
          uTime: { value: 0 },
          uWindow: { value: 0.44 },
          uThick: { value: 0.035 },
          uFaceR: { value: 0.5 },
          uBase: { value: 0 },
          uSym: { value: 0 },
          uFog: { value: 0.4 },
          uFar: { value: 7.5 },
          uStep: { value: 0.6 },
          uSwirl: { value: 0 },
          uWobble: { value: 0 },
          uGlow: { value: 0 },
          uVoid: { value: 0 },
          uLight: { value: 0 },
          uSee: { value: 0 },
          uEyeSee: { value: 1 },
          uEye: { value: new Vector4(0.5, 0.5, 0, 0) },
          uTintA: { value: new Color("#ffd23f") },
          uTintB: { value: new Color("#3ddcff") },
          uProbe: { value: 0 },
          uProbePointer: { value: new Vector2(0.5, 0.5) },
        },
      }),
    [rig, slots],
  );
  useEffect(() => () => material.dispose(), [material]);

  useEffect(() => {
    const r = run.current;
    const u = material.uniforms;
    const enter = (index: number) => {
      const space = SPACES[index];
      r.space = index;
      rig.enter(space);
      u.uSigma.value = space.sigma;
      u.uC.value = space.c;
      u.uS.value = space.s;
      u.uFaceR.value = space.faceR;
      u.uFar.value = space.far;
      u.uStep.value = space.step;
      // Where three rooms meet round an edge a room must look the same in every mirror, so
      // the sphere's walls are kaleidoscopes of one painting; hyperbolic walls each get their own.
      u.uSym.value = space.sigma > 0 ? 1 : 0;
      // The window and the walls start from this space's own sizes, not the last one's.
      r.window = space.apothem * 0.7;
      r.thick = space.wall;
      rig.update();
    };
    enter(godel.pick(41) < 0.75 ? 0 : 1);
    r.base = Math.floor(godel.pick(42) * N_INK);

    const offShift = on("shift", () => {
      if (r.shiftIn > 0) return;
      r.shiftIn = 1.5;
      enter(1 - r.space);
      r.base = Math.floor(Math.random() * N_INK);
      for (const slot of slots) slot.set(nextPiece());
      S.pulse = 1;
    });
    const offTap = on("tap", () => {
      // The wall that was touched takes a new painting: in this room, and so in all of them.
      // The probe's answer: 0..40 names a wall, anything else (a miss, no answer yet) none.
      const code = probe.pointer;
      if (!Number.isFinite(code) || code < 0 || code > 40) return;
      const axis = Math.floor((Math.floor(code) % 16) / 2);
      slots[u.uSym.value > 0.5 ? 0 : axis].set(nextPiece());
    });
    return () => {
      offShift();
      offTap();
    };
  }, [material, probe, rig, slots]);

  useFrame(() => {
    const r = run.current;
    const u = material.uniforms;
    const dt = S.dt;
    let space = SPACES[r.space];
    const sp = S.spell;

    pilot.update(dt, clamp(1 - probe.ahead / (space.inradius * 1.2)));
    rig.turn(rig.forward, rig.right, pilot.yaw * dt);
    rig.turn(rig.forward, rig.up, pilot.pitch * dt);
    rig.turn(rig.right, rig.up, pilot.roll * dt + S.el[3] * dt * 1.5);
    r.speed = damp(r.speed, space.cruise * (0.4 + 0.6 * pilot.auto + S.bass) + pilot.push * space.top, 0.15, dt);
    rig.go(rig.forward, r.speed * dt);
    rig.update();

    // Walls are doors here too: push on into one and the curvature of everything flips.
    r.shiftIn = Math.max(0, r.shiftIn - dt);
    if (probe.ready && pilot.push > 0.2 && probe.here < space.wall * 0.8 && probe.ahead < space.inradius * 0.2) askShift("wall");
    if (S.shake > 0.9) askShift("shake");
    space = SPACES[r.space]; // a shift just now has entered the other space


    r.window = damp(r.window, space.apothem * clamp(0.7 + sp[0] * 0.25 + S.el[0] * 0.2 + S.bass * 0.15 - S.el[1] * 0.3, 0.25, 0.97), 0.3, dt);
    r.thick = damp(r.thick, space.wall * (1 + Math.max(-0.8, sp[1] * 2) + S.el[1] * 3), 0.3, dt);
    r.swirl += S.swirl * dt * 0.6;
    u.uWindow.value = r.window;
    u.uThick.value = r.thick;
    u.uFog.value = space.fog * (1 + sp[2] * 0.8);
    u.uSwirl.value = sp[3] * 2 + r.swirl + S.mid * 1.5;
    u.uWobble.value = S.el[2] * 2 + Math.max(0, sp[4]);
    u.uFocal.value = 0.95 + sp[7] * 0.4;
    // Wrapped both ways: a dial can be negative, and a negative layer is outside the texture.
    u.uBase.value = wrapInk(r.base + Math.round(sp[5] * 5) * 9);
    slots.forEach((slot, i) => (r.aspects[i] = slot.aspect));
    u.uGlow.value = S.pulse * 0.6 + S.treble + S.beat * 0.6 + Math.max(0, sp[6]);
    u.uVoid.value = S.el[4];
    u.uLight.value = S.el[5];
    u.uAspect.value = S.aspect;
    u.uTime.value = S.t;
    u.uSee.value = S.see;
    u.uEyeSee.value = (S.seeMode + 1) % 3;
    (u.uEye.value as Vector4).set(S.eyeAt.x, S.eyeAt.y, S.eye * 0.75, 0);
    (u.uProbePointer.value as Vector2).set(S.pointer.x * 0.5 + 0.5, S.pointer.y * 0.5 + 0.5);

    r.paletteIn -= dt;
    if (r.paletteIn < 0) {
      r.paletteIn = 5;
      setPalette(slots[Math.floor(S.t / 5) % 6].piece);
      (u.uTintA.value as Color).set(S.palette[0]);
      (u.uTintB.value as Color).set(S.palette[1] ?? S.palette[0]);
      // The far distance is the strongest colour on show, taken right down.
      (u.uDeep.value as Color).set(S.palette[0] ?? "#7b2dff").multiplyScalar(0.3);
    }
    probe.ask(gl, material);
  });

  return <FullscreenTriangle material={material} />;
}
