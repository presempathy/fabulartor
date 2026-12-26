#!/usr/bin/env bun
// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// One artist's finished site from a folder of their pictures: clear mode at the root, wild mode
// in wild/, each linking to the other, showing their art and no other. Needs ImageMagick 7
// (`magick`) and `zip`, and `unzip` for a packet in a .zip.
//
//   bun scripts/site.mjs DIR --name "Artist" [--link URL] [--tagline TEXT] [--description TEXT]
//                            [--word WORD] [--key KEY] [--out DIR]
//   bun scripts/site.mjs PACKET              a folder with the artist's answers in it, in an
//                                            artist.json, or a .zip of one; an option beats an answer
//
// Writes OUT/KEY/ (site/, the folder to put online; KEY.html, the same in one page that opens by
// double-clicking; and a note for the artist) and the same as OUT/KEY.zip; OUT is sites/ here
// unless --out says. A second run for the same key replaces both.
//
// The build happens in a scratch copy of the engine, so this checkout's public/art and .env files
// are neither used nor touched, and no artist's pictures or settings reach another's site.
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

const root = resolve(import.meta.dirname, "..");
const NOTE = "READ ME.txt";

// Settings of another site, in the environment or a .env file Bun read, are not this one's.
for (const name of Object.keys(process.env)) if (name.startsWith("VITE_SITE_")) delete process.env[name];
const { settings } = await import("./site-plan.mjs");
const { cropped, packet } = await import("./packet.mjs");
const { artIn, oneFile } = await import("./one-file.mjs");
const { isLink } = await import("../src/packet.ts");

function stop(why, code = 1) {
  console.error(why);
  process.exit(code);
}

const USAGE = `usage: just site DIR --name "Artist" [--link URL] [--tagline TEXT] [--description TEXT] [--word WORD] [--key KEY] [--out DIR]
       just site PACKET        (a folder with an artist.json, or a .zip of one; the options above beat its answers)`;
const text = { type: "string" };
let given;
try {
  given = parseArgs({ allowPositionals: true, options: { name: text, link: text, tagline: text, description: text, word: text, key: text, out: text } });
  if (given.positionals.length !== 1) throw new Error("give one folder of pictures, or one packet");
} catch (error) {
  stop(`${error.message}\n${USAGE}`, 2);
}
const from = resolve(given.positionals[0]);
if (!existsSync(from) || !(statSync(from).isDirectory() || /\.zip$/i.test(from))) stop(`not a folder or a .zip: ${from}`, 2);

const out = resolve(given.values.out ?? join(root, "sites"));
mkdirSync(out, { recursive: true });
// Beside where the site goes, so it moves into place by a rename. Its real path, since Vite
// mistakes a page reached through a linked folder for one outside the site.
const work = realpathSync(mkdtempSync(join(out, ".building-")));
process.on("exit", () => rmSync(work, { recursive: true, force: true }));
// Unheard, these end the run without its "exit", and leave the artist's pictures there.
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => process.exit(1));

let packed;
try {
  packed = packet(from, work);
} catch (error) {
  stop(`${from}: ${error.message}`);
}
const of = { ...packed.answers, ...given.values };
let own;
try {
  own = settings(of);
  // The page drops a credit link that is not a web address, so one is refused here, where it is seen.
  if (of.link && !isLink(of.link)) throw new Error(`--link: ${JSON.stringify(of.link)} is not an http(s) address`);
} catch (error) {
  // An answer that is at fault is not blamed on an option nobody gave.
  const why = error.message.replace(/^--([a-z]+)/, (option, key) => (key in packed.answers && !(key in given.values) ? `artist.json: "${key}"` : option));
  stop(`${why}\n${USAGE}`, 2);
}
for (const tool of ["magick", "zip"]) if (!Bun.which(tool)) stop(`${tool} is not installed, and this needs it`);

const name = own.VITE_SITE_NAME;
const key = own.VITE_SITE_KEY;
const folder = join(out, key);
const zip = join(out, `${key}.zip`);
// Only what an earlier run made is ever replaced.
if ((existsSync(folder) || existsSync(zip)) && !existsSync(join(folder, NOTE))) stop(`${folder} or its .zip is there and was not made by this: move it, or give another --key`);

let pictures;
try {
  if (packed.corners.size) console.log(`cropping ${packed.corners.size} of the pictures`);
  pictures = cropped(packed, work);
} catch (error) {
  stop(`${from}: ${error.message}`);
}

const engine = join(work, "engine");
mkdirSync(engine);
for (const part of ["index.html", "package.json", "tsconfig.json", "vite.config.ts", "local.ts", "src", "scripts"]) cpSync(join(root, part), join(engine, part), { recursive: true });
symlinkSync(join(root, "node_modules"), join(engine, "node_modules"));

// In a folder of its own: an artist may be called Wild, or Engine, as folders here are.
const done = join(work, "done");
const made = join(done, key);
const site = join(made, "site");
mkdirSync(made, { recursive: true });
const bun = (args, env = {}) => execFileSync(process.execPath, args, { cwd: engine, stdio: "inherit", env: { ...process.env, ...env } });
try {
  bun(["scripts/art.mjs", pictures, "--credit", name, ...(of.link ? ["--credit-url", of.link] : [])]);
  // Under any other NODE_ENV the page is a slower one, with this computer's folders named in it.
  const build = (mode, other, to) => bun(["--bun", "vite", "build", "--logLevel", "warn", "--emptyOutDir", "--outDir", to], { ...own, NODE_ENV: "production", VITE_SITE_MODE: mode, VITE_SITE_OTHER: other });
  build("clear", "wild/", site);
  build("wild", "../", join(site, "wild"));
  // Again for the one page, where the other mode is not in another folder; its art is the site's.
  rmSync(join(engine, "public"), { recursive: true });
  const [clear, wild] = ["clear", "wild"].map((mode) => join(work, mode));
  build("clear", "?wild", clear);
  build("wild", "?", wild);
  writeFileSync(join(made, `${key}.html`), oneFile({ clear, wild }, artIn(join(site, "art"))));
} catch (error) {
  // What failed has said why, above.
  stop(`no site was made (${error.message.split("\n")[0]})`);
}

copyFileSync(join(root, "LICENSE-MIT"), join(made, "engine-license.txt"));
writeFileSync(
  join(made, NOTE),
  `${name}: your art, alive

To see it now, on a computer: double-click ${key}.html. It needs no internet.

The "site" folder is the same thing as a whole website. It needs no account, no database
and no upkeep, and it shows your art and nobody else's.

To put it online: upload everything inside "site" to any web host that serves plain
files. It works at the top of an address or in a folder of one.

  /        your pictures, each hung whole, in calm surroundings
  /wild/   the same pictures at their strangest

The index.html inside "site" does not open by double-clicking: browsers only run a page
like that from a web address.

To add or drop pictures, the site is made again from the new folder of pictures.

The pictures are yours. The code that moves them is fabulartor; its licence is in
engine-license.txt and covers the code alone. The libraries it uses are in the licenses.txt
files inside "site", with their licences, which ask to stay there.
`,
);
execFileSync("zip", ["-qrX", `${key}.zip`, key], { cwd: done, stdio: "inherit" });

rmSync(folder, { recursive: true, force: true });
renameSync(made, folder);
renameSync(join(done, `${key}.zip`), zip);
console.log(`
${name}: ${folder}
to look:  ${join(folder, `${key}.html`)} (opens by double-clicking)
to send:  ${zip}
the word: ${own.VITE_SITE_WORD ?? "fabulous"} (typed on the page, it writes ${own.VITE_SITE_LETTERS})`);
