// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// What happens to every frame after a world has drawn it: bloom, then the "trip" pass. That
// pass does everything that belongs to the glass rather than to a world:
//   - the drip paint, as thick enamel;
//   - what a touch does. The colour touched is read back from the picture and taken as an
//     element (elementOf in state.ts, uEl here: 0 fire, 1 earth, 2 water, 3 air, 4 dark,
//     5 pale), and each element spreads from the touch in its own way: fire shimmers and
//     glows, earth breaks the picture into facets, water sends a ring of refraction, air
//     twists, the dark turns it negative, the pale floods it with light;
//   - the eye that opens where the pointer rests (worlds that can show another way of seeing
//     fill it themselves; for the others it shows the picture's edges, as ink);
//   - the guides, the ink figures as light;
//   - swirl, kaleidoscope, melt, colour split, and the previous frame bleeding through.
// How bright any of it may get is light.ts's: unless a site's local file turns whiteouts on, no
// frame washes out to white.
// Over a piece hung to be seen whole (the look world's, S.piece) the glass bends nothing, and
// keeps a third of the rest: the drift of the colours apart, the frame before bleeding through,
// the paint, and what a touch leaves (its glow, its negative, its flood of light). Its bending
// comes back gradually from the piece's edge outward, so that edge is not dragged about. A melt
// between worlds takes the piece with it like everything else; at the height of a dimension
// shift's jolt the bending is back to seven tenths over it and the rest to four fifths, less as
// it fades (uCalm). The eye that opens where the pointer rests follows the same glass where it
// opened on the piece: the whole eye, ink, lid and ring together, a third as strong at rest,
// whole in a melt, four fifths at a jolt's height (uEyeKeep, eyeKeep in look.ts), so the art
// stays readable through it.
// The finished frame is handed back to the worlds (S.self) to hang as a picture of the site.
import { useFrame, useThree } from "@react-three/fiber";
import { BloomEffect, EffectComposer, EffectPass, Pass, RenderPass } from "postprocessing";
import { useEffect, useMemo } from "react";
import { Color, HalfFloatType, LinearFilter, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget, type Texture, type WebGLRenderer } from "three";
import { bank } from "./art";
import { COMMON, FULLSCREEN_VERT, glsl } from "./glsl";
import { guides } from "./guides";
import { tickInputs } from "./inputs";
import { light, WHITEOUTS } from "./light";
import { eyeKeep, OVER_A_PIECE, type Frame } from "./look";
import { paint } from "./paint";
import { clamp, colourRead, damp, emit, on, S, whereToRead, WORLD_NAMES, type WorldName } from "./state";


const TRIP_FRAG = glsl`
precision highp sampler2DArray;
uniform sampler2D tInput;
uniform sampler2D tPrev;
uniform sampler2D tPaint;
uniform sampler2DArray uInk;
uniform vec2 uPaintTexel;
uniform vec2 uRes;
uniform vec2 uPointer;
uniform vec3 uTouch;
uniform vec4 uEye;
uniform vec4 uGuide[3];
uniform vec3 uGuideTint[3];
uniform float uGuideLayer[3];
uniform float uEl[6];
uniform vec3 uTint;
uniform float uTime, uAspect, uMelt, uFeedback, uFbZoom, uFbRot, uKaleido, uSegments, uSwirl, uSplit, uHue, uGrain, uInvert;
uniform float uFlood, uNegative, uRing, uKnee;
uniform vec4 uPiece;   // a piece hung to be seen: its middle, half its width and height (0..1); no width for none
uniform float uEyeKeep; // how strong the eye is: a third where it opened on a hung piece at rest (eyeKeep in look.ts)
uniform float uCalm;   // how far the glass keeps off it: 1 at rest, 0 while one world melts into the next, 0.3 at the height of a shift's jolt
varying vec2 vUv;
${COMMON}

vec2 mirror(vec2 uv) { return 1.0 - abs(1.0 - mod(uv, 2.0)); }

void main() {
  vec2 asp = vec2(uAspect, 1.0);
  vec2 p = (vUv - 0.5) * asp;
  vec2 eye = uPointer * 0.3 * asp;
  // Over a piece hung to be seen the glass bends nothing and keeps a third of the rest. How
  // far this point is outside that piece, in window heights (under 0: on it):
  vec2 beside = (abs(vUv - uPiece.xy) - uPiece.zw) * asp;
  float outside = length(max(beside, 0.0)) + min(max(beside.x, beside.y), 0.0);
  float hung = uCalm * step(1e-4, uPiece.z);
  float bend = 1.0 - hung * (1.0 - smoothstep(0.0, 0.3, outside));
  float keep = 1.0 - hung * ${(1 - OVER_A_PIECE).toFixed(4)} * (1.0 - smoothstep(-0.02, 0.02, outside));
  vec2 unbent = p;

  // --- what the last touch is doing to the glass ---------------------------------------
  vec2 touchAt = (uTouch.xy - 0.5) * asp;
  vec2 fromTouch = p - touchAt;
  float tr = length(fromTouch);
  float age = uTouch.z;
  float nearTouch = exp(-tr * 3.2);
  // water: a ring of refraction spreading from the touch
  float ring = tr - age * 0.6;
  p += fromTouch / (tr + 1e-4) * sin(ring * 44.0) * exp(-abs(ring) * 9.0) * 0.03 * uEl[2];
  // fire: the air above the touch shimmers
  p.x += sin(p.y * 70.0 - uTime * 16.0) * 0.007 * uEl[0] * nearTouch;
  // air: everything near the touch is wound round it
  fromTouch = p - touchAt;
  p = touchAt + rot(uEl[3] * 1.8 * exp(-length(fromTouch) * 2.6)) * fromTouch;
  // earth: near the touch the picture sets into facets
  float facet = uEl[1] * (1.0 - smoothstep(0.0, 0.35 + age * 0.5, tr));
  vec2 skew = vec2(p.x + p.y * 0.5774, p.y * 1.1547) * 22.0;
  vec2 cell = floor(skew) + (fract(skew.x) + fract(skew.y) > 1.0 ? vec2(0.667) : vec2(0.333));
  vec2 centre = vec2(cell.x - cell.y * 0.5, cell.y * 0.866) / 22.0;
  p = mix(p, centre, facet);

  // --- swirl round the pointer, kaleidoscope, melt ---------------------------------------
  vec2 d = p - eye;
  d = rot(uSwirl * exp(-length(d) * 1.7)) * d;
  p = eye + d;
  float a = atan(p.y, p.x) + uTime * 0.04;
  float seg = TAU / uSegments;
  a = abs(mod(a, seg) - seg * 0.5);
  p = mix(p, length(p) * vec2(cos(a), sin(a)), uKaleido);
  p += uMelt * 0.07 * vec2(sin(p.y * 7.0 + uTime * 2.3), cos(p.x * 6.0 - uTime * 1.9));
  p = mix(unbent, p, bend);
  vec2 uv = mirror(p / asp + 0.5);

  // The three colours of the picture drift apart toward the edges.
  vec2 dir = (uv - 0.5) * uSplit * keep;
  vec3 col = vec3(texture2D(tInput, mirror(uv + dir)).r, texture2D(tInput, uv).g, texture2D(tInput, mirror(uv - dir)).b);

  // --- the eye -----------------------------------------------------------------------------
  vec2 ep = (vUv - uEye.xy) * asp;
  float er = length(ep);
  if (uEye.z > 0.002) {
    vec3 under = col;
    if (uEye.w > 0.5) {
      // This world cannot show itself another way, so the eye shows its edges: the picture as ink.
      vec2 px = 1.5 / uRes;
      float tl = luma(texture2D(tInput, uv + vec2(-px.x, px.y)).rgb), tc = luma(texture2D(tInput, uv + vec2(0.0, px.y)).rgb), tr2 = luma(texture2D(tInput, uv + px).rgb);
      float ml = luma(texture2D(tInput, uv - vec2(px.x, 0.0)).rgb), mr = luma(texture2D(tInput, uv + vec2(px.x, 0.0)).rgb);
      float bl = luma(texture2D(tInput, uv - px).rgb), bc = luma(texture2D(tInput, uv - vec2(0.0, px.y)).rgb), br = luma(texture2D(tInput, uv + vec2(px.x, -px.y)).rgb);
      float gx = tr2 + 2.0 * mr + br - tl - 2.0 * ml - bl;
      float gy = tl + 2.0 * tc + tr2 - bl - 2.0 * bc - br;
      vec3 ink = mix(vec3(0.96, 0.94, 0.9), uTint, 0.3) * smoothstep(0.08, 0.5, length(vec2(gx, gy)));
      col = mix(col, ink, 1.0 - smoothstep(uEye.z * 0.84, uEye.z, er));
    }
    // The lid: a bright line, and a soft dark one inside it.
    col *= 1.0 - 0.5 * (1.0 - smoothstep(0.0, 0.05, abs(er - uEye.z * 0.93))) * step(er, uEye.z);
    col += mix(uTint, vec3(1.0), 0.5) * (1.0 - smoothstep(0.0, 0.011, abs(er - uEye.z))) * uRing;
    // Ink, lid and ring are kept together, once: a third of the whole eye where it opened on a
    // hung piece at rest, the whole eye anywhere else (uEyeKeep).
    col = mix(under, col, uEyeKeep);
  }

  // --- drip paint on the glass: thick enamel with a highlight and a shadow under it --------
  vec4 pt = texture2D(tPaint, vUv);
  float hx = texture2D(tPaint, vUv + vec2(uPaintTexel.x, 0.0)).a - texture2D(tPaint, vUv - vec2(uPaintTexel.x, 0.0)).a;
  float hy = texture2D(tPaint, vUv + vec2(0.0, uPaintTexel.y)).a - texture2D(tPaint, vUv - vec2(0.0, uPaintTexel.y)).a;
  vec3 n = normalize(vec3(-hx * 2.2, -hy * 2.2, 1.0));
  vec3 light = normalize(vec3(-0.45, 0.6, 0.66));
  float cover = smoothstep(0.12, 0.5, pt.a) * keep;
  float shadow = smoothstep(0.12, 0.5, texture2D(tPaint, vUv + vec2(4.0, 5.0) * uPaintTexel).a) * keep;
  col *= 1.0 - 0.35 * shadow * (1.0 - cover);
  vec3 enamel = pt.rgb * (0.62 + 0.5 * max(dot(n, light), 0.0)) + vec3(1.0) * pow(max(dot(n, normalize(light + vec3(0.0, 0.0, 1.0))), 0.0), 40.0) * 0.55;
  col = mix(col, enamel, cover);

  // --- the guides: ink figures as light ----------------------------------------------------
  for (int i = 0; i < 3; i++) {
    vec4 g = uGuide[i];
    vec2 q = (vUv - g.xy) * asp / max(g.z, 0.01) + 0.5;
    float inside = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0) * step(0.001, g.w);
    if (inside > 0.5) {
      float grad = 1.0 / (uRes.y * max(g.z, 0.01));
      vec2 edge = smoothstep(0.0, 0.14, q) * (1.0 - smoothstep(0.86, 1.0, q));
      float line = textureGrad(uInk, vec3(q, uGuideLayer[i]), vec2(grad, 0.0), vec2(0.0, grad)).r * edge.x * edge.y;
      float aura = textureLod(uInk, vec3(q, uGuideLayer[i]), 4.5).r * edge.x * edge.y;
      float flicker = 0.85 + 0.15 * sin(uTime * 9.0 + float(i) * 2.0 + q.y * 20.0);
      col = mix(col, col * 0.45, clamp(aura * 1.6, 0.0, 0.7) * min(g.w, 1.0));
      col += uGuideTint[i] * (line * 1.9 * flicker + aura * 0.8) * g.w;
    }
  }

  // --- the frame before this one, turned and drawn slightly larger, bleeds through ---------
  vec2 f = rot(uFbRot) * ((vUv - 0.5) * asp) * (1.0 - uFbZoom);
  vec3 prev = texture2D(tPrev, mirror(f / asp + 0.5)).rgb;
  col = mix(col, prev, uFeedback * keep);

  // --- what is left of the touch: glow, the negative, the flood of light -------------------
  col += vec3(1.0, 0.36, 0.06) * uEl[0] * nearTouch * 0.55 * keep;
  float negative = (1.0 - smoothstep(age * 0.9, age * 0.9 + 0.03, tr)) * uEl[4] * uNegative * keep;
  col = mix(col, vec3(1.0) - min(col, 1.0), negative);
  col += uEl[5] * exp(-tr * 2.2) * uFlood * keep;
  col += vec3(0.5, 1.0, 0.6) * facet * 0.08 * keep;

  col = hueShift(col, uHue);
  col = mix(col, vec3(1.0) - min(col, 1.0), uInvert);
  col += (hash21(vUv * uRes + fract(uTime) * 91.7) - 0.5) * uGrain * (0.25 + luma(col));
  col *= 1.0 - 0.32 * pow(length((vUv - 0.5) * 1.55), 2.6);
  // Above the knee a channel rolls off towards white and never reaches it (rollOff, light.ts).
  if (uKnee > 0.0) col /= 1.0 + max(col - uKnee, 0.0);
  gl_FragColor = vec4(clamp(col, 0.0, 8.0), 1.0);
}
`;

// Copies a finished frame. On screen, colorspace_fragment turns it into the screen's sRGB; into a
// render target (the still kept as S.memory) three compiles it for the target's colour space,
// the linear working space (0.187.0, WebGLPrograms.js line 217: `outputColorSpace` is
// `ColorManagement.workingColorSpace` for any render target that is not XR's), so the still
// is kept in linear light like every other texture a world samples.
const COPY_FRAG = glsl`
uniform sampler2D tDiffuse;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb, 1.0);
  #include <colorspace_fragment>
}
`;

// One pixel of the finished picture, as the screen shows it, for reading back.
const PICK_FRAG = glsl`
uniform sampler2D tDiffuse;
uniform vec2 uAt;
void main() {
  gl_FragColor = vec4(pow(clamp(texture2D(tDiffuse, uAt).rgb, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
}
`;

// The light of a still frame in this build, so the first frame is drawn as the rest are.
const STILL = light({ t: 0, bored: 0, pulse: 0, bass: 0, melt: 0, pale: 0 }, WHITEOUTS);

/** Worlds that fill the eye themselves (they can show another way of seeing); the rest get ink edges. */
/** The look's piece as eyeKeep takes it, filled each frame from S.piece. */
const hung: Frame = { x: 0.5, y: 0.5, w: 0, h: 0 };
const SEES_ITSELF: Record<WorldName, boolean> = { look: false, gallery: false, curved: true, fold: true, fourth: true, dip: false, pour: false };
/** How much each world lets the previous frame show through when nothing else is going on. */
const BASE_FEEDBACK: Record<WorldName, number> = { look: 0, gallery: 0, curved: 0.1, fold: 0.1, fourth: 0.14, dip: 0.14, pour: 0 };

class TripPass extends Pass {
  readonly trip: ShaderMaterial;
  private copy: ShaderMaterial;
  private pick: ShaderMaterial;
  private a: WebGLRenderTarget;
  private b: WebGLRenderTarget;
  private still: WebGLRenderTarget;
  private pickFailed = false;
  private picked = new WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
  private bytes = new Uint8Array(4);
  private picking = false;
  /** Set to keep the next finished frame as the memory of the world being left. */
  remember = false;

  constructor(paintTexture: Texture) {
    super("TripPass");
    const target = () => {
      const rt = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false, stencilBuffer: false });
      rt.texture.minFilter = LinearFilter;
      rt.texture.magFilter = LinearFilter;
      rt.texture.generateMipmaps = false;
      return rt;
    };
    this.a = target();
    this.b = target();
    this.still = target();
    this.still.setSize(960, 540);
    const flat = { vertexShader: FULLSCREEN_VERT, depthTest: false, depthWrite: false, toneMapped: false };
    this.trip = new ShaderMaterial({
      ...flat,
      fragmentShader: TRIP_FRAG,
      uniforms: {
        tInput: { value: null },
        tPrev: { value: null },
        tPaint: { value: paintTexture },
        uInk: { value: bank.ink },
        uPaintTexel: { value: new Vector2(1 / 1024, 1 / 1024) },
        uRes: { value: new Vector2(1, 1) },
        uPointer: { value: new Vector2() },
        uTouch: { value: new Vector3(0.5, 0.5, 99) },
        uEye: { value: new Vector4(0.5, 0.5, 0, 0) },
        uGuide: { value: guides.boxes },
        uGuideTint: { value: guides.tints },
        uGuideLayer: { value: guides.layers },
        uEl: { value: S.el },
        uTint: { value: new Color("#ffd23f") },
        uTime: { value: 0 },
        uAspect: { value: 1 },
        uMelt: { value: 0 },
        uFeedback: { value: 0 },
        uFbZoom: { value: 0.01 },
        uFbRot: { value: 0 },
        uKaleido: { value: 0 },
        uSegments: { value: 8 },
        uSwirl: { value: 0 },
        uSplit: { value: 0.003 },
        uHue: { value: 0 },
        uGrain: { value: 0.035 },
        uInvert: { value: 0 },
        uFlood: { value: STILL.flood },
        uNegative: { value: STILL.negative },
        uRing: { value: STILL.ring },
        uKnee: { value: STILL.knee },
        uPiece: { value: S.piece },
        uCalm: { value: 0 },
        uEyeKeep: { value: 1 },
      },
    });
    this.copy = new ShaderMaterial({ ...flat, fragmentShader: COPY_FRAG, uniforms: { tDiffuse: { value: null } } });
    this.pick = new ShaderMaterial({ ...flat, fragmentShader: PICK_FRAG, uniforms: { tDiffuse: { value: null }, uAt: { value: new Vector2(0.5, 0.5) } } });
    this.fullscreenMaterial = this.trip;
    S.memory.value = this.still.texture;
  }

  override render(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget, outputBuffer: WebGLRenderTarget): void {
    this.trip.uniforms.tInput.value = inputBuffer.texture;
    this.trip.uniforms.tPrev.value = this.b.texture;
    this.fullscreenMaterial = this.trip;
    renderer.setRenderTarget(this.a);
    renderer.render(this.scene, this.camera);

    this.copy.uniforms.tDiffuse.value = this.a.texture;
    this.fullscreenMaterial = this.copy;
    if (this.remember) {
      this.remember = false;
      renderer.setRenderTarget(this.still);
      renderer.render(this.scene, this.camera);
      S.remembered = true;
    }
    renderer.setRenderTarget(this.renderToScreen ? null : outputBuffer);
    renderer.render(this.scene, this.camera);

    // The colour under the pointer, or at the place the autopilot asks about, read back without
    // holding the frame up; the answer is handed back with the ask it is for.
    if (!this.picking) {
      const { x, y, ask } = whereToRead();
      this.pick.uniforms.tDiffuse.value = this.a.texture;
      (this.pick.uniforms.uAt.value as Vector2).set(x * 0.5 + 0.5, y * 0.5 + 0.5);
      this.fullscreenMaterial = this.pick;
      renderer.setRenderTarget(this.picked);
      renderer.render(this.scene, this.camera);
      renderer.setRenderTarget(null);
      this.picking = true;
      renderer
        .readRenderTargetPixelsAsync(this.picked, 0, 0, 1, 1, this.bytes)
        .then(() => colourRead(ask, this.bytes[0] / 255, this.bytes[1] / 255, this.bytes[2] / 255))
        // A failed read keeps the last colour read; it is said once, not every frame.
        .catch((error: unknown) => {
          if (!this.pickFailed) console.warn("fabulartor: a colour could not be read back from the picture", error);
          this.pickFailed = true;
        })
        .finally(() => {
          this.picking = false;
        });
    }

    // The frame just made becomes "the previous frame", and the picture of the site.
    [this.a, this.b] = [this.b, this.a];
    S.self.value = this.b.texture;
  }

  override setSize(width: number, height: number): void {
    this.a.setSize(width, height);
    this.b.setSize(width, height);
    (this.trip.uniforms.uRes.value as Vector2).set(width, height);
  }

  override dispose(): void {
    for (const target of [this.a, this.b, this.still, this.picked]) target.dispose();
    for (const m of [this.trip, this.copy, this.pick]) m.dispose();
    super.dispose();
  }
}

export function Post() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);

  const { composer, trip, bloom } = useMemo(() => {
    const composer = new EffectComposer(gl, { frameBufferType: HalfFloatType, multisampling: 0 });
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 0.78, luminanceSmoothing: 0.25, intensity: 0.55, radius: 0.78 });
    composer.addPass(new EffectPass(camera, bloom));
    const trip = new TripPass(paint.texture);
    composer.addPass(trip);
    return { composer, trip, bloom };
  }, [gl, scene, camera]);

  useEffect(() => () => composer.dispose(), [composer]);

  useEffect(() => {
    composer.setSize(size.width, size.height, false);
    paint.resize(size.width / size.height);
  }, [composer, size, dpr]);

  useEffect(() => {
    // A touch takes the colour it landed on (state.ts's tap). That colour is an element, and the element acts.
    const offTap = on("tap", () => {
      S.el[S.touch.element] = 1;
    });
    // A shift of dimension inside a world jolts the glass; leaving a world keeps a picture of it.
    const offShift = on("shift", () => {
      S.jolt = 1;
    });
    const offNext = on("next", () => {
      trip.remember = true;
    });
    return () => {
      offTap();
      offShift();
      offNext();
    };
  }, [trip]);

  // Priority 1: this replaces the automatic render, and runs after every world's own frame.
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    S.dt = dt;
    S.t += dt;
    tickInputs(dt);
    paint.update(dt);
    guides.update(dt);
    S.jolt = damp(S.jolt, 0, 0.3, dt);

    const u = trip.trip.uniforms;
    const here = WORLD_NAMES[S.world];
    const melt = Math.max(S.melt, S.jolt * 0.7);
    u.uTime.value = S.t;
    u.uAspect.value = S.aspect;
    (u.uPointer.value as Vector2).copy(S.pointer);
    (u.uPaintTexel.value as Vector2).set(1 / paint.canvas.width, 1 / paint.canvas.height);
    (u.uTouch.value as Vector3).set(S.touch.uv.x, S.touch.uv.y, S.touch.age);
    (u.uEye.value as Vector4).set(S.eyeAt.x, S.eyeAt.y, S.eye * 0.75, SEES_ITSELF[here] ? 0 : 1);
    (u.uTint.value as Color).set(S.palette[0] ?? "#ffd23f");
    u.uMelt.value = melt;
    u.uCalm.value = 1 - clamp(melt);
    hung.x = S.piece.x;
    hung.y = S.piece.y;
    hung.w = S.piece.z;
    hung.h = S.piece.w;
    u.uEyeKeep.value = eyeKeep(S.eyeAt, hung, u.uCalm.value);
    u.uFeedback.value = damp(u.uFeedback.value, clamp(BASE_FEEDBACK[here] + S.bored * 0.35 + melt * 0.9 + S.pulse * 0.1 + S.shake * 0.3, 0, 0.94), 0.12, dt);
    u.uFbZoom.value = 0.012 + S.bass * 0.04 + melt * 0.03 + Math.sin(S.t * 0.13) * 0.006;
    u.uFbRot.value = Math.sin(S.t * 0.071) * 0.012 + melt * 0.05 + S.swirl * 0.03;
    // The window's shape picks the kaleidoscope's symmetry; it folds in when the site is bored
    // or the pointer is shaken hard.
    u.uSegments.value = S.aspect > 1.9 ? 12 : S.aspect > 1.05 ? 8 : 6;
    u.uKaleido.value = damp(u.uKaleido.value, clamp((S.bored - 0.45) * 2.2 + (S.shake - 0.5) * 2), 0.5, dt);
    u.uSwirl.value = melt * 2.6 + S.pulse * 0.2;
    u.uSplit.value = 0.0025 + S.pulse * 0.012 + S.energy * 0.004 + melt * 0.03 + S.treble * 0.02;
    // A sung note tints everything by where it sits in the octave.
    u.uHue.value = S.hue + Math.sin(S.t * 0.05) * 0.02 + S.bored * Math.sin(S.t * 0.21) * 0.25 + (S.mic > 0.3 ? (S.pitch - 0.5) * 0.3 * S.mic : 0);
    const lit = light({ t: S.t, bored: S.bored, pulse: S.pulse, bass: S.bass, melt, pale: S.el[5] }, WHITEOUTS);
    u.uInvert.value = damp(u.uInvert.value, lit.invert, 0.8, dt);
    bloom.intensity = lit.bloom;
    u.uFlood.value = lit.flood;
    u.uNegative.value = lit.negative;
    u.uRing.value = lit.ring;
    u.uKnee.value = lit.knee;

    // An eye held open long enough swallows the view: through it is somewhere else.
    if (S.eye > 0.97) {
      S.eye = 0;
      S.dwell = 0;
      S.eyeSpent = true;
      emit("next");
    }
    composer.render(dt);
  }, 1);

  return null;
}
