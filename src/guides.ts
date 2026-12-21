// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The guides. The ink figures, set loose on the glass as beings made of light. They wander,
// come closer when the pointer rests, shy from it when it rushes, rise and fall with a sung
// note, and now and then say something. What they say is half riddle and half instruction:
// it is how the site tells a visitor what can be done here without a manual. Touch one and it
// speaks, then opens the way to somewhere else.
import { Color, Vector4 } from "three";
import { N_INK } from "./art";
import { godel } from "./godel";
import { MANNER } from "./manner";
import { askShift, clamp, damp, emit, on, S, WORLD_NAMES, type WorldName } from "./state";

/** Said anywhere. */
const ANYWHERE = [
  "the wall you fear is a door. keep going.",
  "what you touch, touches back. try the red. then the blue.",
  "rest your hand on one spot. something opens.",
  "press down on one spot and do not let go. fall through.",
  "every letter turns a different dial. spell something.",
  "draw a circle with your hand. watch what turns with it.",
  "you came in through a colour. leave through a sound.",
  "do not look for the way out. look for the way through.",
  "tab: the same place, seen without its skin.",
  "nothing here is hidden. you are standing on it.",
  "say it with the keys: zoom back camera.",
  "sing one note and hold it. it knows which one.",
  "listen with your hand.",
  "shake it. it does not mind.",
  "your number grew. it is about you. it cannot be checked here.",
];

/** Said in one world: mostly true things about that place. */
const HERE: Record<WorldName, string[]> = {
  look: [
    "touch the picture. its own lines light up.",
    "scroll into it. it is all still there.",
    "touch beside the picture. another one hangs.",
    "the picture hangs in its own shape. only a melt or a shift's jolt bends the glass over it.",
  ],
  gallery: [
    "touch a painting. you will fall into it.",
    "now and then a picture here is this page, looking back.",
    "the spiral is a straight line that remembers.",
    "circle your hand. the spiral winds the way you do.",
  ],
  curved: [
    "turn four corners here. you are not back where you began.",
    "touch one wall. you have repainted every room there is.",
    "fly straight. in the round space you are already behind yourself.",
    "there are five corners on every wall and it still fits.",
  ],
  fold: [
    "it is the same room. you are the one getting smaller.",
    "there is no outside. stop looking for it.",
    "touch it. it rings from where you touched.",
    "fly into the wall. the far side of the sphere is waiting.",
  ],
  fourth: [
    "this is one slice of a thing with four directions. turn it.",
    "circle your hand: that is the direction you do not have.",
    "it is not changing shape. you are seeing another side.",
  ],
  dip: [
    "it wears whatever was floating there when it went under.",
    "tap: the knife comes through. the inside is paintings all the way.",
    "the film is one painting. the forms are how it folds.",
  ],
  pour: [
    "stir it. it remembers what it was. give it a moment.",
    "press and drag: you are holding the can.",
    "the drawings come up for air. then they go.",
  ],
};

type Guide = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  layer: number;
  glow: number;
  want: number;
  phase: number;
  nextLayer: number;
  quiet: number;
};

const COUNT = 3;

class Guides {
  /** For the shader: where each guide is (xy in 0..1), how tall (z) and how bright (w). */
  readonly boxes = [new Vector4(), new Vector4(), new Vector4()];
  readonly layers = new Float32Array(COUNT);
  readonly tints = [new Color(), new Color(), new Color()];
  private list: Guide[] = [];
  private speakIn = 14;
  private said = 0;

  constructor() {
    for (let i = 0; i < COUNT; i++) {
      this.list.push({ x: 0.2 + 0.3 * i, y: 0.5, vx: 0, vy: 0, size: 0.3, layer: i * 7, glow: 0, want: 0, phase: i * 2.1, nextLayer: 20 + i * 9, quiet: 0 });
    }
    on("tap", (x, y) => this.touch(x * 0.5 + 0.5, y * 0.5 + 0.5));
  }

  private line(): string {
    // A world with no lines of its own borrows the ones said anywhere.
    const here = HERE[WORLD_NAMES[S.world]] ?? ANYWHERE;
    const pool = this.said % 2 === 0 ? here : ANYWHERE;
    this.said++;
    return pool[Math.floor(godel.pick(500 + this.said) * pool.length)];
  }

  private speak(g: Guide): void {
    // Kept away from the edges, so the words are never cut off on a narrow screen.
    const margin = S.aspect < 1 ? 0.3 : 0.18;
    emit("say", this.line(), clamp(g.x, margin, 1 - margin), clamp(g.y + g.size * 0.55, 0.16, 0.86));
    g.quiet = 7;
    this.speakIn = 22 + Math.random() * 16;
  }

  /** The shift or the next world a touched guide opens, a moment after the touch. */
  private after = 0;

  /** A tap on a guide: it speaks, flares, and the place shifts. */
  private touch(x: number, y: number): void {
    for (const g of this.list) {
      if (g.glow < 0.4) continue;
      const half = g.size * 0.5;
      if (Math.abs((x - g.x) * S.aspect) < half * 0.8 && Math.abs(y - g.y) < half) {
        this.speak(g);
        g.glow = 2.5;
        g.want = 0;
        g.nextLayer = 0.8;
        // One answer at a time: a second guide touched within the moment replaces the first's.
        window.clearTimeout(this.after);
        this.after = window.setTimeout(() => {
          if (Math.random() < 0.5) askShift("guide");
          else emit("next");
        }, 900);
        return;
      }
    }
  }

  update(dt: number): void {
    const count = S.mobile ? MANNER.guidesMobile : MANNER.guides;
    const px = S.pointer.x * 0.5 + 0.5;
    const py = S.pointer.y * 0.5 + 0.5;
    this.speakIn -= dt;
    this.list.forEach((g, i) => {
      const box = this.boxes[i];
      if (i >= count) {
        // Not shown (a phone shows fewer), so not touchable either.
        box.w = 0;
        g.glow = 0;
        return;
      }
      const t = S.t * (0.05 + 0.017 * i) + g.phase;
      // A slow wander of its own.
      let tx = 0.5 + 0.4 * Math.sin(t * 1.3 + Math.sin(t * 0.7) * 2);
      let ty = 0.5 + 0.3 * Math.cos(t * 1.1 + Math.cos(t * 0.5) * 2);
      // A held note lifts them to its place in the octave.
      if (S.mic > 0.25) ty = 0.15 + 0.7 * ((S.pitch + i * 0.33) % 1);
      const dx = (px - g.x) * S.aspect;
      const dy = py - g.y;
      const near = Math.hypot(dx, dy);
      // Curious about a pointer at rest, wary of one in a hurry.
      if (S.dwell > 0.4 && near > 0.16) {
        tx = g.x + (px - g.x) * 0.6;
        ty = g.y + dy * 0.6;
      }
      if (S.speed > 1.6 && near < 0.3) {
        g.vx -= (dx / (near + 0.01)) * dt * 1.4;
        g.vy -= (dy / (near + 0.01)) * dt * 1.4;
      }
      g.vx += (tx - g.x) * dt * 0.5;
      g.vy += (ty - g.y) * dt * 0.5;
      g.vx = damp(g.vx, 0, 0.7, dt);
      g.vy = damp(g.vy, 0, 0.7, dt);
      g.x = clamp(g.x + g.vx * dt, 0.06, 0.94);
      g.y = clamp(g.y + g.vy * dt + Math.sin(S.t * 1.7 + g.phase) * 0.0004 * (1 + S.mid * 6), 0.12, 0.88);

      // It fades out now and then and comes back as another drawing.
      g.nextLayer -= dt;
      if (g.nextLayer < 0) {
        g.want = 0;
        if (g.glow < 0.03) {
          g.layer = Math.floor(Math.random() * N_INK);
          g.size = 0.24 + Math.random() * 0.2;
          g.nextLayer = 18 + Math.random() * 25;
        }
      } else {
        g.want = 0.55 + 0.25 * Math.sin(S.t * 0.4 + g.phase) + S.treble * 0.6 + S.beat * 0.4;
      }
      // They step back while the visitor is busy flying, and come forward when things are still.
      const shy = 1 - 0.55 * clamp(S.energy * 1.2);
      g.glow = damp(g.glow, g.want * shy * (1 - S.melt), g.glow > g.want ? 0.5 : 1.2, dt);
      g.quiet -= dt;

      box.set(g.x, g.y, g.size * (1 + S.beat * 0.06) * Math.min(1, S.aspect * 1.3), g.glow);
      this.layers[i] = g.layer;
      this.tints[i].set(S.palette[(i * 2) % S.palette.length] ?? "#ffffff").lerp(WHITE, 0.45);
    });

    // Unprompted, one of them says something every half minute or so, if anyone is there.
    if (this.speakIn < 0 && S.idle < 20) {
      const awake = this.list.filter((g, i) => i < count && g.glow > 0.3 && g.quiet < 0);
      if (awake.length) this.speak(awake[Math.floor(Math.random() * awake.length)]);
      else this.speakIn = 4;
    }
  }
}

const WHITE = new Color("#ffffff");

export const guides = new Guides();
