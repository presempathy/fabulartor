// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// Pictures made up on the spot, for a site that has no art of its own yet: poured cells, drips,
// blooms and bands of colour, and a few ink drawings on paper. They go through the same making
// as a visitor's pictures (ingest.ts), so every world works the same on them. Seeded, so every
// visit sees the same made-up set.
import { fromMemory, make, type ArtSet } from "./ingest";

const COLOR = 24;
const INK = 10;

/** mulberry32: a small seeded random number generator. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sheet(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("no 2D canvas");
  return [c, ctx];
}

function painting(i: number): HTMLCanvasElement {
  const r = seeded(1000 + i);
  const shapes = [
    [900, 1100],
    [1100, 820],
    [960, 960],
  ];
  const [w, h] = shapes[i % shapes.length];
  const [c, ctx] = sheet(w, h);
  const hue = r() * 360;
  const palette = Array.from({ length: 5 }, (_, k) => `hsl(${(hue + k * 137.5 + r() * 30) % 360} ${70 + r() * 30}% ${35 + r() * 30}%)`);
  const pick = () => palette[Math.floor(r() * palette.length)];
  const ground = ctx.createLinearGradient(0, 0, w * r(), h);
  ground.addColorStop(0, pick());
  ground.addColorStop(1, pick());
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, w, h);

  switch (i % 4) {
    case 0: // poured cells: rings inside rings, laced with white
      for (let k = 0; k < 70; k++) {
        const x = r() * w;
        const y = r() * h;
        let rad = 20 + r() * 110;
        while (rad > 4) {
          ctx.beginPath();
          ctx.arc(x, y, rad, 0, Math.PI * 2);
          ctx.fillStyle = r() < 0.15 ? "#f6f1e6" : pick();
          ctx.fill();
          rad *= 0.55 + r() * 0.25;
        }
      }
      break;
    case 1: // drips running down from the top, and splatter
      ctx.fillStyle = "#0b0a10";
      ctx.globalAlpha = 0.7;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
      for (let k = 0; k < 90; k++) {
        const x = r() * w;
        const len = h * (0.2 + r() * 0.8);
        const width = 3 + r() * 16;
        ctx.strokeStyle = ctx.fillStyle = pick();
        ctx.lineWidth = width;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x, -10);
        ctx.quadraticCurveTo(x + (r() - 0.5) * 30, len / 2, x + (r() - 0.5) * 12, len);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, len, width * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let k = 0; k < 400; k++) {
        ctx.fillStyle = pick();
        ctx.beginPath();
        ctx.arc(r() * w, r() * h, r() * r() * 9, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 2: // blooms of light, layered
      ctx.globalCompositeOperation = "lighter";
      for (let k = 0; k < 26; k++) {
        const x = r() * w;
        const y = r() * h;
        const rad = 80 + r() * 380;
        const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
        g.addColorStop(0, pick());
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.globalAlpha = 0.5;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      break;
    default: // bands, bent by a wave
      for (let y = -40; y < h + 40; y += 10 + r() * 26) {
        ctx.strokeStyle = pick();
        ctx.lineWidth = 6 + r() * 30;
        const amp = 20 + r() * 90;
        const freq = (1 + r() * 4) / w;
        const phase = r() * Math.PI * 2;
        ctx.beginPath();
        for (let x = -20; x <= w + 20; x += 12) {
          const yy = y + amp * Math.sin(x * freq * Math.PI * 2 + phase + y * 0.004);
          if (x < 0) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
  }
  return c;
}

function drawing(i: number): HTMLCanvasElement {
  const r = seeded(5000 + i);
  const [c, ctx] = sheet(900, 900);
  // Paper with uneven light, the way a photo of a drawing has it.
  const light = ctx.createRadialGradient(900 * r(), 900 * r(), 50, 450, 450, 900);
  light.addColorStop(0, "#f7f3ea");
  light.addColorStop(1, "#cfc8b8");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, 900, 900);
  ctx.strokeStyle = ctx.fillStyle = "#121014";
  ctx.lineCap = ctx.lineJoin = "round";
  // One wandering line, never lifted.
  ctx.lineWidth = 3 + r() * 4;
  ctx.beginPath();
  let x = 450;
  let y = 450;
  ctx.moveTo(x, y);
  for (let k = 0; k < 40; k++) {
    const nx = Math.min(840, Math.max(60, x + (r() - 0.5) * 320));
    const ny = Math.min(840, Math.max(60, y + (r() - 0.5) * 320));
    ctx.quadraticCurveTo(x + (r() - 0.5) * 260, y + (r() - 0.5) * 260, nx, ny);
    [x, y] = [nx, ny];
  }
  ctx.stroke();
  // Eyes and spirals.
  for (let k = 0; k < 3 + Math.floor(r() * 5); k++) {
    const ex = 120 + r() * 660;
    const ey = 120 + r() * 660;
    const er = 14 + r() * 50;
    ctx.lineWidth = 2 + r() * 3;
    ctx.beginPath();
    if (r() < 0.5) {
      ctx.ellipse(ex, ey, er * 1.6, er, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ex, ey, er * 0.45, 0, Math.PI * 2);
      ctx.fill();
    } else {
      for (let a = 0; a < Math.PI * 8; a += 0.2) ctx.lineTo(ex + Math.cos(a) * a * er * 0.12, ey + Math.sin(a) * a * er * 0.12);
      ctx.stroke();
    }
  }
  return c;
}

/** The made-up set, ready to show. */
export async function generated(): Promise<ArtSet> {
  const color = Array.from({ length: COLOR }, (_, i) => painting(i));
  const ink = Array.from({ length: INK }, (_, i) => drawing(i));
  return fromMemory(await make(color, ink), "generated");
}
