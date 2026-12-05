// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// Small things more than one world needs.
import { BufferAttribute, BufferGeometry, type Material } from "three";

let shared: BufferGeometry | null = null;

/** One triangle big enough to cover the screen (cheaper than two that meet on a diagonal). */
export function triangle(): BufferGeometry {
  if (!shared) {
    shared = new BufferGeometry();
    shared.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  }
  return shared;
}

/** A world that is one shader over the whole screen draws itself on this. */
export function FullscreenTriangle({ material }: { material: Material }) {
  return <mesh frustumCulled={false} geometry={triangle()} material={material} renderOrder={-10} />;
}
