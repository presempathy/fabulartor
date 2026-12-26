// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The art build: which pictures become which pieces (no ImageMagick needed), and a whole run on
// a small folder, which needs ImageMagick 7 (`magick`) and is skipped, saying so, without it.
import { afterEach, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { closeSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readlinkSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { id, pictures, plan } from "../scripts/art-plan.mjs";
import { MAX } from "../src/packet.ts";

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
});

test("plan: an empty folder and a folder of drawings alone are refused, each saying which", () => {
  expect(() => plan([])).toThrow("no pictures here");
  expect(() => plan(["ink/a.png", "ink/b.png"])).toThrow("only line drawings (ink/)");
});

test("id: a hash of the path, never the file name", () => {
  expect(id("c", "Portrait of Someone.jpg")).toMatch(/^c[0-9a-f]{12}$/);
  expect(id("c", "a.jpg")).not.toBe(id("c", "b.jpg"));
});

/** A scratch site: a copy of the art scripts, which write into its own public/art. */
function site(): string {
  const root = mkdtempSync(join(tmpdir(), "fabulartor-root-"));
  mkdirSync(join(root, "scripts"));
  for (const file of ["art.mjs", "art-plan.mjs"]) copyFileSync(join(scripts, file), join(root, "scripts", file));
  mkdirSync(join(root, "src"));
  for (const file of ["packet.ts", "flatten.ts"]) copyFileSync(join(scripts, "..", "src", file), join(root, "src", file));
  return root;
}

/** Runs art.mjs in a scratch site (`root`, or a new one), for at most two minutes. */
function build(src: string, root = site(), env: Record<string, string> = {}) {
  const run = spawnSync(process.execPath, [join(root, "scripts", "art.mjs"), src], { encoding: "utf8", timeout: 120_000, env: { ...process.env, ...env } });
  return { root, art: join(root, "public", "art"), run };
}

/** A build's exit status; when it failed, its own words, and why it could not be run, go in the test log. */
function status(built: ReturnType<typeof build>): number | null {
  if (built.run.status !== 0) console.error(built.run.stderr, built.run.error ?? "");
  return built.run.status;
}

/** Folders a test made that go when it ends, however it ends. */
const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Everything under `dir`, by its path there: a file with its bytes, a folder as one. */
function tree(dir: string): Record<string, string> {
  const entries = (readdirSync(dir, { recursive: true }) as string[]).sort();
  return Object.fromEntries(entries.map((entry) => [entry, statSync(join(dir, entry)).isFile() ? readFileSync(join(dir, entry)).toString("base64") : "a folder"]));
}

test("the build refuses a folder over the cap before making anything, a scratch folder included", () => {
  const src = folder(Array.from({ length: 257 }, (_, i) => `${i}.png`));
  const scratch = mkdtempSync(join(tmpdir(), "fabulartor-scratch-"));
  const { root, art, run } = build(src, site(), { TMPDIR: scratch });
  try {
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("257 colour pictures");
    expect(existsSync(art)).toBe(false);
    expect(readdirSync(scratch)).toEqual([]);
  } finally {
    for (const dir of [root, src, scratch]) rmSync(dir, { recursive: true });
  }
});

test("a build is refused while another is running on the same public/art, and touches nothing", () => {
  const src = folder(["a.png"]);
  const root = site();
  const art = join(root, "public", "art");
  mkdirSync(art, { recursive: true });
  writeFileSync(join(art, "index.json"), "the published index\n");
  // The other build: this test's own process, which is running.
  writeFileSync(join(art, ".lock"), `${process.pid}\n`);
  try {
    const { run } = build(src, root);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(`another art build is running here (pid ${process.pid}`);
    expect(tree(art)).toEqual({ ".lock": Buffer.from(`${process.pid}\n`).toString("base64"), "index.json": Buffer.from("the published index\n").toString("base64") });
  } finally {
    for (const dir of [root, src]) rmSync(dir, { recursive: true });
  }
});

test("a lock that is there and cannot be read stops the build, which leaves it where it is", () => {
  const src = folder(["a.png"]);
  const root = site();
  const art = join(root, "public", "art");
  made.push(root, src);
  // A folder where the lock goes: reading it fails, and not because nothing is there.
  mkdirSync(join(art, ".lock"), { recursive: true });
  const { run } = build(src, root);
  expect(run.status).not.toBe(0);
  expect(run.stderr).toContain(".lock could not be read (EISDIR)");
  expect(tree(art)).toEqual({ ".lock": "a folder" });
});

/**
 * A build started where the lock is a link to a named pipe, so that each read the build makes of
 * the lock waits for this test: `say` runs `first` once the build is reading, then answers it.
 */
function heldAtItsReads() {
  const src = folder(["a.png"]);
  const root = site();
  const art = join(root, "public", "art");
  const aside = mkdtempSync(join(tmpdir(), "fabulartor-pipe-"));
  made.push(root, src, aside);
  const pipe = join(aside, "pipe");
  expect(spawnSync("mkfifo", [pipe], { timeout: 60_000 }).status).toBe(0);
  mkdirSync(art, { recursive: true });
  symlinkSync(pipe, join(art, ".lock"));
  const say = async (text: string, first = () => {}) => {
    for (const end = Date.now() + 30_000; ; await Bun.sleep(2)) {
      let to: number;
      try {
        to = openSync(pipe, constants.O_WRONLY | constants.O_NONBLOCK);
      } catch (error) {
        // ENXIO: nobody is reading yet.
        if ((error as NodeJS.ErrnoException).code !== "ENXIO" || Date.now() > end) throw error;
        continue;
      }
      first();
      writeSync(to, text);
      closeSync(to);
      return;
    }
  };
  const build = Bun.spawn([process.execPath, join(root, "scripts", "art.mjs"), src], { stdout: "ignore", stderr: "pipe" });
  const stop = setTimeout(() => build.kill(), 60_000);
  /** The name the build moves a lock to when it takes one. */
  const taken = `.lock.${build.pid}.dead`;
  /** Waits for the build to end: how, what it said, and what it left where the art goes. */
  const ended = async () => {
    try {
      return { status: await build.exited, said: await new Response(build.stderr).text(), left: readdirSync(art) };
    } finally {
      clearTimeout(stop);
      build.kill();
    }
  };
  return { art, say, taken, ended };
}
/** A process that has ended, by its number: a build that is gone. */
const gone = () => spawnSync(process.execPath, ["-e", ""], { timeout: 60_000 }).pid;

test(
  "a running build's lock that was taken, and that no link puts back, is put back by its name",
  async () => {
    const { art, say, taken, ended } = heldAtItsReads();
    // The first read finds a build that is gone, and the second, the lock by then moved aside,
    // one that is running (this test), as when another build took the lock over in between.
    await say(`${gone()}\n`);
    for (const end = Date.now() + 30_000; !existsSync(join(art, taken)) && Date.now() < end; ) await Bun.sleep(2);
    // While the build reads what it took, that becomes a folder, which nothing can be linked
    // to: it stands for a file system that fails the link for a reason of its own.
    await say(`${process.pid}\n`, () => {
      rmSync(join(art, taken));
      mkdirSync(join(art, taken));
    });
    const { status, said, left } = await ended();
    expect(status).not.toBe(0);
    expect(said).toContain("EPERM");
    // Back under the lock's name, and nothing of this build beside it.
    expect(left).toEqual([".lock"]);
  },
  70_000,
);

test(
  "a lock that was taken and then cannot be read is put back by its name",
  async () => {
    const { art, say, taken, ended } = heldAtItsReads();
    // While the build reads the lock, the lock becomes a link to the name the build is about to
    // move it to. Read as a build that is gone, it is moved there, where it points at itself.
    await say(`${gone()}\n`, () => {
      symlinkSync(taken, join(art, "other"));
      renameSync(join(art, "other"), join(art, ".lock"));
    });
    const { status, said, left } = await ended();
    expect(status).not.toBe(0);
    expect(said).toContain(`${taken} could not be read (ELOOP)`);
    // That same link is the lock again, and nothing of this build is beside it.
    expect(left).toEqual([".lock"]);
    expect(readlinkSync(join(art, ".lock"))).toBe(taken);
  },
  70_000,
);

test(
  "a taken lock that cannot be put back at all is said, with why it was being put back",
  async () => {
    const { art, say, taken, ended } = heldAtItsReads();
    await say(`${gone()}\n`);
    for (const end = Date.now() + 30_000; !existsSync(join(art, taken)) && Date.now() < end; ) await Bun.sleep(2);
    // While the build reads what it took, that goes: there is then nothing to link or to rename.
    await say(`${process.pid}\n`, () => rmSync(join(art, taken)));
    const { status, said, left } = await ended();
    expect(status).not.toBe(0);
    expect(said).toContain(`${taken} could not be put back as`);
    // And the failure that made the build put it back, which a failed put-back must not hide.
    expect(said).toMatch(/, link '[^']*\.dead' -> '[^']*\.lock'/);
    expect(left).toEqual([]);
  },
  70_000,
);

const hasMagick = spawnSync("magick", ["-version"], { timeout: 60_000 }).status === 0;
if (!hasMagick) console.warn("art.test: no ImageMagick 7 (`magick`) here, so the whole-build tests are skipped");

// A failed call fails the test with what ImageMagick said, or with why it could not be run or
// was ended (a minute is the most one call gets), rather than reading as "".
function magick(...a: string[]): string {
  const call = spawnSync("magick", a, { encoding: "utf8", timeout: 60_000 });
  if (call.status !== 0) throw new Error(`magick ${a.join(" ")}: ${call.error?.message ?? call.stderr}`);
  return call.stdout.trim();
}

test.skipIf(!hasMagick)(
  "a whole build: hashed names, ink kept apart, atlases a full grid wide with only the rows they fill, ink edges drawn",
  () => {
    const src = mkdtempSync(join(tmpdir(), "fabulartor-pictures-"));
    made.push(src);
    // File names that must not reach the site, and sides that are not multiples of four.
    const names = ["Secret Name One.jpg", "Secret Name Two.png", "sub/Secret Name Three.jpg"];
    mkdirSync(join(src, "sub"));
    mkdirSync(join(src, "ink"));
    names.forEach((name, i) => magick("-seed", `${i + 1}`, "-size", `${301 + i * 97}x${203 + i * 55}`, "plasma:fractal", join(src, name)));
    // Six more, nine in all: one more than a row of the grid holds.
    for (let i = 4; i <= 9; i++) magick("-seed", `${i}`, "-size", "160x120", "plasma:fractal", join(src, "sub", `${i}.png`));
    // A drawing: one dark line on even paper. Paper comes out black; a strip the blur missed
    // would stay grey.
    magick("-size", "301x203", "xc:gray85", "-stroke", "black", "-strokewidth", "3", "-draw", "line 60,60 240,140", join(src, "ink", "Secret Drawing.png"));
    // The same line on clear paper, as a drawing saved with a transparent background has it.
    magick("-size", "301x203", "xc:none", "-stroke", "black", "-strokewidth", "3", "-draw", "line 60,60 240,140", join(src, "ink", "Secret Clear.png"));
    const first = build(src);
    const { root, art } = first;
    made.push(root);
    expect(status(first)).toBe(0);
    const text = readFileSync(join(art, "index.json"), "utf8");
    const index = JSON.parse(text);
    expect(text).not.toContain("Secret");
    expect(index.color).toHaveLength(9);
    expect(index.ink).toHaveLength(2);
    for (const piece of index.color) expect(piece.id).toMatch(/^c[0-9a-f]{12}$/);
    for (const piece of index.ink) expect(piece.id).toMatch(/^k[0-9a-f]{12}$/);
    // Nine pieces fill a row of the grid of eight and start a second; two drawings start one row.
    // Every atlas is the full grid wide, which is what places a tile in it, and has only the rows
    // its tiles fill: the page reads the tiles the index counts, row by row, and no further.
    const sides = (file: string) => magick(join(art, file), "-format", "%w %h", "info:");
    const mean = (file: string, crop: string) => Number(magick(join(art, file), "-crop", crop, "-format", "%[fx:mean]", "info:"));
    const { tile, volume } = index;
    expect([index.grid, tile, volume.size, volume.depth]).toEqual([8, 256, 128, 9]);
    expect(sides(index.atlasColor[0])).toBe(`${8 * tile} ${2 * tile}`);
    expect(sides(index.atlasInk[0])).toBe(`${8 * tile} ${tile}`);
    expect(sides(volume.file)).toBe(`${8 * volume.size} ${2 * volume.size}`);
    // The ninth tile begins the second row, and the rest of that row is black.
    expect(mean(index.atlasColor[0], `${tile}x${tile}+0+${tile}`)).toBeGreaterThan(0.1);
    expect(mean(index.atlasColor[0], `${7 * tile}x${tile}+${tile}+${tile}`)).toBeLessThan(0.01);
    expect(mean(volume.file, `${volume.size}x${volume.size}+0+${volume.size}`)).toBeGreaterThan(0.1);
    expect(mean(volume.file, `${7 * volume.size}x${volume.size}+${volume.size}+${volume.size}`)).toBeLessThan(0.01);
    expect(index.full).toMatch(/^set-[a-z0-9]+\/full\/$/);
    // Each drawing, on grey paper or clear: nothing of it is see-through, its line is bright and
    // its paper black, out to the last pixels of two sides.
    index.ink.forEach((piece: { id: string }, k: number) => {
      const ink = join(art, index.full, `${piece.id}-ink.webp`);
      expect(magick(ink, "-format", "%w %h %[opaque]", "info:")).toBe("301 203 True");
      const part = (crop: string, what: string) => Number(magick(ink, "-crop", crop, "-format", `%[fx:${what}]`, "info:"));
      expect(part("20x20+140+90", "maxima")).toBeGreaterThan(0.9);
      expect(part("2x203+299+0", "mean")).toBeLessThan(0.05);
      expect(part("301x2+0+201", "mean")).toBeLessThan(0.05);
      // Its tile in the atlas is the same: mostly black, with the line in it.
      const inTile = mean(index.atlasInk[0], `${tile}x${tile}+${k * tile}+0`);
      expect(inTile).toBeGreaterThan(0.002);
      expect(inTile).toBeLessThan(0.2);
    });

    // A full picture already made is used again only where it was made the way one is made now.
    // Here each drawing's is replaced by a see-through one newer than its source, as a set made
    // before clear paper was laid white holds them, and the index is one that names no recipe.
    const clear = (index: { full: string; ink: { id: string }[] }) =>
      index.ink.map((piece) => {
        const ink = join(art, index.full, `${piece.id}-ink.webp`);
        rmSync(ink);
        magick("-size", "301x203", "xc:none", ink);
        utimesSync(ink, new Date(), new Date(Date.now() + 60_000));
        return ink;
      });
    const opaque = (index: { full: string; ink: { id: string }[] }) => index.ink.map((piece) => magick(join(art, index.full, `${piece.id}-ink.webp`), "-format", "%[opaque]", "info:"));
    clear(index);
    const { recipe, ...earlier } = index;
    expect(recipe).toBeGreaterThan(0);
    writeFileSync(join(art, "index.json"), JSON.stringify(earlier));
    expect(status(build(src, root))).toBe(0);
    const remade = JSON.parse(readFileSync(join(art, "index.json"), "utf8"));
    expect([remade.recipe, opaque(remade)]).toEqual([recipe, ["True", "True"]]);
    // The same again in a set of this recipe: those are used as they are.
    clear(remade);
    expect(status(build(src, root))).toBe(0);
    expect(opaque(JSON.parse(readFileSync(join(art, "index.json"), "utf8")))).toEqual(["False", "False"]);
  },
  400_000,
);

test.skipIf(!hasMagick)(
  "a run that fails leaves the published set as it was; the next one replaces it whole",
  () => {
    const src = mkdtempSync(join(tmpdir(), "fabulartor-pictures-"));
    const a = join(src, "a.png");
    const root = site();
    const art = join(root, "public", "art");
    try {
      magick("-seed", "1", "-size", "320x240", "plasma:fractal", a);
      magick("-seed", "2", "-size", "320x240", "plasma:fractal", join(src, "b.png"));
      // A build that was killed left its lock: its process is gone, so this one goes ahead.
      mkdirSync(art, { recursive: true });
      writeFileSync(join(art, ".lock"), `${spawnSync(process.execPath, ["-e", ""], { timeout: 60_000 }).pid}\n`);
      // What an earlier build left (its flat layout, and a set a killed run began) goes with the
      // first set published; a file that is nobody's build's stays.
      mkdirSync(join(art, "full"));
      mkdirSync(join(art, "set-killed"));
      for (const file of ["full/old.webp", "set-killed/color-0.webp", "color-0.webp", "ink-0.webp", "volume.webp"]) writeFileSync(join(art, file), "old");
      writeFileSync(join(art, "notes.txt"), "not a build's");
      expect(status(build(src, root))).toBe(0);
      const index = JSON.parse(readFileSync(join(art, "index.json"), "utf8"));
      expect(index.full).toMatch(/^set-[a-z0-9]+\/full\/$/);
      const set = index.full.split("/")[0];
      const before = tree(art);
      // The index, and in its one set the atlases, the volume and both pieces' two full pictures.
      expect(Object.keys(before).filter((file) => !file.startsWith(`${set}/`))).toEqual(["index.json", "notes.txt", set]);
      expect(Object.keys(before).filter((file) => file.startsWith(`${set}/full/`))).toHaveLength(4);

      // `a` changes (and is made first), then `z` cannot be read, so the run fails part way.
      magick("-seed", "3", "-size", "320x240", "plasma:fractal", a);
      utimesSync(a, new Date(), new Date(Date.now() + 60_000));
      writeFileSync(join(src, "z.jpg"), "not a picture");
      const failed = build(src, root);
      expect(failed.run.status).not.toBe(0);
      expect(tree(art)).toEqual(before);

      rmSync(join(src, "z.jpg"));
      expect(status(build(src, root))).toBe(0);
      const after = JSON.parse(readFileSync(join(art, "index.json"), "utf8"));
      expect(after.full).not.toBe(index.full);
      expect(readdirSync(art).sort()).toEqual(["index.json", "notes.txt", after.full.split("/")[0]]);
      for (const file of [...after.atlasColor, ...after.atlasInk, after.volume.file]) expect(existsSync(join(art, file))).toBe(true);
    } finally {
      rmSync(root, { recursive: true });
      rmSync(src, { recursive: true });
    }
  },
  400_000,
);

test.skipIf(!hasMagick)(
  "a build whose lock is another's, or cannot be read, by the time it would publish publishes nothing, and leaves that lock",
  async () => {
    const src = mkdtempSync(join(tmpdir(), "fabulartor-pictures-"));
    made.push(src);
    magick("-seed", "1", "-size", "320x240", "plasma:fractal", join(src, "a.png"));
    // What the lock becomes once the build holds it, put there by one rename: another's (this
    // test's own process, which is running, as a build that had read the first as dead and taken
    // it over would be), or a link to itself, which cannot be read.
    const cases = [
      { becomes: (lock: string) => writeFileSync(lock, `${process.pid}\n`), says: "no longer holds", still: (lock: string) => readFileSync(lock, "utf8") === `${process.pid}\n` },
      { becomes: (lock: string) => symlinkSync(".lock", lock), says: ".lock could not be read (ELOOP)", still: (lock: string) => readlinkSync(lock) === ".lock" },
    ];
    for (const { becomes, says, still } of cases) {
      const root = site();
      made.push(root);
      const art = join(root, "public", "art");
      const held = join(art, ".lock");
      const build = Bun.spawn([process.execPath, join(root, "scripts", "art.mjs"), src], { stdout: "ignore", stderr: "pipe" });
      const stop = setTimeout(() => build.kill(), 120_000);
      try {
        for (const end = Date.now() + 60_000; !existsSync(held) && Date.now() < end; ) await Bun.sleep(2);
        becomes(join(root, "other"));
        renameSync(join(root, "other"), held);
        const [status, said] = [await build.exited, await new Response(build.stderr).text()];
        if (status !== 1) console.error(said);
        expect(status).toBe(1);
        expect(said).toContain(says);
        // Nothing published, nothing of the run left, and the lock still what it became.
        expect(readdirSync(art)).toEqual([".lock"]);
        expect(still(held)).toBe(true);
      } finally {
        clearTimeout(stop);
        build.kill();
      }
    }
  },
  260_000,
);

test.skipIf(!hasMagick)(
  "a run that cannot put its index in place leaves no part of itself behind",
  () => {
    const src = mkdtempSync(join(tmpdir(), "fabulartor-pictures-"));
    magick("-seed", "1", "-size", "320x240", "plasma:fractal", join(src, "a.png"));
    const root = site();
    const art = join(root, "public", "art");
    const scratch = mkdtempSync(join(tmpdir(), "fabulartor-scratch-"));
    try {
      // Where the index goes there is a folder with a file in it, which a rename cannot replace.
      mkdirSync(join(art, "index.json"), { recursive: true });
      writeFileSync(join(art, "index.json", "in the way"), "");
      const { run } = build(src, root, { TMPDIR: scratch });
      expect(run.status).not.toBe(0);
      // It says the index there could not be read, and fails only at the rename that publishes,
      // by when all of the set was made.
      expect(run.stderr).toContain("index.json could not be read (EISDIR)");
      expect(run.stderr).toMatch(/rename '[^']*index\.json\.part' -> '[^']*index\.json'/);
      expect(Object.keys(tree(art))).toEqual(["index.json", "index.json/in the way"]);
      expect(readdirSync(scratch)).toEqual([]);
    } finally {
      for (const dir of [root, src, scratch]) rmSync(dir, { recursive: true });
    }
  },
  130_000,
);
