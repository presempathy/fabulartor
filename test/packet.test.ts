// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// An artist's packet: their pictures and their answers, from outside, in a folder or a zip. The
// zips are written here byte by byte, since no ordinary tool makes the ones that must be refused;
// reading them needs `unzip`, and those tests are skipped, saying so, without it.
import { afterAll, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { pictures } from "../scripts/art-plan.mjs";
import { packet } from "../scripts/packet.mjs";
import { settings } from "../scripts/site-plan.mjs";
import { answers, pictureKind } from "../src/packet.ts";

const scratch = mkdtempSync(join(tmpdir(), "fabulartor-packet-"));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));
const fresh = () => mkdtempSync(join(scratch, "t-"));

const permission = { words: "The work is mine and may be shown.", date: "2026-12-23" };
const least = { fabulartor: 1, name: "Some Artist", permission };
const artist = JSON.stringify(least);

// The first 32 bytes of a real file of each kind.
const HEADS: Record<string, string> = {
  avif: "0000001c6674797061766966000000006d696631617669666d696166000000d6",
  bmp: "424d4a010000000000008a0000007c0000000800000008000000010018000000",
  "bmp, version 3": "424df60000000000000036000000280000000800000008000000010018000000",
  gif: "47494638396108000800f500000000000800000e0c002618003d1b000b2c1216",
  heic: "000000246674797068656963000000006d6966314d6950726d6961664d694842",
  "heic, ten bits a colour": "000000186674797068656978000000006d69663168656978000001676d657461",
  jpg: "ffd8ffe000104a46494600010100000100010000ffdb00430003020202020203",
  png: "89504e470d0a1a0a0000000d49484452000000080000000810020000001bfdf5",
  tif: "49492a008801000087e7ffffffff6eea81f1ffff09a8f3e6a7d7a883ffffda86",
  "tif, the other way round": "4d4d002a00000188e787ffffffffea6ef181ffffa809e6f3d7a783a8ffff86da",
  webp: "52494646620000005745425056503820560000001002009d012a080008000200",
};
const head = (kind: string) => Uint8Array.from(Buffer.from(HEADS[kind], "hex"));
const png = head("png");

type Entry = { name: string; data: string | Uint8Array; packed?: boolean; mode?: number; says?: number; locked?: boolean; torn?: boolean };

/**
 * A zip holding `entries`. Each is stored as it is and as a browser writes it, unless it says
 * otherwise: `packed` (compressed), `mode` (what kind of file Unix is told it is), `says` (the
 * size it claims, whatever it holds), `locked` (marked as needing a password), `torn` (not what
 * was put in, by its own checksum).
 */
function zipOf(entries: Entry[]): string {
  const files: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const { name, data, packed, mode, says, locked, torn } of entries) {
    const raw = Buffer.from(data as string);
    const body = packed ? deflateRawSync(raw) : raw;
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(0x800 | (locked ? 1 : 0), 2);
    common.writeUInt16LE(packed ? 8 : 0, 4);
    common.writeUInt16LE(0x5b97, 8);
    common.writeUInt32LE(torn ? 1 : Bun.hash.crc32(raw), 10);
    common.writeUInt32LE(body.length, 14);
    common.writeUInt32LE(says ?? raw.length, 18);
    common.writeUInt16LE(Buffer.byteLength(name), 22);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(((mode ?? 0) << 16) >>> 0, 6);
    tail.writeUInt32LE(at, 10);
    files.push(Buffer.from("PK\x03\x04"), common, Buffer.from(name), body);
    list.push(Buffer.from("PK\x01\x02"), Buffer.from([20, mode === undefined ? 0 : 3]), common, tail, Buffer.from(name));
    at += 30 + Buffer.byteLength(name) + body.length;
  }
  const end = Buffer.alloc(18);
  end.writeUInt16LE(entries.length, 4);
  end.writeUInt16LE(entries.length, 6);
  end.writeUInt32LE(Buffer.concat(list).length, 8);
  end.writeUInt32LE(at, 12);
  const file = join(fresh(), "some-artist.zip");
  writeFileSync(file, Buffer.concat([...files, ...list, Buffer.from("PK\x05\x06"), end]));
  return file;
}

function folderOf(files: Record<string, string | Uint8Array>): string {
  const dir = fresh();
  for (const [name, data] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), data);
  }
  return dir;
}

test("an artist's answers make the site the same options make, and one left blank is one left out", () => {
  const of = { name: "Zoë O'Hara", link: "https://example.org/", tagline: "paper, alive", description: "Paper.", word: "paper", key: "zoe" };
  expect(answers({ fabulartor: 1, ...of, permission })).toEqual(of);
  expect(settings(answers({ fabulartor: 1, ...of, permission }))).toEqual(settings(of));
  expect(answers({ ...least, link: "", tagline: " " })).toEqual({ name: "Some Artist" });
});

test("answers this engine cannot be sure of are refused, naming the one at fault", () => {
  const { fabulartor: _, ...unversioned } = least;
  const { permission: __, ...unpermitted } = least;
  for (const [given, says] of [
    [unversioned, "fabulartor"],
    [{ ...least, fabulartor: 2 }, "fabulartor"],
    [{ ...least, tagine: "x" }, "tagine"],
    [JSON.parse(`{ "__proto__": 1, ${artist.slice(1)}`), "__proto__"],
    [{ ...least, name: " " }, "name"],
    [{ ...least, link: 7 }, "link"],
    [unpermitted, "permission"],
    [{ ...least, permission: true }, "permission"],
    [{ ...least, permission: { words: "", date: "2026-12-23" } }, "permission"],
    [{ ...least, permission: { ...permission, date: "2026-02-31" } }, "permission"],
    [{ ...least, permission: { ...permission, date: "yesterday" } }, "permission"],
    [[least], "fabulartor"],
    [null, "fabulartor"],
    [7, "fabulartor"],
    ["Some Artist", "fabulartor"],
  ] as const) {
    expect(() => answers(given)).toThrow(new RegExp(`^artist\\.json: .*${says}`));
  }
});

test("a picture is known by its first bytes, whatever it is called", () => {
  for (const kind of Object.keys(HEADS)) expect([kind, pictureKind(head(kind))]).toEqual([kind, kind.split(",")[0]]);
  const bytes = (text: string) => Uint8Array.from(Buffer.from(text, "latin1"));
  for (const other of ["", "\xff\xd8", "a letter to a friend, not a picture", "BMW, a letter about a motor car", "%PDF-1.7\n%\xe2\xe3\xcf\xd3 and so on and on", "<svg xmlns='http://www.w3.org/2000/svg'>", "\0\0\0\x20ftypisom\0\0\x02\0isomiso2mp41", "RIFF\x24\0\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0"]) {
    expect([other, pictureKind(bytes(other))]).toEqual([other, undefined]);
  }
});

test("a folder with no artist.json is nobody's packet: used as it is, links and all", () => {
  const kept = folderOf({ "real.png": png });
  const dir = folderOf({ "notes.jpg": "not a picture, and not this one's business" });
  symlinkSync(join(kept, "real.png"), join(dir, "001.png"));
  expect(packet(dir, fresh())).toEqual({ pictures: dir, answers: {} });
  expect(pictures(dir)).toEqual(["001.png", "notes.jpg"]);
});

test("a packet's folder is taken only when all of it is plain files, and its pictures are pictures", () => {
  const good = folderOf({ "artist.json": artist, "001.heic": head("heic"), "ink/002.png": png, "notes.txt": "hung low", ".DS_Store": "x" });
  expect(packet(good, fresh())).toEqual({ pictures: good, answers: { name: "Some Artist" } });

  const linked = folderOf({ "artist.json": artist, "001.png": png });
  mkdirSync(join(linked, "ink"));
  symlinkSync(join(good, "ink/002.png"), join(linked, "ink/002.png"));
  expect(() => packet(linked, fresh())).toThrow('"ink/002.png"');
  // A linked folder too, whatever it is called: as a Mac calls its own, or hidden.
  for (const name of ["__MACOSX", ".hidden"]) {
    const around = folderOf({ "artist.json": artist, "001.png": png });
    symlinkSync(join(good, "ink"), join(around, name));
    expect(() => packet(around, fresh())).toThrow(`"${name}"`);
  }
  const within = folderOf({ "artist.json": artist, "001.png": png, ".hidden/notes.jpg": "passed over, being plain" });
  expect(packet(within, fresh()).pictures).toBe(within);
  symlinkSync(join(good, "001.heic"), join(within, ".hidden/002.heic"));
  expect(() => packet(within, fresh())).toThrow('".hidden/002.heic"');
  // Answers that are a link to nothing are still answers, so this is a packet, and is refused.
  const dangling = folderOf({ "001.png": png });
  symlinkSync(join(dangling, "nowhere.json"), join(dangling, "artist.json"));
  expect(() => packet(dangling, fresh())).toThrow('"artist.json"');

  expect(() => packet(folderOf({ "artist.json": artist, "ink/001.JPG": "a letter" }), fresh())).toThrow('"ink/001.JPG"');
  expect(() => packet(folderOf({ "artist.json": "{ name:", "001.png": png }), fresh())).toThrow("artist.json");
  expect(() => packet(folderOf({ "artist.json": artist + " ".repeat(2 ** 20), "001.png": png }), fresh())).toThrow("megabyte");
  expect(() => packet(folderOf({ "artist.json": artist, "001.png": png }), fresh(), 100)).toThrow("too big");
  const many = Object.fromEntries(Array.from({ length: 600 }, (_, i) => [`${i}.txt`, ""]));
  expect(() => packet(folderOf({ "artist.json": artist, ...many }), fresh())).toThrow("600");
});

const canUnzip = !!Bun.which("unzip");
if (!canUnzip) console.warn("no unzip: reading an artist's zip is not tested");

test.skipIf(!canUnzip)("a zip gives the same packet however it was zipped", () => {
  const files: Entry[] = [{ name: "artist.json", data: artist }, { name: "001.png", data: png }, { name: "ink/002.png", data: png }];
  const unix = files.map((file) => ({ ...file, name: file.name.replace("002", "Zoë 2"), packed: true, mode: 0o100644 }));
  const zips: Record<string, Entry[]> = {
    "as a browser writes it": files,
    compressed: unix,
    "zipped again in Finder": [
      { name: "some-artist/", data: "", mode: 0o040755 },
      ...unix.map((file) => ({ ...file, name: `some-artist/${file.name}` })),
      { name: "some-artist/.DS_Store", data: "x", mode: 0o100644 },
      { name: "__MACOSX/some-artist/._001.png", data: "x", mode: 0o100644 },
    ],
    "by a tool that gives nobody leave to read": files.map((file) => ({ ...file, mode: 0o100000 })),
  };
  for (const [how, entries] of Object.entries(zips)) {
    const got = packet(zipOf(entries), fresh());
    const second = entries.some(({ name }) => name.includes("Zoë 2")) ? "ink/Zoë 2.png" : "ink/002.png";
    const all = (readdirSync(got.pictures, { recursive: true }) as string[]).map((name) => name.normalize("NFC")).sort();
    // Nothing hidden and nothing a Mac added: only what the artist put there.
    expect([how, got.answers, all]).toEqual([how, { name: "Some Artist" }, ["001.png", "artist.json", "ink", second]]);
  }
  // A full set zipped in Finder has a second, hidden file for each of its pictures: none of them comes out.
  const full = Array.from({ length: 512 }, (_, i) => [{ name: `p/${i}.png`, data: png }, { name: `__MACOSX/p/._${i}.png`, data: "x" }]).flat();
  const whole = packet(zipOf([{ name: "p/artist.json", data: artist }, ...full]), fresh()).pictures;
  expect(pictures(whole)).toHaveLength(512);
  expect(readdirSync(whole, { recursive: true })).toHaveLength(513);
  expect(readdirSync(dirname(whole))).toEqual(["p"]);
});

test.skipIf(!canUnzip)("a zip that is not a safe packet is refused, saying why, with nothing unpacked", () => {
  const first: Entry = { name: "artist.json", data: artist, mode: 0o100644 };
  const picture: Entry = { name: "001.png", data: png, mode: 0o100644 };
  const outside = fresh();
  for (const [why, entries] of [
    ['"001.png"', [first, { name: "001.png", data: "/etc/hosts", mode: 0o120777 }]],
    ...["__MACOSX/._001.png", ".hidden"].map((name) => [`"${name}"`, [first, picture, { name, data: "/etc/hosts", mode: 0o120777 }]]),
    // A link to a folder, then a file put through it.
    ['"d"', [first, { name: "d", data: outside, mode: 0o120777 }, { name: "d/001.png", data: png, mode: 0o100644 }]],
    ["password", [first, { ...picture, locked: true }]],
    ["600", [first, ...Array.from({ length: 600 }, (_, i) => ({ name: `${i}.txt`, data: "" }))]],
    ...["../out.png", "a/../../out.png", join(outside, "out.png"), "..\\out.png", "a\\..\\..\\out.png"].map((name) => [JSON.stringify(name), [first, { ...picture, name }]]),
    ["read to its end", [first, { ...picture, torn: true }]],
    // Its own list says ten bytes.
    ["too big", [first, { name: "001.png", data: "0".repeat(90_000), packed: true, says: 10, mode: 0o100644 }]],
  ] as [string, Entry[]][]) {
    const into = join(fresh(), "into");
    mkdirSync(into);
    expect(() => packet(zipOf(entries), into, 50_000)).toThrow(why);
    expect([why, readdirSync(into), readdirSync(dirname(into))]).toEqual([why, [], ["into"]]);
  }
  expect(readdirSync(outside)).toEqual([]);
});

test.skipIf(!canUnzip)("a zip that would lose a picture, or is no packet, is refused", () => {
  const first: Entry = { name: "artist.json", data: artist };
  const twice = zipOf([first, { name: "001.png", data: png }, { name: "001.png", data: head("jpg") }]);
  expect(() => packet(twice, fresh())).toThrow('"001.png" is there twice');
  expect(() => packet(zipOf([first, { name: "001.jpg", data: "a letter" }]), fresh())).toThrow('"001.jpg"');
  expect(() => packet(zipOf([{ name: "001.png", data: png }]), fresh())).toThrow("no artist.json");
  // Two folders: neither is the one wrapped round everything.
  expect(() => packet(zipOf([{ ...first, name: "a/artist.json" }, { name: "b/001.png", data: png }]), fresh())).toThrow("no artist.json");
  const torn = join(fresh(), "torn.zip");
  writeFileSync(torn, "not a zip at all");
  expect(() => packet(torn, fresh())).toThrow("zip");
});

const site = join(import.meta.dir, "..", "scripts", "site.mjs");
/** What a run that cannot start says first, before it says how it is used. */
const complaint = (...args: string[]) => spawnSync(process.execPath, [site, ...args, "--out", join(fresh(), "out")], { encoding: "utf8", timeout: 60_000 }).stderr.split("\n")[0];

test("an option beats the packet's answer, and what is left of the packet is held to the options' rules", () => {
  const long = "t".repeat(81);
  const dir = folderOf({ "artist.json": JSON.stringify({ ...least, tagline: long, link: "example.org" }), "001.png": png });
  expect(complaint(dir)).toStartWith('artist.json: "tagline":');
  // The packet's tagline is put right, so the next thing wrong with it is said instead.
  expect(complaint(dir, "--tagline", "paper, alive")).toStartWith('artist.json: "link":');
  expect(complaint(dir, "--tagline", `${long}t`)).toStartWith("--tagline:");
  // One the page would drop without a word, for all that it starts as an address does.
  expect(complaint(dir, "--tagline", "paper, alive", "--link", "https://exam ple.org/")).toStartWith("--link:");
});
