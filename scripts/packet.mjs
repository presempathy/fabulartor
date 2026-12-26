// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// Reads an artist's packet: a folder of pictures with their answers beside them in artist.json, or
// a .zip of one. A packet comes from somebody else, so all of it is looked at before ImageMagick
// opens any of it.
import { spawnSync } from "node:child_process";
import { closeSync, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, statSync, symlinkSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";
import { flatSize, LEAST, WHOLE } from "../src/flatten.ts";
import { answers, cornersIn, pictureKind, PICTURES } from "../src/packet.ts";
import { pictures as listed } from "./art-plan.mjs";

const ANSWERS = "artist.json";
const FILES = 600; // a full set is 512 pictures
const BYTES = 4 * 2 ** 30;
const tooMany = () => new Error(`it holds more than ${FILES} files, and a full set is 512 pictures: ask for fewer`);
const tooBig = () => new Error("it is too big once unpacked: ask for fewer pictures, or smaller ones");
const notPlain = (name) => new Error(`${JSON.stringify(name)} is a link or something else that is no plain file: the picture itself has to be there`);

/**
 * The folder of pictures at `path`, what their artist answered, and the corners they gave for some:
 * nothing of either, for a folder with no artist.json, which is no packet and is used as it is. A
 * .zip is unpacked inside `scratch`, a
 * folder of the caller's, who removes it, also when the packet is refused. Throws, saying what to do, on a packet that is not safe to use or that
 * unpacks to more than `most` bytes.
 */
export function packet(path, scratch, most = BYTES) {
  const isFolder = statSync(path).isDirectory();
  // Not existsSync, which says no to a link that leads nowhere.
  if (isFolder && !lstatSync(join(path, ANSWERS), { throwIfNoEntry: false })) return { pictures: path, answers: {}, corners: new Map() };
  const pictures = isFolder ? path : unpack(path, scratch, most);
  look(pictures, most);
  const given = read(join(pictures, ANSWERS));
  const corners = cornersIn(given);
  const there = new Set(listed(pictures));
  for (const name of corners.keys()) if (!there.has(name)) throw new Error(`${ANSWERS}: "corners" has ${JSON.stringify(name)}, and there is no such picture`);
  return { pictures, answers: answers(given), corners };
}

/** The longest side of a cropped piece, in pixels: twice what a site holds of one (scripts/art.mjs). */
const MOST = 2800;

/** Writes the piece that `corners` cut from the picture `from`, flat, to `to`, a new file, as a PNG. Throws on one too small for a piece, or that ImageMagick cannot make. */
export function flat(from, to, corners) {
  const magick = (...args) => {
    const { status, stdout, stderr, error } = run("magick", ...args);
    if (status !== 0) throw new Error(`ImageMagick could not crop it (${JSON.stringify(stderr?.split("\n")[0] || error?.message || `exit ${status}`)})`);
    return stdout;
  };
  // Its first frame, the right way up, as the form showed it.
  const picture = [`${from}[0]`, "-auto-orient"];
  const [width, height] = magick(...picture, "-format", "%w %h", "info:").split(" ").map(Number);
  const whole = flatSize(corners, width, height);
  // Put this way round so that a size that was not a number is refused too.
  if (!(Math.min(...whole) >= LEAST)) throw new Error(`the piece would be ${whole.join(" by ")} pixels, and one has to be at least ${LEAST} on a side`);
  const size = whole.map((side) => Math.max(1, Math.round(side * Math.min(1, MOST / Math.max(...whole)))));
  const pairs = corners.map(([x, y], at) => `${x * width},${y * height} ${WHOLE[at][0] * size[0]},${WHOLE[at][1] * size[1]}`);
  magick(...picture, "-virtual-pixel", "edge", "-set", "option:distort:viewport", `${size.join("x")}+0+0`, "-distort", "Perspective", pairs.join("  "), "+repage", `png:${to}`);
}

/**
 * The folder `just art` is given for what `packet` returned: that of the pictures, or, when some
 * have corners, one in `scratch` with those cropped and the rest as they are. Each keeps its name,
 * whatever kind it then is, so that it is the same piece. Throws, naming the picture.
 */
export function cropped({ pictures, corners }, scratch) {
  if (!corners.size) return pictures;
  const to = mkdtempSync(join(scratch, "cropped-"));
  // By plain names, there and back: ImageMagick has its own reading of a "%" in one.
  const [whole, part] = [join(to, ".whole"), join(to, ".part")];
  for (const name of listed(pictures)) {
    mkdirSync(dirname(join(to, name)), { recursive: true });
    symlinkSync(join(pictures, name), corners.has(name) ? whole : join(to, name));
    if (!corners.has(name)) continue;
    try {
      flat(whole, part, corners.get(name));
    } catch (error) {
      throw new Error(`${ANSWERS}: "corners": ${JSON.stringify(name)}: ${error.message}`);
    }
    rmSync(whole);
    renameSync(part, join(to, name));
  }
  return to;
}

function read(file) {
  if (statSync(file).size > 2 ** 20) throw new Error(`${ANSWERS} is over a megabyte, so it is not a set of answers`);
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`${ANSWERS} could not be read (${error.message})`);
  }
}

/** Throws unless all in `dir` is plain files and folders, few and small enough, and its pictures are pictures. In what is hidden, by a name that starts with a dot, only links are looked for: the art build passes the rest over. */
function look(dir, most) {
  let files = 0;
  let bytes = 0;
  const into = (folder, hidden) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const file = join(folder, entry.name);
      const name = relative(dir, file);
      if (!entry.isDirectory() && !entry.isFile()) throw notPlain(name);
      const passed = hidden || entry.name.startsWith(".");
      if (entry.isDirectory()) into(file, passed);
      if (passed || entry.isDirectory()) continue;
      if (++files > FILES) throw tooMany();
      bytes += statSync(file).size;
      if (bytes > most) throw tooBig();
      if (PICTURES.has(extname(name).toLowerCase()) && !pictureKind(head(file))) {
        throw new Error(`${JSON.stringify(name)} is not a picture, whatever it is called: take it out, or ask for it again`);
      }
    }
  };
  into(dir, false);
}

function head(file) {
  const bytes = new Uint8Array(32);
  const open = openSync(file, "r");
  try {
    return bytes.subarray(0, readSync(open, bytes));
  } finally {
    closeSync(open);
  }
}

// What a Mac adds of its own, and hidden files: never counted, measured or unpacked.
const EXCEPT = ["-x", "__MACOSX/*", ".*", "*/.*"];
const excepted = (name) => /^__MACOSX\/|(^|\/)\./.test(name);
/** A name that leads out of the packet, or that one unzip takes for a folder's and another does not. */
const astray = (name) => /^\/|\\|(^|\/)\.\.(\/|$)/.test(name);

/** Runs one of the tools a zip needs, for at most the five minutes the art build gives ImageMagick. */
const run = (tool, ...args) => spawnSync(tool, args, { encoding: "utf8", maxBuffer: 2 ** 22, timeout: 300_000, stdio: ["ignore", "pipe", "pipe"] });
/** Why a run of unzip failed, in its own words. */
const said = ({ error, status, stderr }) => JSON.stringify(stderr?.split("\n").find((line) => line.trim() && !line.startsWith("caution:"))?.trim() ?? error?.message ?? `exit ${status}`);

/** Unpacks the packet in the zip `file` inside `scratch` and returns its folder. What its list or its size gives away is refused before anything is unpacked. */
function unpack(file, scratch, most) {
  if (!Bun.which("unzip")) throw new Error("unzip is not installed, and a .zip needs it");
  const list = run("unzip", "-Z", "-s", file);
  if (list.status !== 0) throw new Error(`it could not be read as a zip (${said(list)}): ask for it to be sent again`);
  // Zip file size: 445 bytes, number of entries: 4
  // -rw-r--r--  2.0 unx     1234 b- defN 26-Dec-23 09:00 ink/002.png
  // The first letter is the kind of file, and a capital B or T is one with a password.
  const entries = [...list.stdout.matchAll(/^([-?\w])\S*\s+\d+\.\d\s+\S+\s+\d+\s+([bBtT])\S\s+\S+\s+\S+\s\S+\s(.*)$/gm)];
  if (entries.length !== Number(/^Zip file size: .* number of entries: (\d+)$/m.exec(list.stdout)?.[1])) throw new Error("unzip lists something in it that this cannot follow: unpack it another way, and give the folder");
  const names = [];
  for (const [, kind, sort, name] of entries) {
    if (astray(name)) throw new Error(`${JSON.stringify(name)} is a name that leads out of the packet, or may: ask for it to be zipped again`);
    if (/[lbcps]/.test(kind)) throw notPlain(name);
    if (/[BT]/.test(sort)) throw new Error("it has a password: ask for one without");
    if (!excepted(name) && !name.endsWith("/")) names.push(name);
  }
  if (names.length > FILES) throw tooMany();
  // Read through once and counted, since the sizes in a zip's list are whatever its maker wrote there.
  // An empty password, here and below, so that unzip fails rather than stops to ask for one.
  const through = run("bash", "-o", "pipefail", "-c", 'f=$1; n=$2; shift 2; unzip -P "" -p "$f" "$@" | head -c "$n" | wc -c', "bash", file, String(most + 1), ...EXCEPT);
  if (Number(through.stdout) > most) throw tooBig();
  if (through.status !== 0) throw new Error(`it could not be read to its end (${said(through)}): ask for it to be sent again`);

  const to = mkdtempSync(join(scratch, "packet-"));
  const out = run("unzip", "-qq", "-o", "-P", "", file, ...EXCEPT, "-d", to);
  // Some tools zip files that nobody is given leave to read, or to remove.
  run("chmod", "-R", "u+rwX", to);
  // It was read to its end, so it is whole: what is left is a name or a disk unzip cannot write to.
  // A Mac's cannot write an accented name zipped on Windows, and calls that a full disk.
  if (out.status !== 0) throw new Error(`unzip could not unpack it (${said(out)}): unpack it another way, by double-clicking it say, and give the folder`);
  const came = readdirSync(to, { recursive: true, withFileTypes: true }).filter((entry) => !entry.isDirectory()).length;
  if (came !== names.length) {
    const as = (name) => name.normalize("NFC").toLowerCase();
    const twice = names.find((name, at) => names.findIndex((other) => as(other) === as(name)) < at);
    throw new Error(`${came} files came out of the ${names.length} in it${twice ? `, since ${JSON.stringify(twice)} is there twice, or as good as: ask for each to have a name of its own` : ": ask for it to be zipped again"}`);
  }
  // Zipped again by hand, a packet is often in a folder of its own.
  const top = readdirSync(to, { withFileTypes: true });
  const dir = top.length === 1 && top[0].isDirectory() ? join(to, top[0].name) : to;
  if (!existsSync(join(dir, ANSWERS))) throw new Error(`there is no ${ANSWERS} in it, so it is no artist's packet: unpack a zip of pictures alone, and give the folder`);
  return dir;
}
