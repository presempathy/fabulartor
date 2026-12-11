// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// Asking a raymarched world questions without a second copy of its maths. The world's own
// shader is run for four pixels with `uProbe` set: it answers with a distance per pixel
// (packed into 8-bit colour), and the answer is read back without stalling the frame.
//   pixel 0: how far along the ray through the pointer the world is
//   pixel 1: how far straight ahead it is
//   pixel 2: how far the nearest surface is from where the camera stands
//   pixel 3: unused (the world's shader runs there too, and its answer is not read)
// A world that wants this includes PROBE_GLSL and handles `uProbe` in its main().
import { Mesh, OrthographicCamera, Scene, WebGLRenderTarget, type ShaderMaterial, type WebGLRenderer } from "three";
import { glsl } from "./glsl";
import { triangle } from "./worlds/parts";

export const PROBE_FAR = 64;

export const PROBE_GLSL = glsl`
uniform float uProbe;
uniform vec2 uProbePointer;
// A distance up to ${PROBE_FAR} units, spread over the four 8-bit channels.
vec4 packDistance(float d) {
  float v = clamp(d / ${PROBE_FAR}.0, 0.0, 0.999999);
  vec4 e = fract(v * vec4(1.0, 255.0, 65025.0, 16581375.0));
  e -= e.yzww * vec4(1.0 / 255.0, 1.0 / 255.0, 1.0 / 255.0, 0.0);
  return e;
}
`;

const scene = new Scene();
const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
let quad: Mesh | null = null;

export class RayProbe {
  /**
   * Distance along the pointer's ray, straight ahead, and from the camera to the nearest
   * surface. Until the first answer (`ready`), all three say nothing is near.
   */
  pointer = PROBE_FAR;
  ahead = PROBE_FAR;
  here = PROBE_FAR;
  /** True once at least one answer has come back. */
  ready = false;
  /**
   * True when the pointer's ray met something: a ray that meets nothing is answered with the far
   * distance, as near as four bytes hold it, and so is every ray before the first answer.
   */
  get touched(): boolean {
    return this.pointer < PROBE_FAR * 0.99;
  }
  private target = RayProbe.makeTarget();
  /** The question in flight: its number and when it was asked. Only its answer is taken. */
  private asked = 0;
  private askedAt = -Infinity;
  private busy = false;
  private failed = false;
  private disposed = false;

  private static makeTarget(): WebGLRenderTarget {
    return new WebGLRenderTarget(4, 1, { depthBuffer: false, stencilBuffer: false });
  }

  private unpack(b: Uint8Array, i: number): number {
    const o = i * 4;
    return (b[o] / 255 + b[o + 1] / 65025 + b[o + 2] / 16581375 + b[o + 3] / 4228250625) * PROBE_FAR;
  }

  /**
   * Ask now, unless the last answer is still on its way. Call before the frame is drawn. An
   * answer that has not come in a second is given up on, so a read that never settles cannot
   * stop the questions: its target is let go and a new one drawn into (a target is never drawn
   * into while it is being read), and the answer is ignored if it comes after all.
   */
  ask(gl: WebGLRenderer, material: ShaderMaterial): void {
    if (this.disposed) return;
    const now = performance.now();
    if (this.busy) {
      if (now - this.askedAt < 1000) return;
      this.target.dispose();
      this.target = RayProbe.makeTarget();
      this.busy = false;
    }
    if (!quad) {
      quad = new Mesh(triangle(), material);
      quad.frustumCulled = false;
      scene.add(quad);
    }
    quad.material = material;
    const before = gl.getRenderTarget();
    try {
      material.uniforms.uProbe.value = 1;
      gl.setRenderTarget(this.target);
      gl.render(scene, camera);
    } finally {
      // Whatever happened, the world draws itself normally and to where it was drawing.
      material.uniforms.uProbe.value = 0;
      gl.setRenderTarget(before);
    }
    const asked = ++this.asked;
    const bytes = new Uint8Array(16);
    this.busy = true;
    this.askedAt = now;
    gl.readRenderTargetPixelsAsync(this.target, 0, 0, 4, 1, bytes)
      .then(() => {
        if (this.disposed || asked !== this.asked) return;
        this.pointer = this.unpack(bytes, 0);
        this.ahead = this.unpack(bytes, 1);
        this.here = this.unpack(bytes, 2);
        this.ready = true;
      })
      // A lost context, say: the old answers stand, and it is said once. A read this probe let
      // go of itself (given up on after a second, or disposed) fails because its target went,
      // which is no news.
      .catch((error: unknown) => {
        if (this.disposed || asked !== this.asked) return;
        if (!this.failed) console.warn("fabulartor: a world's distances could not be read back", error);
        this.failed = true;
      })
      .finally(() => {
        if (asked === this.asked) this.busy = false;
      });
  }

  /** Let go of the target; an answer still on its way is then ignored. */
  dispose(): void {
    this.disposed = true;
    this.target.dispose();
  }
}
