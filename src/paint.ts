// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// Drip painting on the glass in front of everything. A hand holds a stick above the canvas;
// the thread of paint lags behind it on a spring, so it loops and overshoots the way poured
// enamel does: fast passes leave thin broken lines and flung droplets, slow ones leave pools,
// and pools run. The visitor's pointer is one hand. When they stop, two ghost hands take over.
// Colours come from the pieces on show (S.palette), with Pollock's black and white mixed in.
import { CanvasTexture, LinearFilter, SRGBColorSpace } from "three";
import { ghostHands } from "./manner";
import { clamp, S } from "./state";

type Hand = {
  /** Where the stick is, and where the paint thread lands, in canvas pixels. */
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  color: string;
  width: number;
  wet: number;
  placed: boolean;
  nextCan: number;
};

type Drip = { x: number; y: number; r: number; speed: number; color: string };

const SPRING = 70;
const DRAG = 7.5;

class Paint {
  readonly canvas = document.createElement("canvas");
  readonly texture: CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private hands: Hand[] = [];
  private drips: Drip[] = [];
  private fadeIn = 0;
  private dirty = false;

  constructor() {
    this.canvas.width = 16;
    this.canvas.height = 16;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) throw new Error("no 2D canvas");
    this.ctx = ctx;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.minFilter = LinearFilter;
    this.texture.magFilter = LinearFilter;
    this.texture.generateMipmaps = false;
    for (let i = 0; i < 3; i++) this.hands.push(this.hand());
  }

  private hand(): Hand {
    return { x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, color: "#000", width: 2, wet: 0, placed: false, nextCan: 0 };
  }

  private rand(): number {
    return Math.random();
  }

  /** Match the window's shape; what is already painted is stretched to fit. */
  resize(aspect: number): void {
    const h = S.mobile ? 520 : 760;
    const w = Math.min(1700, Math.round(h * aspect));
    if (w === this.canvas.width && h === this.canvas.height) return;
    const old = document.createElement("canvas");
    old.width = this.canvas.width;
    old.height = this.canvas.height;
    const copy = old.getContext("2d");
    if (!copy) throw new Error("no 2D canvas");
    copy.drawImage(this.canvas, 0, 0);
    const scaleX = w / this.canvas.width;
    const scaleY = h / this.canvas.height;
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx.drawImage(old, 0, 0, w, h);
    this.ctx.lineCap = "round";
    this.ctx.lineJoin = "round";
    // Everything in canvas pixels moves into the new ones: the hands, their speed, and the runs.
    for (const hand of this.hands) {
      hand.x *= scaleX;
      hand.px *= scaleX;
      hand.vx *= scaleX;
      hand.y *= scaleY;
      hand.py *= scaleY;
      hand.vy *= scaleY;
    }
    for (const drip of this.drips) {
      drip.x *= scaleX;
      drip.y *= scaleY;
      drip.r *= scaleY;
      drip.speed *= scaleY;
    }
    // The size changed: three sizes a texture's storage once, so it is let go and made anew at
    // the new size the next time the (dirty) canvas is uploaded.
    this.texture.dispose();
    this.dirty = true;
  }

  /** A can of paint: mostly the colours of the piece on show, sometimes black or white. */
  private can(): string {
    const r = this.rand();
    if (r < 0.16) return "#0b0b10";
    if (r < 0.27) return "#f6f1e6";
    return S.palette[Math.floor(this.rand() * S.palette.length)] ?? "#ff3d7f";
  }

  /** The visitor's own hand mostly paints with whatever colour it is over. */
  private canFor(hand: Hand): string {
    if (hand === this.hands[0] && Math.random() < 0.65) return `#${S.hover.getHexString()}`;
    return this.can();
  }

  private dot(x: number, y: number, r: number, color: string): void {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.4, r), 0, Math.PI * 2);
    ctx.fill();
    this.dirty = true;
  }

  /** A burst where something landed hard: a pool with a crown of flung droplets. `x`, `y` in -1..1. */
  splat(x: number, y: number, power = 1, color = this.can()): void {
    const { width: w, height: h } = this.canvas;
    const cx = (x * 0.5 + 0.5) * w;
    const cy = (0.5 - y * 0.5) * h;
    const size = h * 0.022 * power;
    for (let i = 0; i < 5; i++) {
      this.dot(cx + (this.rand() - 0.5) * size, cy + (this.rand() - 0.5) * size, size * (0.5 + this.rand() * 0.6), color);
    }
    const count = Math.round(26 * power);
    for (let i = 0; i < count; i++) {
      const angle = this.rand() * Math.PI * 2;
      const far = size * (1.4 + Math.pow(this.rand(), 2) * 9);
      const r = size * 0.32 * Math.pow(this.rand(), 2.2) + 0.6;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      this.dot(cx + dx * far, cy + dy * far, r, color);
      // A few droplets leave a tail pointing back at the impact.
      if (this.rand() < 0.3) {
        this.ctx.strokeStyle = color;
        this.ctx.lineWidth = r * 0.9;
        this.ctx.beginPath();
        this.ctx.moveTo(cx + dx * far, cy + dy * far);
        this.ctx.lineTo(cx + dx * far * 0.72, cy + dy * far * 0.72);
        this.ctx.stroke();
      }
    }
    if (power > 0.7) this.drips.push({ x: cx, y: cy + size * 0.5, r: size * 0.34, speed: h * 0.05, color });
  }

  /** A typed character, slapped on like a sign painter in a hurry. */
  glyph(char: string): void {
    const { width: w, height: h } = this.canvas;
    const ctx = this.ctx;
    const size = h * (0.25 + this.rand() * 0.45);
    const color = this.can();
    ctx.save();
    ctx.translate(w * (0.12 + this.rand() * 0.76), h * (0.2 + this.rand() * 0.6));
    ctx.rotate((this.rand() - 0.5) * 0.9);
    ctx.font = `900 ${size}px "Arial Black", Impact, "Helvetica Neue", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = size * 0.035;
    ctx.strokeStyle = color;
    ctx.strokeText(char, 0, 0);
    if (this.rand() < 0.45) {
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = color;
      ctx.fillText(char, 0, 0);
    }
    ctx.restore();
    this.dirty = true;
  }

  /** Wash most of the paint off (between worlds). */
  wash(amount: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = `rgba(0,0,0,${clamp(amount)})`;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.restore();
    this.dirty = true;
  }

  private drive(hand: Hand, tx: number, ty: number, flow: number, dt: number): void {
    const h = this.canvas.height;
    const ctx = this.ctx;
    hand.x = tx;
    hand.y = ty;
    if (!hand.placed) {
      hand.px = tx;
      hand.py = ty;
      hand.vx = hand.vy = 0;
      hand.placed = true;
      hand.color = this.canFor(hand);
    }
    if (S.t > hand.nextCan) {
      hand.color = this.canFor(hand);
      hand.nextCan = S.t + 1.2 + this.rand() * 3;
    }
    // The paint thread is pulled toward the stick and overshoots it.
    const steps = 2;
    const sub = dt / steps;
    for (let s = 0; s < steps; s++) {
      const ax = (hand.x - hand.px) * SPRING - hand.vx * DRAG;
      const ay = (hand.y - hand.py) * SPRING - hand.vy * DRAG;
      hand.vx += ax * sub;
      hand.vy += ay * sub;
      const nx = hand.px + hand.vx * sub;
      const ny = hand.py + hand.vy * sub;
      const speed = Math.hypot(hand.vx, hand.vy) / h; // canvas heights per second
      // The pour swells and thins on its own, as a tilted can does.
      const swell = 0.55 + 0.9 * Math.abs(Math.sin(S.t * 1.3 + hand.nextCan));
      const target = clamp((h * 0.021 * flow * swell) / (1 + speed * 4.2), 0.8, h * 0.034);
      hand.width += (target - hand.width) * 0.35;

      // A fast thread breaks into dashes.
      const broken = speed > 1.6 && this.rand() < (speed - 1.6) * 0.22;
      if (!broken) {
        ctx.strokeStyle = hand.color;
        ctx.lineWidth = hand.width;
        ctx.beginPath();
        ctx.moveTo(hand.px, hand.py);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        this.dirty = true;
      }
      // Speed flings droplets ahead of the line and to its sides.
      const fling = speed * speed * 0.7 * flow;
      if (this.rand() < fling) {
        const ahead = (0.03 + this.rand() * 0.16) * speed;
        const side = (this.rand() - 0.5) * 0.09 * (0.4 + speed);
        const inv = 1 / (Math.hypot(hand.vx, hand.vy) || 1);
        const dx = hand.vx * inv;
        const dy = hand.vy * inv;
        this.dot(nx + (dx * ahead - dy * side) * h, ny + (dy * ahead + dx * side) * h, h * 0.0016 * (1 + Math.pow(this.rand(), 3) * 5), hand.color);
      }
      // Lingering pools the paint; a full pool runs.
      if (speed < 0.12) {
        hand.wet += sub * flow;
        if (this.rand() < 0.5) this.dot(nx + (this.rand() - 0.5) * hand.width, ny + (this.rand() - 0.5) * hand.width, hand.width * (0.5 + hand.wet * 0.8), hand.color);
        if (hand.wet > 0.9) {
          this.drips.push({ x: nx, y: ny, r: hand.width * 0.45, speed: h * (0.03 + this.rand() * 0.05), color: hand.color });
          hand.wet = 0;
        }
      } else {
        hand.wet = Math.max(0, hand.wet - sub);
      }
      hand.px = nx;
      hand.py = ny;
    }
  }

  /** One frame of painting. */
  update(dt: number): void {
    const { width: w, height: h } = this.canvas;
    if (w < 32) return;
    const step = Math.min(dt, 1 / 30);

    // The visitor's hand paints whenever the pointer has moved lately; pressing pours more.
    const user = this.hands[0];
    if (S.moved < 0.6) {
      this.drive(user, (S.pointer.x * 0.5 + 0.5) * w, (0.5 - S.pointer.y * 0.5) * h, S.down ? 1.5 : 0.8, step);
    } else {
      user.placed = false;
    }

    // Left alone, the site paints itself; a loud room makes the ghosts wilder.
    const ghost = ghostHands(S.idle, S.bored, S.mic);
    for (let i = 1; i < this.hands.length; i++) {
      const hand = this.hands[i];
      if (ghost < 0.05) {
        hand.placed = false;
        continue;
      }
      const t = S.t * (0.23 + 0.11 * i) + i * 40;
      const flick = 0.5 + 0.5 * Math.sin(t * 0.9 + i);
      const gx = 0.5 + 0.44 * Math.sin(t * 1.3 + Math.sin(t * 0.7) * 2) * Math.cos(t * 0.41 + i);
      const gy = 0.5 + 0.42 * Math.cos(t * 1.1 + Math.cos(t * 0.53) * 2.2) * Math.sin(t * 0.37 + i * 2);
      const jx = Math.sin(t * 9 + i) * 0.05 * flick * (1 + S.treble * 3);
      const jy = Math.cos(t * 11 + i * 3) * 0.05 * flick * (1 + S.treble * 3);
      this.drive(hand, (gx + jx) * w, (gy + jy) * h, ghost * (0.5 + flick * 0.7), step);
    }

    // Runs follow whichever way is down.
    if (this.drips.length) {
      const ctx = this.ctx;
      const gx = S.gravity.x;
      const gy = -S.gravity.y;
      for (const d of this.drips) {
        const nx = d.x + gx * d.speed * step + Math.sin(d.y * 0.07) * 0.15;
        const ny = d.y + gy * d.speed * step;
        ctx.strokeStyle = d.color;
        ctx.lineWidth = d.r * 2;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        d.x = nx;
        d.y = ny;
        d.r *= 1 - 0.22 * step;
        d.speed *= 1 - 0.1 * step;
      }
      this.drips = this.drips.filter((d) => d.r > 0.7 && d.y < h + 20 && d.y > -20 && d.x > -20 && d.x < w + 20);
      if (this.drips.length > 60) this.drips.splice(0, this.drips.length - 60);
      this.dirty = true;
    }

    // Old paint thins slowly, so the glass never fills up.
    this.fadeIn += step;
    if (this.fadeIn > 0.7) {
      this.fadeIn = 0;
      this.wash(0.016);
    }

    if (this.dirty) {
      this.texture.needsUpdate = true;
      this.dirty = false;
    }
  }
}

export const paint = new Paint();
