// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// A world shows a few full pictures at a time. A slot holds one: it starts as the piece's
// average colour, becomes the picture when that has loaded, and can be given another piece
// later. Shaders read `uniform.value`; it always points at something drawable.
import type { Texture } from "three";
import { ART, bank, paletteOf, wrapColor } from "./art";
import { godel } from "./godel";
import { S, stride } from "./state";

export class Slot {
  readonly uniform: { value: Texture };
  piece = -1;
  aspect = 1;
  /** True once the picture itself (not its average colour) is showing. */
  ready = false;
  private wanted = -1;

  constructor(piece: number) {
    this.uniform = { value: bank.blank(wrapColor(piece)) };
    this.set(piece);
  }

  /**
   * Show what `other` shows, as if it had been asked for here: a picture still on its way to
   * this slot is no longer wanted. The texture stays the bank's (which frees it only once it is
   * among the least recently wanted, and three uploads a freed texture again if it is drawn).
   */
  take(other: Slot): void {
    this.uniform.value = other.uniform.value;
    this.piece = this.wanted = other.piece;
    this.aspect = other.aspect;
    this.ready = other.ready;
  }

  set(piece: number): void {
    const i = wrapColor(piece);
    this.wanted = i;
    if (i !== this.piece) this.ready = false;
    if (this.piece < 0) {
      this.piece = i;
      this.aspect = ART.color[i].a;
    }
    bank.hero(i, (texture) => {
      if (this.wanted !== i) return; // asked for another piece in the meantime
      this.uniform.value = texture;
      this.piece = i;
      this.aspect = ART.color[i].a;
      this.ready = true;
    });
  }
}

let cursor = -1;

/** The next piece in a walk through all of them, starting where the visitor's number says. */
export function nextPiece(): number {
  // A piece the visitor chose (by diving into it) goes first.
  if (S.focus >= 0) {
    const chosen = S.focus;
    S.focus = -1;
    return wrapColor(chosen);
  }
  if (cursor < 0) cursor = Math.floor(godel.pick(0) * ART.color.length);
  cursor += stride(ART.color.length);
  return wrapColor(cursor);
}

/** Make piece `i` the source of the paint colours. */
export function setPalette(i: number): void {
  S.palette = paletteOf(i);
}
