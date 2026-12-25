#!/usr/bin/env bun
// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// One artist's finished site from a folder of their pictures: clear mode at the root, wild mode
// in wild/, each linking to the other, showing their art and no other. Needs ImageMagick 7
// (`magick`) and `zip`.
//
//   bun scripts/site.mjs DIR --name "Artist" [--link URL] [--tagline TEXT] [--description TEXT]
//                            [--word WORD] [--key KEY] [--out DIR]
//
// Writes OUT/KEY/ (site/, the folder to put online, and a note for the artist) and the same as
// OUT/KEY.zip; OUT is sites/ here unless --out says. A second run for the same key replaces both.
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

function stop(why, code = 1) {
  console.error(why);
  process.exit(code);
}

const text = { type: "string" };
let given;
let own;
try {
  given = parseArgs({ allowPositionals: true, options: { name: text, link: text, tagline: text, description: text, word: text, key: text, out: text } });
  if (given.positionals.length !== 1) throw new Error("give one folder of pictures");
  own = settings(given.values);
  // The page drops a credit link that is not a web address, so one is refused here, where it is seen.
  if (given.values.link && !/^https?:\/\/[^\s/]/i.test(given.values.link)) throw new Error(`--link: ${JSON.stringify(given.values.link)} is not an http(s) address`);
} catch (error) {
  stop(`${error.message}\nusage: just site DIR --name "Artist" [--link URL] [--tagline TEXT] [--description TEXT] [--word WORD] [--key KEY] [--out DIR]`, 2);
}
const pictures = resolve(given.positionals[0]);
if (!existsSync(pictures) || !statSync(pictures).isDirectory()) stop(`not a folder: ${pictures}`, 2);
for (const tool of ["magick", "zip"]) if (!Bun.which(tool)) stop(`${tool} is not installed, and this needs it`);

const name = own.VITE_SITE_NAME;
const key = own.VITE_SITE_KEY;
const out = resolve(given.values.out ?? join(root, "sites"));
const folder = join(out, key);
const zip = join(out, `${key}.zip`);
// Only what an earlier run made is ever replaced.
if ((existsSync(folder) || existsSync(zip)) && !existsSync(join(folder, NOTE))) stop(`${folder} or its .zip is there and was not made by this: move it, or give another --key`);

mkdirSync(out, { recursive: true });
// Beside where the site goes, so it moves into place by a rename. Its real path, since Vite
// mistakes a page reached through a linked folder for one outside the site.
const work = realpathSync(mkdtempSync(join(out, ".building-")));
process.on("exit", () => rmSync(work, { recursive: true, force: true }));
// Unheard, these end the run without its "exit", and leave the artist's pictures there.
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => process.exit(1));

const engine = join(work, "engine");
mkdirSync(engine);
for (const part of ["index.html", "package.json", "tsconfig.json", "vite.config.ts", "local.ts", "src", "scripts"]) cpSync(join(root, part), join(engine, part), { recursive: true });
symlinkSync(join(root, "node_modules"), join(engine, "node_modules"));

const made = join(work, key);
const site = join(made, "site");
mkdirSync(made);
const bun = (args, env = {}) => execFileSync(process.execPath, args, { cwd: engine, stdio: "inherit", env: { ...process.env, ...env } });
try {
  bun(["scripts/art.mjs", pictures, "--credit", name, ...(given.values.link ? ["--credit-url", given.values.link] : [])]);
  for (const [mode, other, to] of [["clear", "wild/", site], ["wild", "../", join(site, "wild")]]) {
    // Under any other NODE_ENV the page is a slower one, with this computer's folders named in it.
    bun(["--bun", "vite", "build", "--logLevel", "warn", "--emptyOutDir", "--outDir", to], { ...own, NODE_ENV: "production", VITE_SITE_MODE: mode, VITE_SITE_OTHER: other });
  }
} catch (error) {
  // What failed has said why, above.
  stop(`no site was made (${error.message.split("\n")[0]})`);
}

copyFileSync(join(root, "LICENSE-MIT"), join(made, "engine-license.txt"));
writeFileSync(
  join(made, NOTE),
  `${name}: your art, alive

The "site" folder is a whole website made from your pictures. It needs no account, no
database and no upkeep, and it shows your art and nobody else's.

To put it online: upload everything inside "site" to any web host that serves plain
files. It works at the top of an address or in a folder of one.

  /        your pictures, each hung whole, in calm surroundings
  /wild/   the same pictures at their strangest

Opening index.html by double-clicking it does not work: browsers only run a page like
this from a web address.

To add or drop pictures, the site is made again from the new folder of pictures.

The pictures are yours. The code that moves them is fabulartor; its licence is in
engine-license.txt and covers the code alone.
`,
);
execFileSync("zip", ["-qrX", `${key}.zip`, key], { cwd: work, stdio: "inherit" });

rmSync(folder, { recursive: true, force: true });
renameSync(made, folder);
renameSync(join(work, `${key}.zip`), zip);
console.log(`
${name}: ${folder}
to send:  ${zip}
the word: ${own.VITE_SITE_WORD ?? "fabulous"} (typed on the page, it writes ${own.VITE_SITE_LETTERS})
to look:  python3 -m http.server 3330 --bind 127.0.0.1 -d '${join(folder, "site")}'
          then http://127.0.0.1:3330/ and http://127.0.0.1:3330/wild/`);
