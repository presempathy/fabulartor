// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The Dip. A sheet of one of the paintings floats on the surface, marbling slowly, the way
// paint floats on water for a hydro dip. Forms go down through it and come up wearing it. The
// coat is worked out the way the real thing lays down: the film lands flat on whatever faces
// it, and on the sides it is drawn in from round about and slides down the form, so the
// picture wraps over edges without a seam and stretches where the form is steep. Each form
// keeps the piece of film it took until its next plunge, while the sheet moves on.
// Inside, the forms are not hollow and not one colour: they are cut from the solid block of
// up to sixty-four paintings (a 3D texture), which a knife shows when it passes through.
//   pointer: look round       wheel / pinch: nearer, further     circle the pointer: stir the film
//   tap: the knife passes through everything, and the colour touched does its work
//   space: every form plunges at once    letters: film scale, marbling, pace, gloss, stretch ...
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  BackSide,
  BoxGeometry,
  Color,
  ConeGeometry,
  DoubleSide,
  IcosahedronGeometry,
  Matrix4,
  OctahedronGeometry,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  TorusKnotGeometry,
  Vector3,
  Vector4,
  type BufferGeometry,
  type IUniform,
  type Mesh,
  type Texture,
} from "three";
import { MarchingCubes } from "three-stdlib";
import { ART, bank } from "../art";
import { COMMON, glsl } from "../glsl";
import { nextPiece, setPalette, Slot } from "../slots";
import { clamp, damp, on, S } from "../state";

const DEPTH = ART.volume.depth;
const BODIES = 8;

// The film: where a point of the surface (x, z) reads the floating painting, at film time t.
// The same function gives a form its coat, at the time it went under.
const FILM = glsl`
uniform float uMarble, uFilmScale, uStir;
vec2 film(vec2 p, float t) {
  vec2 q = p * uFilmScale;
  float turn = uStir * exp(-dot(p, p) * 0.006);
  q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * q;
  q += uMarble * 0.35 * vec2(sin(q.y * 1.7 + t * 0.13), cos(q.x * 1.3 - t * 0.11));
  q += uMarble * 0.18 * vec2(sin(q.y * 3.9 - t * 0.17 + 1.3), cos(q.x * 4.3 + t * 0.19));
  q += uMarble * 0.07 * vec2(sin(q.y * 9.1 + t * 0.23), cos(q.x * 8.7 - t * 0.21));
  return q;
}
// A painting of any shape, repeated edge to edge in a mirror so it never shows a seam.
vec2 sheet(vec2 q, float aspect) {
  vec2 uv = q * (aspect > 1.0 ? vec2(1.0 / aspect, 1.0) : vec2(1.0, aspect)) * 0.5 + 0.5;
  return 1.0 - abs(1.0 - mod(uv, 2.0));
}
`;

const VERT = glsl`
uniform mat4 uDipMatrix;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vDip;
varying vec3 vDipNormal;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  // Where this point was, and which way it faced, as the form went through the film.
  vDip = (uDipMatrix * vec4(position, 1.0)).xyz;
  vDipNormal = normalize(mat3(uDipMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const SOLID = glsl`
precision highp sampler3D;
precision highp sampler2DArray;
uniform sampler3D uVol;
uniform sampler2DArray uColor;
uniform sampler2D uCoat;
uniform float uOrder[${DEPTH}];
uniform vec3 uScale, uOffset, uTint;
uniform vec4 uPlane;
uniform float uTime, uCoatAspect, uDipTime, uDipTop, uStretch, uGloss, uLive, uFilmTime;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vDip;
varying vec3 vDipNormal;
${COMMON}
${FILM}

// The inside: the block at a point in space. The two paintings nearest that depth, blended,
// with a thin seam where one layer gives way to the next.
vec3 solid(vec3 P) {
  vec3 q = P * uScale + uOffset;
  float m = 1.0 - abs(1.0 - mod(q.z, 2.0));
  float s = m * ${DEPTH}.0 - 0.5;
  float i0 = clamp(floor(s), 0.0, ${DEPTH - 1}.0);
  float i1 = min(i0 + 1.0, ${DEPTH - 1}.0);
  float f = clamp(s - i0, 0.0, 1.0);
  vec3 a = texture(uColor, vec3(q.xy, uOrder[int(i0)])).rgb;
  vec3 b = texture(uColor, vec3(q.xy, uOrder[int(i1)])).rgb;
  vec3 c = mix(a, b, smoothstep(0.3, 0.7, f));
  c = mix(c, texture(uVol, q).rgb, 0.18);
  c *= 1.0 - 0.55 * (1.0 - smoothstep(0.0, 0.12, abs(f - 0.5)));
  return c;
}

void main() {
  float side = dot(vWorld, uPlane.xyz) - uPlane.w;
  vec3 view = normalize(cameraPosition - vWorld);
  vec3 N = normalize(vNormal);
  vec3 light = normalize(vec3(0.45, 0.8, 0.4));
  // Both looks are sampled for every pixel, before the branch that picks one: a texture's level
  // of detail comes from derivatives, which are defined only where the four pixels of a quad
  // take the same path, and which side of a form faces the camera differs from pixel to pixel.
  // Looking into a form the knife has opened: the block, where the knife passes.
  vec3 rd = -view;
  float across = dot(rd, uPlane.xyz);
  // A view along the knife's plane never meets it: show the block where the form is.
  vec3 cut = abs(across) < 1e-4 ? vWorld : cameraPosition + rd * ((uPlane.w - dot(cameraPosition, uPlane.xyz)) / across);
  vec3 inside = solid(cut);
  // The coat. A form with a fixed shape wears the film as it was when it went under; a form
  // that is still liquid wears the film as it is now.
  vec3 P = mix(vDip, vWorld, uLive);
  vec3 Nd = normalize(mix(vDipNormal, N, uLive));
  float steep = length(Nd.xz);
  // On the sides the film is drawn in from outside and slides down: the further down the form,
  // the further out on the sheet it came from.
  vec2 f = P.xz + Nd.xz / max(steep, 1e-3) * max(0.0, uDipTop - P.y) * uStretch * smoothstep(0.0, 0.5, steep);
  vec3 art = texture(uCoat, sheet(film(f, mix(uDipTime, uFilmTime, uLive)), uCoatAspect)).rgb;
  // What the knife has cut away is gone; discarded only now, after both samples, for the same reason.
  if (side > 0.0) discard;
  vec3 col;
  if (!gl_FrontFacing) {
    col = inside * 1.15;
  } else {
    float diff = max(dot(N, light), 0.0);
    float spec = pow(max(dot(N, normalize(light + view)), 0.0), 60.0);
    float rim = pow(1.0 - max(dot(N, view), 0.0), 3.0);
    // Fresh from the dip it is wet: darker and shinier just above the surface.
    float wet = (1.0 - smoothstep(0.0, 1.4, vWorld.y));
    col = art * (0.42 + 0.7 * diff) * (1.0 - 0.25 * wet);
    col += vec3(1.0) * spec * (0.5 + wet) * uGloss + textureLod(uVol, reflect(-view, N) * 0.3 + uOffset, 2.5).rgb * rim * 0.55 * uGloss;
  }
  // The knife's edge glows where it meets a surface.
  col += uTint * (1.0 - smoothstep(0.0, 0.06, -side)) * 1.4;
  gl_FragColor = vec4(col, 1.0);
}
`;

const FILM_VERT = glsl`
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FILM_FRAG = glsl`
precision highp sampler3D;
uniform sampler2D uA, uB;
uniform sampler3D uVol;
uniform float uAspectA, uAspectB, uMix, uFilmTime, uTime, uGloss;
uniform vec4 uBody[${BODIES}];
uniform vec3 uOffset, uTint;
varying vec3 vWorld;
${COMMON}
${FILM}
void main() {
  vec2 p = vWorld.xz;
  vec2 q = film(p, uFilmTime);
  vec3 art = mix(texture(uA, sheet(q, uAspectA)).rgb, texture(uB, sheet(q, uAspectB)).rgb, uMix);

  // Rings spread from wherever a form is passing through the surface.
  vec2 slope = vec2(0.0);
  float edge = 0.0;
  for (int i = 0; i < ${BODIES}; i++) {
    vec4 b = uBody[i];
    vec2 d = p - b.xy;
    float r = length(d);
    float wave = sin((r - b.z) * 5.0 - uTime * 4.0) * exp(-max(r - b.z, 0.0) * 0.55) * b.w;
    slope += d / (r + 1e-3) * wave * 0.35;
    edge += (1.0 - smoothstep(0.0, 0.35, abs(r - b.z))) * b.w;
  }
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  vec3 view = normalize(cameraPosition - vWorld);
  vec3 light = normalize(vec3(0.45, 0.8, 0.4));
  float spec = pow(max(dot(N, normalize(light + view)), 0.0), 90.0);
  float fresnel = pow(1.0 - max(dot(N, view), 0.0), 4.0);
  vec3 sky = textureLod(uVol, reflect(-view, N) * 0.3 + uOffset * 0.6, 2.0).rgb;
  vec3 col = art * (0.8 + 0.25 * dot(N, light)) * (1.0 - 0.35 * clamp(edge, 0.0, 1.0));
  col += spec * uGloss + sky * sky * fresnel * 1.2 * uGloss;
  // Far off, the sheet goes into the sky's own colour, so there is no edge to the world.
  vec3 d = -view;
  vec3 ha = textureLod(uVol, d * 0.7 + uOffset * 0.6 + vec3(0.0, 0.0, uTime * 0.004), 1.5).rgb;
  vec3 hb = textureLod(uVol, d.zxy * 0.4 - uOffset * 0.4, 3.0).rgb;
  vec3 horizon = ha * 0.6 + hb * 0.4;
  horizon = horizon * horizon * 1.5 * (0.55 + 0.45 * d.y);
  col = mix(col, horizon, smoothstep(16.0, 60.0, length(vWorld.xz - cameraPosition.xz)));
  gl_FragColor = vec4(col, 1.0);
}
`;

const SKY = glsl`
precision highp sampler3D;
uniform sampler3D uVol;
uniform vec3 uOffset;
uniform float uTime;
varying vec3 vWorld;
void main() {
  vec3 d = normalize(vWorld);
  // Far away the block is only colour: read it coarsely, twice, and let the two drift apart.
  vec3 a = textureLod(uVol, d * 0.7 + uOffset * 0.6 + vec3(0.0, 0.0, uTime * 0.004), 1.5).rgb;
  vec3 b = textureLod(uVol, d.zxy * 0.4 - uOffset * 0.4, 3.0).rgb;
  vec3 c = a * 0.6 + b * 0.4;
  gl_FragColor = vec4(c * c * 1.5 * (0.55 + 0.45 * d.y), 1.0);
}
`;

type Uniforms = Record<string, IUniform>;

/** The material of a dipped form. `live` is 1 for a form that is still liquid. */
function coat(shared: Uniforms, first: Texture, live: number): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: SOLID,
    side: DoubleSide,
    uniforms: {
      ...shared,
      uCoat: { value: first },
      uCoatAspect: { value: 1 },
      uDipMatrix: { value: new Matrix4() },
      uDipTime: { value: 0 },
      uDipTop: { value: 2 },
      uLive: { value: live },
    },
  });
}

type Body = {
  geometry: BufferGeometry;
  material: ShaderMaterial;
  x: number;
  z: number;
  radius: number;
  pace: number;
  phase: number;
  spin: Vector3;
  under: boolean;
  dipped: boolean;
  cross: number;
  plunge: number;
};

export function Dip() {
  const camera = useThree((s) => s.camera);
  const meshes = useRef<(Mesh | null)[]>([]);
  const slots = useMemo(() => [new Slot(nextPiece()), new Slot(nextPiece())], []);
  const run = useRef({ filmTime: 0, mix: 0, mixing: false, since: 0, knife: 60, knifeGo: 0, yaw: 0, pitch: 0, dist: 17, stir: 0, w: 0.1, paletteIn: 0 });
  const knife = useMemo(() => new Vector3(), []);

  const shared = useMemo<Uniforms>(
    () => ({
      uVol: { value: bank.volume },
      uColor: { value: bank.color },
      uOrder: { value: ART.volume.order },
      uScale: { value: new Vector3(0.16, 0.16, 0.05) },
      uOffset: { value: new Vector3(0.3, 0.2, 0.1) },
      uTint: { value: new Color("#ffd23f") },
      uPlane: { value: new Vector4(0, 0, 1, 60) },
      uTime: { value: 0 },
      uFilmTime: { value: 0 },
      uMarble: { value: 1 },
      uFilmScale: { value: 0.11 },
      uStir: { value: 0 },
      uStretch: { value: 1 },
      uGloss: { value: 1 },
    }),
    [],
  );

  const film = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: FILM_VERT,
        fragmentShader: FILM_FRAG,
        uniforms: {
          ...shared,
          uA: slots[0].uniform,
          uB: slots[1].uniform,
          uAspectA: { value: 1 },
          uAspectB: { value: 1 },
          uMix: { value: 0 },
          uBody: { value: Array.from({ length: BODIES }, () => new Vector4(0, 0, 1, 0)) },
        },
      }),
    [shared, slots],
  );
  const sky = useMemo(() => new ShaderMaterial({ vertexShader: FILM_VERT, fragmentShader: SKY, uniforms: shared, side: BackSide, depthWrite: false }), [shared]);

  const bodies = useMemo<Body[]>(() => {
    const shapes: BufferGeometry[] = [
      new TorusKnotGeometry(1.15, 0.42, S.mobile ? 120 : 220, S.mobile ? 16 : 28),
      new IcosahedronGeometry(1.5, 1),
      new BoxGeometry(2.1, 2.1, 2.1, 1, 1, 1),
      new TorusGeometry(1.25, 0.55, 28, 72),
      new OctahedronGeometry(1.7, 0),
      new ConeGeometry(1.25, 2.6, 48),
      new SphereGeometry(1.35, 48, 32),
      new TorusKnotGeometry(1.0, 0.3, S.mobile ? 120 : 200, 20, 3, 5),
    ];
    return shapes.map((geometry, i) => {
      const angle = (i / shapes.length) * Math.PI * 2 + 0.3;
      const ring = 5.2 + (i % 2) * 3.1;
      return {
        geometry,
        material: coat(shared, slots[0].uniform.value, 0),
        x: Math.cos(angle) * ring,
        z: Math.sin(angle) * ring,
        radius: 1.9,
        pace: 0.26 + 0.07 * ((i * 5) % 4),
        phase: i * 1.9,
        spin: new Vector3(0.13 + 0.04 * i, 0.11 + 0.03 * ((i * 3) % 5), 0.07),
        under: false,
        dipped: false,
        cross: 0,
        plunge: 0,
      };
    });
  }, [shared, slots]);

  // A liquid form in the middle: it rises out of the film and is still part of it.
  const blobs = useMemo(() => {
    const mc = new MarchingCubes(S.mobile ? 22 : 30, coat(shared, slots[0].uniform.value, 1), false, false, 40000);
    mc.scale.setScalar(4.2);
    mc.position.set(0, 1.4, 0);
    mc.frustumCulled = false;
    mc.isolation = 70;
    return mc;
  }, [shared, slots]);

  useEffect(
    () => () => {
      for (const b of bodies) {
        b.geometry.dispose();
        b.material.dispose();
      }
      blobs.geometry.dispose();
      (blobs.material as ShaderMaterial).dispose();
      film.dispose();
      sky.dispose();
    },
    [bodies, blobs, film, sky],
  );

  useEffect(() => {
    const r = run.current;
    const offTap = on("tap", () => {
      // The knife comes through once.
      if (r.knifeGo <= 0) r.knifeGo = 1;
    });
    const offShift = on("shift", () => {
      for (const b of bodies) b.plunge = 1;
    });
    return () => {
      offTap();
      offShift();
    };
  }, [bodies]);

  useFrame(() => {
    const r = run.current;
    const dt = S.dt;
    const t = S.t;
    const sp = S.spell;
    const u = shared;

    // The sheet drifts on; every so often it has become the next painting.
    r.filmTime += dt * (1 + sp[7] * 3 + S.mid * 4) * 1.6;
    r.since += dt;
    // The next picture is in, or will not come (its average colour is used instead).
    if (!r.mixing && r.since > 22 && (slots[1].ready || slots[1].missing)) r.mixing = true;
    if (r.mixing) {
      r.mix = Math.min(1, r.mix + dt / 6);
      if (r.mix >= 1) {
        const [first, second] = slots;
        first.uniform.value = second.uniform.value;
        first.piece = second.piece;
        first.aspect = second.aspect;
        second.set(nextPiece());
        r.mix = 0;
        r.mixing = false;
        r.since = 0;
      }
    }
    r.stir += (S.swirl * 1.2 + S.el[3] * 0.8) * dt;
    r.w += dt * (0.006 + S.bass * 0.2);
    u.uTime.value = t;
    u.uFilmTime.value = r.filmTime;
    u.uMarble.value = clamp(1 + sp[1] * 1.2 + S.el[2] * 0.8, 0.1, 3);
    u.uFilmScale.value = 0.11 * Math.exp(sp[0] * 0.8);
    u.uStir.value = r.stir;
    u.uStretch.value = clamp(1 + sp[4] * 1.2, 0, 3);
    u.uGloss.value = clamp(1 + sp[3] + S.el[5], 0.2, 2.5);
    (u.uOffset.value as Vector3).set(0.3 + Math.sin(t * 0.05) * 0.3, 0.2 + t * 0.012, r.w);
    film.uniforms.uMix.value = r.mix;
    film.uniforms.uAspectA.value = slots[0].aspect;
    film.uniforms.uAspectB.value = slots[1].aspect;

    // The knife is parked far off; a tap sends it through and back out.
    if (r.knifeGo > 0) {
      r.knifeGo = Math.max(0, r.knifeGo - dt / 3.2);
      r.knife = 9 * Math.cos((1 - r.knifeGo) * Math.PI * 2) + 7;
    } else {
      r.knife = damp(r.knife, 60, 0.4, dt);
    }
    const n = knife.set(Math.sin(r.yaw + t * 0.05 + sp[5]), 0.25, Math.cos(r.yaw + t * 0.05 + sp[5])).normalize();
    (u.uPlane.value as Vector4).set(n.x, n.y, n.z, r.knife);

    // The forms: down through the film and up again, each at its own pace.
    const filmNow = slots[r.mix > 0.5 ? 1 : 0];
    bodies.forEach((b, i) => {
      const mesh = meshes.current[i];
      if (!mesh) return;
      b.plunge = damp(b.plunge, 0, 0.9, dt);
      const wave = Math.sin(t * (b.pace + sp[2] * 0.2) + b.phase);
      const y = 0.9 + 3.1 * wave - b.plunge * 6 + S.beat * 0.25;
      mesh.position.set(b.x, y, b.z);
      mesh.scale.setScalar(1 + sp[6] * 0.35 + S.el[1] * 0.15);
      const top = y + b.radius;
      if (!b.under && top < -0.15) {
        // Under. It turns over out of sight and takes the film that is above it now.
        b.under = true;
        b.dipped = true;
        mesh.rotation.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
        mesh.updateMatrixWorld();
        const m = b.material.uniforms;
        (m.uDipMatrix.value as Matrix4).copy(mesh.matrixWorld);
        m.uDipTime.value = r.filmTime;
        m.uDipTop.value = top;
        m.uCoat.value = filmNow.uniform.value;
        m.uCoatAspect.value = filmNow.aspect;
      } else if (b.under && y - b.radius > 0.2) {
        b.under = false;
      }
      if (!b.dipped) {
        // Not yet under for the first time: it wears the film as it is now, where it stands.
        mesh.updateMatrixWorld();
        const m = b.material.uniforms;
        (m.uDipMatrix.value as Matrix4).copy(mesh.matrixWorld);
        m.uDipTime.value = r.filmTime;
        m.uDipTop.value = top;
        m.uCoat.value = filmNow.uniform.value;
        m.uCoatAspect.value = filmNow.aspect;
      }
      if (!b.under) {
        mesh.rotation.x += b.spin.x * dt * 0.4;
        mesh.rotation.y += b.spin.y * dt * 0.4;
      }
      b.cross = damp(b.cross, Math.abs(y) < b.radius ? 1 : 0, 0.25, dt);
      (film.uniforms.uBody.value as Vector4[])[i].set(b.x, b.z, Math.sqrt(Math.max(0.05, b.radius * b.radius - y * y)) * 0.8, b.cross);
    });

    blobs.reset();
    for (let i = 0; i < 7; i++) {
      const k = i * 1.7;
      blobs.addBall(
        0.5 + 0.22 * Math.sin(t * 0.43 + k) * Math.cos(t * 0.21 + k * 2),
        0.42 + 0.24 * Math.cos(t * 0.37 + k * 1.3),
        0.5 + 0.22 * Math.sin(t * 0.29 + k * 0.7) * Math.cos(t * 0.33 + k),
        0.55 + S.bass * 0.4,
        12,
      );
    }
    blobs.update();
    const live = (blobs.material as ShaderMaterial).uniforms;
    live.uCoat.value = filmNow.uniform.value;
    live.uCoatAspect.value = filmNow.aspect;
    live.uDipTop.value = 5;

    r.paletteIn -= dt;
    if (r.paletteIn < 0) {
      r.paletteIn = 3;
      setPalette(filmNow.piece);
      (u.uTint.value as Color).set(S.palette[0]);
    }

    // The view circles slowly, a little above the surface; the pointer leans it.
    r.yaw = damp(r.yaw, S.pointer.x * 0.9, 0.5, dt);
    r.pitch = damp(r.pitch, S.pointer.y * 0.28, 0.5, dt);
    r.dist = clamp(r.dist - S.depthVel * dt * 6, 8, 30);
    const theta = t * 0.045 + r.yaw;
    const phi = 1.2 - r.pitch;
    camera.position.set(Math.sin(phi) * Math.sin(theta) * r.dist, Math.cos(phi) * r.dist + 1, Math.sin(phi) * Math.cos(theta) * r.dist);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 1.3, 0);
  });

  return (
    <>
      <mesh material={sky} scale={400} frustumCulled={false}>
        <sphereGeometry args={[1, 24, 16]} />
      </mesh>
      <mesh material={film} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[700, 700, 1, 1]} />
      </mesh>
      {bodies.map((b, i) => (
        <mesh
          key={i}
          geometry={b.geometry}
          material={b.material}
          ref={(mesh) => {
            meshes.current[i] = mesh;
          }}
        />
      ))}
      <primitive object={blobs} />
    </>
  );
}
