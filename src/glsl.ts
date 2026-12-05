// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// Shader pieces more than one world uses.
//
// Every shader here is a three.js ShaderMaterial with no `glslVersion`, and is written in the
// GLSL ES 1.00 words (`varying`, `texture2D`, `gl_FragColor`) alongside GLSL ES 3.00 ones
// (`sampler2DArray`, `texture`, `textureLod`, `textureGrad`). That compiles because three
// (0.187.0, src/renderers/webgl/WebGLProgram.js, from line 763) gives every material that is
// not a RawShaderMaterial `#version 300 es` and defines the old words as the new:
//     versionString = '#version 300 es\n';
//     '#define varying in', 'layout(location = 0) out highp vec4 pc_fragColor;',
//     '#define gl_FragColor pc_fragColor', '#define texture2D texture', ...
// Setting `glslVersion: GLSL3` would drop the `gl_FragColor` define and break them, so it is
// left unset; a shader that wants to declare its own output can set it and write `out`.

/** Marks a template string as GLSL for editors; returns it unchanged. */
export const glsl = (strings: TemplateStringsArray, ...values: (string | number)[]) =>
  strings.reduce((out, s, i) => out + s + (values[i] ?? ""), "");

export const COMMON = glsl`
#define PI 3.14159265359
#define TAU 6.28318530718

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 hash31(float p) {
  vec3 p3 = fract(vec3(p) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}

float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}

// Turn a colour round the grey axis by a fraction of a full turn.
vec3 hueShift(vec3 c, float turns) {
  const vec3 k = vec3(0.57735);
  float ca = cos(turns * TAU), sa = sin(turns * TAU);
  return c * ca + cross(k, c) * sa + k * dot(k, c) * (1.0 - ca);
}

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;

/** Vertex shader for a triangle that covers the screen, whatever the camera. */
export const FULLSCREEN_VERT = glsl`
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;
