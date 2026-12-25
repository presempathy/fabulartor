// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// Reads an artist's packet: a folder of pictures with their answers beside them in artist.json, or
// a .zip of one. A packet comes from somebody else, so all of it is looked at before ImageMagick
// opens any of it.
import { execFileSync } from "node:child_process";
import { closeSync, existsSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { answers, isPicture, PICTURES } from "../src/packet.ts";

const ANSWERS = "artist.json";
const FILES = 600; // a full set is 512 pictures
const BYTES = 4 * 2 ** 30;
const tooMany = () => new Error(`it holds more than ${FILES} files, and a full set is 512 pictures: ask for fewer`);
const tooBig = () => new Error("it is too big once unpacked: ask for fewer pictures, or smaller ones");
const notPlain = (name) => new Error(`${JSON.stringify(name)} is a link or something else that is no plain file: the picture itself has to be there`);

/**
 * The folder of pictures at `path` and what their artist answered: nothing, for a folder with no
 * artist.json, which is no packet and is used as it is. A .zip is unpacked inside `scratch`, a
 * folder of the caller's. Throws, saying what to do, on a packet that is not safe to use or that
 * unpacks to more than `most` bytes.
 */
export function packet(path, scratch, most = BYTES) {
  const isFolder = statSync(path).isDirectory();
  if (isFolder && !existsSync(join(path, ANSWERS))) return { pictures: path, answers: {} };
  const pictures = isFolder ? path : unpack(path, scratch, most);
  look(pictures, most);
  return { pictures, answers: answers(read(join(pictures, ANSWERS))) };
}

function read(file) {
  if (statSync(file).size > 2 ** 20) throw new Error(`${ANSWERS} is over a megabyte, so it is not a set of answers`);
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`${ANSWERS} could not be read (${error.message})`);
  }
}

/** Throws unless all in `dir` is plain files and folders, few and small enough, and its pictures are pictures. Names starting with a dot are passed over, as the art build passes them over. */
function look(dir, most) {
  let files = 0;
  let bytes = 0;
  const into = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const file = join(folder, entry.name);
      const name = relative(dir, file);
      if (entry.isDirectory()) {
        into(file);
        continue;
      }
      if (!entry.isFile()) throw notPlain(name);
      if (++files > FILES) throw tooMany();
      bytes += statSync(file).size;
      if (bytes > most) throw tooBig();
      if (PICTURES.has(extname(name).toLowerCase()) && !isPicture(head(file))) {
        throw new Error(`${JSON.stringify(name)} is not a picture, whatever it is called: take it out, or ask for it again`);
      }
    }
  };
  into(dir);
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

// What a Mac adds of its own, and hidden files: never listed, measured or unpacked.
const EXCEPT = ["-x", "__MACOSX/*", ".*", "*/.*"];
const excepted = (name) => /^__MACOSX\/|(^|\/)\./.test(name);

/** Unpacks the packet in the zip `file` inside `scratch` and returns its folder. What its list or its size gives away is refused before anything is unpacked. */
function unpack(file, scratch, most) {
  if (!Bun.which("unzip")) throw new Error("unzip is not installed, and a .zip needs it");
  const unzip = (...args) => execFileSync("unzip", args, { encoding: "utf8", maxBuffer: 2 ** 22, stdio: ["ignore", "pipe", "pipe"] });
  let list;
  try {
    list = unzip("-Z", "-s", file);
  } catch {
    throw new Error("it could not be read as a zip: ask for it to be sent again");
  }
  // -rw-r--r--  2.0 unx     1234 b- defN 26-Dec-23 09:00 ink/002.png
  // The first letter is the kind of file, and a capital B or T is one with a password.
  let files = 0;
  for (const [, kind, sort, name] of list.matchAll(/^([-?\w])\S*\s+\d+\.\d\s+\S+\s+\d+\s+([bBtT])\S\s+\S+\s+\S+\s\S+\s(.*)$/gm)) {
    if (excepted(name)) continue;
    if (/[lbcps]/.test(kind)) throw notPlain(name);
    if (/[BT]/.test(sort)) throw new Error("it has a password: ask for one without");
    if (!name.endsWith("/")) files++;
  }
  if (files > FILES) throw tooMany();
  // Read through once and counted, since the sizes in a zip's list are whatever its maker wrote there.
  // An empty password, here and below, so that unzip fails rather than stops to ask for one.
  const size = execFileSync("sh", ["-c", 'f=$1; n=$2; shift 2; unzip -P "" -p "$f" "$@" | head -c "$n" | wc -c', "sh", file, String(most + 1), ...EXCEPT], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  if (Number(size) > most) throw tooBig();

  const to = mkdtempSync(join(scratch, "packet-"));
  let failed = "";
  try {
    unzip("-qq", "-o", "-P", "", file, ...EXCEPT, "-d", to);
  } catch (error) {
    failed = String(error.stderr).split("\n").find((line) => line.trim() && !line.startsWith("caution:"))?.trim() ?? error.message;
  }
  // Some tools zip files that nobody is given leave to read, or to remove.
  execFileSync("chmod", ["-R", "u+rwX", to]);
  // A Mac's unzip cannot write an accented name zipped on Windows, and calls that a full disk.
  if (failed) throw new Error(`unzip could not unpack it (${JSON.stringify(failed)}): unpack it another way, by double-clicking it say, and give the folder`);
  if (readdirSync(to, { recursive: true, withFileTypes: true }).filter((entry) => !entry.isDirectory()).length !== files) {
    throw new Error("two files in it have the same name, or names this computer takes for the same: ask for them to be renamed");
  }
  // Zipped again by hand, a packet is often in a folder of its own.
  const top = readdirSync(to, { withFileTypes: true });
  const dir = top.length === 1 && top[0].isDirectory() ? join(to, top[0].name) : to;
  if (!existsSync(join(dir, ANSWERS))) throw new Error(`there is no ${ANSWERS} in it, so it is no artist's packet: unpack a zip of pictures alone, and give the folder`);
  return dir;
}
