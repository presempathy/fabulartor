// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The art build: which pictures become which pieces (no ImageMagick needed), and a whole run on
// a small folder, which needs ImageMagick 7 (`magick`) and is skipped, saying so, without it.
import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAX, id, pictures, plan } from "../scripts/art-plan.mjs";

const scripts = join(import.meta.dir, "..", "scripts");

function folder(files: string[]): string {
  const dir = mkdtempSync(join(tmpdir(), "fabulartor-test-"));
  for (const file of files) {
    mkdirSync(join(dir, file, ".."), { recursive: true });
    writeFileSync(join(dir, file), "");
  }
  return dir;
}

test("pictures: every picture, sorted, hidden files and other files left out", () => {
  const dir = folder(["b.JPG", "a/c.png", ".hidden.jpg", ".cache/d.png", "notes.txt", "ink/e.webp"]);
  expect(pictures(dir)).toEqual(["a/c.png", "b.JPG", "ink/e.webp"]);
  rmSync(dir, { recursive: true });
});

test("plan: a top-level ink/ folder holds the drawings", () => {
  expect(plan(["a.jpg", "ink/d.png", "more/ink/e.png"])).toEqual({ color: ["a.jpg", "more/ink/e.png"], ink: ["ink/d.png"] });
});

test("plan: with no ink/ folder, every colour piece is drawn as lines too", () => {
  expect(plan(["a.jpg", "b.jpg"])).toEqual({ color: ["a.jpg", "b.jpg"], ink: ["a.jpg", "b.jpg"] });
});

test("plan: a folder over the cap is refused, not cut short", () => {
  const many = (n: number, dir = "") => Array.from({ length: n }, (_, i) => `${dir}${i}.jpg`);
  expect(MAX).toBe(256);
  expect(plan(many(256)).color).toHaveLength(256);
  expect(() => plan(many(257))).toThrow("257 colour pictures");
  expect(() => plan([...many(1), ...many(257, "ink/")])).toThrow("257 ink pictures");
  expect(() => plan(["ink/a.png"])).toThrow("no colour pictures");
});

test("id: a hash of the path, never the file name", () => {
  expect(id("c", "Portrait of Someone.jpg")).toMatch(/^c[0-9a-f]{12}$/);
  expect(id("c", "a.jpg")).not.toBe(id("c", "b.jpg"));
});

/** Runs art.mjs from a copy of the scripts, so it writes into a scratch public/art. */
function build(src: string) {
  const root = mkdtempSync(join(tmpdir(), "fabulartor-root-"));
  mkdirSync(join(root, "scripts"));
  for (const file of ["art.mjs", "art-plan.mjs"]) copyFileSync(join(scripts, file), join(root, "scripts", file));
  const run = spawnSync(process.execPath, [join(root, "scripts", "art.mjs"), src], { encoding: "utf8" });
  return { root, art: join(root, "public", "art"), run };
}

test("the build refuses a folder over the cap before making anything", () => {
  const src = folder(Array.from({ length: 257 }, (_, i) => `${i}.png`));
  const { root, art, run } = build(src);
  try {
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("257 colour pictures");
    expect(existsSync(art)).toBe(false);
  } finally {
    rmSync(root, { recursive: true });
    rmSync(src, { recursive: true });
  }
});

const hasMagick = spawnSync("magick", ["-version"]).status === 0;
if (!hasMagick) console.warn("art.test: no ImageMagick 7 (`magick`) here, so the whole-build test is skipped");

test.skipIf(!hasMagick)(
  "a whole build: hashed names, ink kept apart, atlases a full grid wide, ink edges drawn",
  () => {
    const src = mkdtempSync(join(tmpdir(), "fabulartor-pictures-"));
    // A failed call fails the test with what ImageMagick said, rather than reading as "".
    const magick = (...a: string[]) => {
      const call = spawnSync("magick", a, { encoding: "utf8" });
      if (call.status !== 0) throw new Error(`magick ${a.join(" ")}: ${call.stderr}`);
      return call.stdout.trim();
    };
    // File names that must not reach the site, and sides that are not multiples of four.
    const names = ["Secret Name One.jpg", "Secret Name Two.png", "sub/Secret Name Three.jpg"];
    mkdirSync(join(src, "sub"));
    mkdirSync(join(src, "ink"));
    names.forEach((name, i) => magick("-seed", `${i + 1}`, "-size", `${301 + i * 97}x${203 + i * 55}`, "plasma:fractal", join(src, name)));
    // A drawing: one dark line on even paper. Paper comes out black; a strip the blur missed
    // would stay grey.
    magick("-size", "301x203", "xc:gray85", "-stroke", "black", "-strokewidth", "3", "-draw", "line 60,60 240,140", join(src, "ink", "Secret Drawing.png"));
    const { root, art, run } = build(src);
    if (run.status !== 0) console.error(run.stderr); // the build's own words, in the test log
    expect(run.status).toBe(0);
    const text = readFileSync(join(art, "index.json"), "utf8");
    const index = JSON.parse(text);
    expect(text).not.toContain("Secret");
    expect(index.color).toHaveLength(3);
    expect(index.ink).toHaveLength(1);
    for (const piece of index.color) expect(piece.id).toMatch(/^c[0-9a-f]{12}$/);
    expect(index.ink[0].id).toMatch(/^k[0-9a-f]{12}$/);
    const width = (file: string) => Number(magick(join(art, file), "-format", "%w", "info:"));
    expect(width(index.atlasColor[0])).toBe(index.grid * index.tile);
    expect(width(index.atlasInk[0])).toBe(index.grid * index.tile);
    expect(width(index.volume.file)).toBe(index.grid * index.volume.size);
    expect(index.volume.depth).toBe(3);
    const ink = join(art, "full", `${index.ink[0].id}-ink.webp`);
    expect(magick(ink, "-format", "%w %h", "info:")).toBe("301 203");
    const edge = (crop: string) => Number(magick(ink, "-crop", crop, "-format", "%[fx:mean]", "info:"));
    expect(edge("2x203+299+0")).toBeLessThan(0.05);
    expect(edge("301x2+0+201")).toBeLessThan(0.05);
    rmSync(root, { recursive: true });
    rmSync(src, { recursive: true });
  },
  120_000,
);
