// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The Pour. Acrylic pouring: here the screen is a tray of it. A painting is the dye in a
// real fluid simulation (velocity, pressure, vorticity: the usual stable-fluids steps, on the
// graphics card). Stir it and it runs like wet paint. Leave it and it slowly finds its way back
// to being a painting, though by then it is already becoming the next one. Now and then one of
// the ink drawings surfaces in the liquid and is stirred away.
//   pointer: stir (press to pour colour)   tap or key: drop a can   wheel: thinner or thicker
//   sound: bass drops cans                 left alone: ghost spoons keep stirring
//   shift: the tray is spun and the next painting pours in over a second and a half
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  ClampToEdgeWrapping,
  Color,
  HalfFloatType,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type IUniform,
  type WebGLRenderer,
} from "three";
import { bank, N_INK } from "../art";
import { COMMON, FULLSCREEN_VERT, glsl } from "../glsl";
import { nextPiece, setPalette, Slot } from "../slots";
import { clamp, on, S } from "../state";
import { FullscreenTriangle, triangle } from "./parts";

const ADVECT = glsl`
uniform sampler2D uVelocity, uSource, uA, uB;
uniform vec2 uSimTexel;
uniform float uDt, uDissipation, uReform, uMix, uAspect, uAspectA, uAspectB;
varying vec2 vUv;
vec2 cover(vec2 uv, float a) {
  // Fill the screen with a picture of another shape, cropping its long side.
  vec2 k = a > uAspect ? vec2(uAspect / a, 1.0) : vec2(1.0, a / uAspect);
  return 0.5 + (uv - 0.5) * k;
}
void main() {
  vec2 from = vUv - uDt * texture2D(uVelocity, vUv).xy * uSimTexel;
  vec4 c = texture2D(uSource, from) / (1.0 + uDissipation * uDt);
  if (uReform > 0.0) {
    vec3 want = mix(texture2D(uA, cover(vUv, uAspectA)).rgb, texture2D(uB, cover(vUv, uAspectB)).rgb, uMix);
    // Paint that is not moving sets back into the picture quickly; paint in motion stays liquid.
    float still = 1.0 - smoothstep(4.0, 70.0, length(texture2D(uVelocity, vUv).xy));
    float k = uReform < 1.0 ? uReform * (0.2 + 3.5 * still * still) : 1.0;
    c.rgb = mix(c.rgb, want, clamp(k, 0.0, 1.0));
  }
  gl_FragColor = c;
}
`;

const SPLAT = glsl`
uniform sampler2D uTarget;
uniform vec2 uPoint;
uniform vec3 uColor;
uniform float uAspect, uRadius, uMode;   // mode 0: add  1: paint over  2: push outward
varying vec2 vUv;
void main() {
  vec2 p = vUv - uPoint;
  p.x *= uAspect;
  float g = exp(-dot(p, p) / uRadius);
  vec4 base = texture2D(uTarget, vUv);
  if (uMode < 0.5) base.rgb += uColor * g;
  else if (uMode < 1.5) base.rgb = mix(base.rgb, uColor, clamp(g * 1.4, 0.0, 1.0));
  else base.xy += normalize(p + 1e-5) * uColor.x * g;
  gl_FragColor = base;
}
`;

const STAMP = glsl`
precision highp sampler2DArray;
uniform sampler2D uTarget;
uniform sampler2DArray uInk;
uniform vec2 uPoint;
uniform vec3 uColor;
uniform float uAspect, uSize, uAngle, uLayer;
varying vec2 vUv;
void main() {
  vec2 p = vUv - uPoint;
  p.x *= uAspect;
  float c = cos(uAngle), s = sin(uAngle);
  vec2 q = vec2(c * p.x + s * p.y, -s * p.x + c * p.y) / uSize + 0.5;
  vec4 base = texture2D(uTarget, vUv);
  vec2 e = smoothstep(0.0, 0.12, q) * (1.0 - smoothstep(0.88, 1.0, q));
  float line = texture(uInk, vec3(q, uLayer)).r * e.x * e.y * step(0.0, min(q.x, q.y)) * step(max(q.x, q.y), 1.0);
  gl_FragColor = vec4(base.rgb * (1.0 - line) + uColor * line, base.a * (1.0 - line) + line);
}
`;

const CURL = glsl`
uniform sampler2D uVelocity;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  float l = texture2D(uVelocity, vUv - vec2(uTexel.x, 0.0)).y;
  float r = texture2D(uVelocity, vUv + vec2(uTexel.x, 0.0)).y;
  float t = texture2D(uVelocity, vUv + vec2(0.0, uTexel.y)).x;
  float b = texture2D(uVelocity, vUv - vec2(0.0, uTexel.y)).x;
  gl_FragColor = vec4(0.5 * (r - l - t + b), 0.0, 0.0, 1.0);
}
`;

const VORTICITY = glsl`
uniform sampler2D uVelocity, uCurl;
uniform vec2 uTexel;
uniform float uStrength, uDt;
varying vec2 vUv;
void main() {
  float l = texture2D(uCurl, vUv - vec2(uTexel.x, 0.0)).x;
  float r = texture2D(uCurl, vUv + vec2(uTexel.x, 0.0)).x;
  float t = texture2D(uCurl, vUv + vec2(0.0, uTexel.y)).x;
  float b = texture2D(uCurl, vUv - vec2(0.0, uTexel.y)).x;
  float c = texture2D(uCurl, vUv).x;
  vec2 force = 0.5 * vec2(abs(t) - abs(b), abs(r) - abs(l));
  force /= length(force) + 0.0001;
  force *= uStrength * c;
  force.y *= -1.0;
  vec2 v = texture2D(uVelocity, vUv).xy + force * uDt;
  gl_FragColor = vec4(clamp(v, -1000.0, 1000.0), 0.0, 1.0);
}
`;

const DIVERGENCE = glsl`
uniform sampler2D uVelocity;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec2 c = texture2D(uVelocity, vUv).xy;
  float l = texture2D(uVelocity, vUv - vec2(uTexel.x, 0.0)).x;
  float r = texture2D(uVelocity, vUv + vec2(uTexel.x, 0.0)).x;
  float t = texture2D(uVelocity, vUv + vec2(0.0, uTexel.y)).y;
  float b = texture2D(uVelocity, vUv - vec2(0.0, uTexel.y)).y;
  // The tray has walls: nothing flows through the edge of the screen.
  if (vUv.x - uTexel.x < 0.0) l = -c.x;
  if (vUv.x + uTexel.x > 1.0) r = -c.x;
  if (vUv.y + uTexel.y > 1.0) t = -c.y;
  if (vUv.y - uTexel.y < 0.0) b = -c.y;
  gl_FragColor = vec4(0.5 * (r - l + t - b), 0.0, 0.0, 1.0);
}
`;

const PRESSURE = glsl`
uniform sampler2D uPressure, uDivergence;
uniform vec2 uTexel;
uniform float uKeep;
varying vec2 vUv;
void main() {
  float l = texture2D(uPressure, vUv - vec2(uTexel.x, 0.0)).x;
  float r = texture2D(uPressure, vUv + vec2(uTexel.x, 0.0)).x;
  float t = texture2D(uPressure, vUv + vec2(0.0, uTexel.y)).x;
  float b = texture2D(uPressure, vUv - vec2(0.0, uTexel.y)).x;
  float d = texture2D(uDivergence, vUv).x;
  gl_FragColor = vec4((l + r + b + t - d) * 0.25 * uKeep, 0.0, 0.0, 1.0);
}
`;

const GRADIENT = glsl`
uniform sampler2D uPressure, uVelocity;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  float l = texture2D(uPressure, vUv - vec2(uTexel.x, 0.0)).x;
  float r = texture2D(uPressure, vUv + vec2(uTexel.x, 0.0)).x;
  float t = texture2D(uPressure, vUv + vec2(0.0, uTexel.y)).x;
  float b = texture2D(uPressure, vUv - vec2(0.0, uTexel.y)).x;
  vec2 v = texture2D(uVelocity, vUv).xy - vec2(r - l, t - b);
  gl_FragColor = vec4(v, 0.0, 1.0);
}
`;

const DISPLAY = glsl`
uniform sampler2D uDye, uVelocity, uInkLayer;
uniform vec2 uTexel;
varying vec2 vUv;
${COMMON}
void main() {
  vec3 c = texture2D(uDye, vUv).rgb;
  // Wet paint: light catches the ridges where one colour meets another.
  float lx = luma(texture2D(uDye, vUv + vec2(uTexel.x, 0.0)).rgb) - luma(texture2D(uDye, vUv - vec2(uTexel.x, 0.0)).rgb);
  float ly = luma(texture2D(uDye, vUv + vec2(0.0, uTexel.y)).rgb) - luma(texture2D(uDye, vUv - vec2(0.0, uTexel.y)).rgb);
  vec3 n = normalize(vec3(-lx * 5.0, -ly * 5.0, 1.0));
  vec3 light = normalize(vec3(-0.4, 0.55, 0.72));
  float flow = length(texture2D(uVelocity, vUv).xy);
  c *= 0.82 + 0.3 * max(dot(n, light), 0.0);
  c += pow(max(dot(n, normalize(light + vec3(0.0, 0.0, 1.0))), 0.0), 26.0) * (0.12 + min(flow * 0.004, 0.5));
  vec4 ink = texture2D(uInkLayer, vUv);
  c = c * (1.0 - clamp(ink.a, 0.0, 1.0)) + ink.rgb;
  gl_FragColor = vec4(c, 1.0);
}
`;

type Uniforms = Record<string, IUniform>;

const material = (fragmentShader: string, uniforms: Uniforms) =>
  new ShaderMaterial({ vertexShader: FULLSCREEN_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });

function target(w: number, h: number): WebGLRenderTarget {
  return new WebGLRenderTarget(w, h, {
    type: HalfFloatType,
    format: RGBAFormat,
    depthBuffer: false,
    stencilBuffer: false,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    wrapS: ClampToEdgeWrapping,
    wrapT: ClampToEdgeWrapping,
    generateMipmaps: false,
  });
}

class Pair {
  read: WebGLRenderTarget;
  write: WebGLRenderTarget;
  constructor(w: number, h: number) {
    this.read = target(w, h);
    this.write = target(w, h);
  }
  swap(): void {
    [this.read, this.write] = [this.write, this.read];
  }
  dispose(): void {
    this.read.dispose();
    this.write.dispose();
  }
}

class Fluid {
  readonly simW: number;
  readonly simH: number;
  readonly dyeW: number;
  readonly dyeH: number;
  velocity: Pair;
  dye: Pair;
  /** Ink drawings float on their own layer, so the healing painting does not swallow them. */
  ink: Pair;
  private pressure: Pair;
  private divergence: WebGLRenderTarget;
  private curl: WebGLRenderTarget;
  private scene = new Scene();
  private camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: Mesh;
  private simTexel: Vector2;
  readonly advect: ShaderMaterial;
  private splatM: ShaderMaterial;
  private stampM: ShaderMaterial;
  private curlM: ShaderMaterial;
  private vorticityM: ShaderMaterial;
  private divergenceM: ShaderMaterial;
  private pressureM: ShaderMaterial;
  private gradientM: ShaderMaterial;

  constructor(
    private gl: WebGLRenderer,
    readonly aspect: number,
    a: Slot,
    b: Slot,
  ) {
    this.simH = S.mobile ? 96 : 144;
    this.simW = Math.round(this.simH * aspect);
    this.dyeH = S.mobile ? 512 : 800;
    this.dyeW = Math.round(this.dyeH * aspect);
    this.velocity = new Pair(this.simW, this.simH);
    this.pressure = new Pair(this.simW, this.simH);
    this.divergence = target(this.simW, this.simH);
    this.curl = target(this.simW, this.simH);
    this.dye = new Pair(this.dyeW, this.dyeH);
    this.ink = new Pair(this.dyeW, this.dyeH);
    this.simTexel = new Vector2(1 / this.simW, 1 / this.simH);
    const texel = { value: this.simTexel };

    this.advect = material(ADVECT, {
      uVelocity: { value: null },
      uSource: { value: null },
      uA: a.uniform,
      uB: b.uniform,
      uSimTexel: texel,
      uDt: { value: 0.016 },
      uDissipation: { value: 0 },
      uReform: { value: 0 },
      uMix: { value: 0 },
      uAspect: { value: aspect },
      uAspectA: { value: 1 },
      uAspectB: { value: 1 },
    });
    this.splatM = material(SPLAT, {
      uTarget: { value: null },
      uPoint: { value: new Vector2() },
      uColor: { value: new Vector3() },
      uAspect: { value: aspect },
      uRadius: { value: 0.001 },
      uMode: { value: 0 },
    });
    this.stampM = material(STAMP, {
      uTarget: { value: null },
      uInk: { value: bank.ink },
      uPoint: { value: new Vector2() },
      uColor: { value: new Vector3() },
      uAspect: { value: aspect },
      uSize: { value: 0.5 },
      uAngle: { value: 0 },
      uLayer: { value: 0 },
    });
    this.curlM = material(CURL, { uVelocity: { value: null }, uTexel: texel });
    this.vorticityM = material(VORTICITY, { uVelocity: { value: null }, uCurl: { value: null }, uTexel: texel, uStrength: { value: 18 }, uDt: { value: 0.016 } });
    this.divergenceM = material(DIVERGENCE, { uVelocity: { value: null }, uTexel: texel });
    this.pressureM = material(PRESSURE, { uPressure: { value: null }, uDivergence: { value: null }, uTexel: texel, uKeep: { value: 1 } });
    this.gradientM = material(GRADIENT, { uPressure: { value: null }, uVelocity: { value: null }, uTexel: texel });

    this.quad = new Mesh(triangle(), this.advect);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  private draw(m: ShaderMaterial, to: WebGLRenderTarget): void {
    this.quad.material = m;
    this.gl.setRenderTarget(to);
    this.gl.render(this.scene, this.camera);
  }

  /** Push the liquid at (x, y in 0..1): mode 0 adds (fx, fy), mode 2 pushes outward by fx. */
  force(x: number, y: number, fx: number, fy: number, radius: number, outward = false): void {
    const u = this.splatM.uniforms;
    u.uTarget.value = this.velocity.read.texture;
    (u.uPoint.value as Vector2).set(x, y);
    (u.uColor.value as Vector3).set(fx, fy, 0);
    u.uRadius.value = radius;
    u.uMode.value = outward ? 2 : 0;
    this.draw(this.splatM, this.velocity.write);
    this.velocity.swap();
  }

  /** Pour a colour onto the liquid. */
  pour(x: number, y: number, color: Color, radius: number): void {
    const u = this.splatM.uniforms;
    u.uTarget.value = this.dye.read.texture;
    (u.uPoint.value as Vector2).set(x, y);
    (u.uColor.value as Vector3).set(color.r, color.g, color.b);
    u.uRadius.value = radius;
    u.uMode.value = 1;
    this.draw(this.splatM, this.dye.write);
    this.dye.swap();
  }

  /** Let an ink drawing surface in the liquid. */
  stamp(x: number, y: number, layer: number, size: number, angle: number, color: Color): void {
    const u = this.stampM.uniforms;
    u.uTarget.value = this.ink.read.texture;
    (u.uPoint.value as Vector2).set(x, y);
    (u.uColor.value as Vector3).set(color.r, color.g, color.b);
    u.uSize.value = size;
    u.uAngle.value = angle;
    u.uLayer.value = layer;
    this.draw(this.stampM, this.ink.write);
    this.ink.swap();
  }

  step(dt: number, reform: number, thin: number): void {
    const v = this.velocity;

    this.curlM.uniforms.uVelocity.value = v.read.texture;
    this.draw(this.curlM, this.curl);

    this.vorticityM.uniforms.uVelocity.value = v.read.texture;
    this.vorticityM.uniforms.uCurl.value = this.curl.texture;
    this.vorticityM.uniforms.uDt.value = dt;
    this.vorticityM.uniforms.uStrength.value = 10 + 22 * thin;
    this.draw(this.vorticityM, v.write);
    v.swap();

    this.divergenceM.uniforms.uVelocity.value = v.read.texture;
    this.draw(this.divergenceM, this.divergence);

    // Start from most of last frame's pressure, then relax toward a field with no divergence.
    this.pressureM.uniforms.uDivergence.value = this.divergence.texture;
    const iterations = S.mobile ? 10 : 16;
    for (let i = 0; i < iterations; i++) {
      this.pressureM.uniforms.uPressure.value = this.pressure.read.texture;
      this.pressureM.uniforms.uKeep.value = i === 0 ? 0.8 : 1;
      this.draw(this.pressureM, this.pressure.write);
      this.pressure.swap();
    }

    this.gradientM.uniforms.uPressure.value = this.pressure.read.texture;
    this.gradientM.uniforms.uVelocity.value = v.read.texture;
    this.draw(this.gradientM, v.write);
    v.swap();

    const a = this.advect.uniforms;
    a.uDt.value = dt;
    a.uVelocity.value = v.read.texture;
    a.uSource.value = v.read.texture;
    a.uDissipation.value = 0.25 + (1 - thin) * 1.6;
    a.uReform.value = 0;
    this.draw(this.advect, v.write);
    v.swap();

    a.uVelocity.value = v.read.texture;
    a.uSource.value = this.dye.read.texture;
    a.uDissipation.value = 0;
    a.uReform.value = reform;
    this.draw(this.advect, this.dye.write);
    this.dye.swap();

    a.uSource.value = this.ink.read.texture;
    a.uDissipation.value = 0.09;
    a.uReform.value = 0;
    this.draw(this.advect, this.ink.write);
    this.ink.swap();
  }

  dispose(): void {
    this.velocity.dispose();
    this.pressure.dispose();
    this.dye.dispose();
    this.ink.dispose();
    this.divergence.dispose();
    this.curl.dispose();
    for (const m of [this.advect, this.splatM, this.stampM, this.curlM, this.vorticityM, this.divergenceM, this.pressureM, this.gradientM]) m.dispose();
  }
}

export function Pour() {
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  // Rebuild the tray only when the window's shape really changes, not on every pixel of a drag.
  const aspect = Math.round((size.width / size.height) * 20) / 20;
  const slots = useMemo(() => [new Slot(nextPiece()), new Slot(nextPiece())], []);
  const fluid = useMemo(() => new Fluid(gl, aspect, slots[0], slots[1]), [gl, aspect, slots]);
  useEffect(() => () => fluid.dispose(), [fluid]);

  const run = useRef({ filled: false, since: 0, mix: 0, mixing: false, mixTime: 7, stampIn: 4, thin: 0.6, color: new Color(), canIn: 0 });
  const display = useMemo(
    () => material(DISPLAY, { uDye: { value: null }, uVelocity: { value: null }, uInkLayer: { value: null }, uTexel: { value: new Vector2(1 / 512, 1 / 512) } }),
    [],
  );
  useEffect(() => () => display.dispose(), [display]);
  useEffect(() => {
    run.current.filled = false;
  }, [fluid]);

  useEffect(() => {
    // A tap or a key drops a whole can: colour lands and everything nearby is shoved away.
    const can = (x: number, y: number) => {
      const r = run.current;
      r.color.set(S.palette[Math.floor(Math.random() * S.palette.length)] ?? "#fff");
      fluid.pour(x * 0.5 + 0.5, y * 0.5 + 0.5, r.color, 0.006);
      fluid.force(x * 0.5 + 0.5, y * 0.5 + 0.5, 260, 0, 0.012, true);
    };
    // The dimension shift: the whole tray is spun round its middle, and the next painting pours
    // in over a second and a half instead of seven. One already pouring goes on at that rate:
    // what is left of it takes that share of the second and a half.
    const shift = () => {
      const r = run.current;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const [x, y] = [0.5 + 0.3 * Math.cos(a), 0.5 + 0.3 * Math.sin(a)];
        fluid.force(x, y, -Math.sin(a) * fluid.simW * 0.9, Math.cos(a) * fluid.simH * 0.9, 0.02);
      }
      r.mixing = true;
      r.mixTime = 1.5;
    };
    const offTap = on("tap", can);
    const offKey = on("key", () => can(Math.random() * 1.6 - 0.8, Math.random() * 1.4 - 0.7));
    const offShift = on("shift", shift);
    return () => {
      offTap();
      offKey();
      offShift();
    };
  }, [fluid]);

  useFrame(() => {
    const r = run.current;
    const dt = Math.min(S.dt, 1 / 30);
    const a = fluid.advect.uniforms;
    const frames = dt * 60; // pushes are tuned per 60th of a second
    a.uAspectA.value = slots[0].aspect;
    a.uAspectB.value = slots[1].aspect;
    a.uMix.value = r.mix;

    // The wheel thins the paint (it runs longer and curls more) or thickens it.
    r.thin = clamp(r.thin + S.depthVel * dt * 0.25, 0.05, 1);

    // The visitor's spoon.
    if (S.idle < 0.5 && S.speed > 0.02) {
      const k = (S.down ? 1.3 : 0.75) * frames;
      fluid.force(S.pointer.x * 0.5 + 0.5, S.pointer.y * 0.5 + 0.5, S.vel.x * 0.5 * fluid.simW * k, S.vel.y * 0.5 * fluid.simH * k, 0.0025);
      if (S.down) {
        r.color.set(S.palette[Math.floor(S.t * 0.7) % S.palette.length] ?? "#fff");
        fluid.pour(S.pointer.x * 0.5 + 0.5, S.pointer.y * 0.5 + 0.5, r.color, 0.0012);
      }
    }
    // Ghost spoons: always a little, more when nobody is stirring.
    const ghost = (0.2 + clamp((S.idle - 2) / 4) * 0.6 + S.mid) * frames;
    for (let i = 0; i < 3; i++) {
      const t = S.t * (0.21 + i * 0.07) + i * 11;
      const x = 0.5 + 0.42 * Math.sin(t * 1.1 + Math.sin(t * 0.37) * 2);
      const y = 0.5 + 0.4 * Math.cos(t * 0.9 + Math.cos(t * 0.53) * 2);
      const vx = Math.cos(t * 1.1) * 0.9;
      const vy = -Math.sin(t * 0.9) * 0.9;
      fluid.force(x, y, vx * fluid.simW * 0.22 * ghost, vy * fluid.simH * 0.22 * ghost, 0.006);
    }
    // Bass drops cans on its own.
    r.canIn -= dt;
    if (S.bass > 0.6 && r.canIn < 0) {
      r.canIn = 0.35;
      r.color.set(S.palette[Math.floor(Math.random() * S.palette.length)] ?? "#fff");
      const x = Math.random();
      const y = Math.random();
      fluid.pour(x, y, r.color, 0.004);
      fluid.force(x, y, 300, 0, 0.01, true);
    }

    // An ink drawing surfaces every so often.
    r.stampIn -= dt;
    if (r.stampIn < 0) {
      r.stampIn = 5 + Math.random() * 6;
      const roll = Math.random();
      r.color.set(roll < 0.35 ? "#08070c" : roll < 0.6 ? "#f6f1e6" : (S.palette[Math.floor(Math.random() * S.palette.length)] ?? "#fff"));
      fluid.stamp(0.2 + Math.random() * 0.6, 0.25 + Math.random() * 0.5, Math.floor(Math.random() * N_INK), 0.5 + Math.random() * 0.5, (Math.random() - 0.5) * 1.2, r.color);
    }

    // Healing: a still tray drifts back toward the painting; a stirred one hardly at all.
    const calm = 1 - clamp(S.energy * 1.5);
    const reform = r.filled ? (0.06 + 0.5 * calm * calm) * (1.15 - r.thin) * dt + (r.mixing ? 0.35 * dt : 0) : 1;
    fluid.step(dt, reform, r.thin);
    r.filled = slots[0].ready || r.since > 3;

    // Every so often the painting it heals toward becomes the next one.
    r.since += dt;
    // The next picture is in, or will not come (its average colour pours in instead).
    if (!r.mixing && r.since > 16 && (slots[1].ready || slots[1].missing)) r.mixing = true;
    if (r.mixing) {
      r.mix = Math.min(1, r.mix + dt / r.mixTime);
      if (r.mix >= 1) {
        // The next painting becomes the current one, and a new one waits behind it.
        const [first, second] = slots;
        first.take(second);
        second.set(nextPiece());
        r.mixTime = 7;
        setPalette(first.piece);
        r.mix = 0;
        r.mixing = false;
        r.since = 0;
      }
    }
    if (r.since < dt * 2) setPalette(slots[0].piece);

    display.uniforms.uDye.value = fluid.dye.read.texture;
    display.uniforms.uVelocity.value = fluid.velocity.read.texture;
    display.uniforms.uInkLayer.value = fluid.ink.read.texture;
    (display.uniforms.uTexel.value as Vector2).set(1 / fluid.dyeW, 1 / fluid.dyeH);
    gl.setRenderTarget(null);
  });

  return <FullscreenTriangle material={display} />;
}
