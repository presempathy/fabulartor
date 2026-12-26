#!/usr/bin/env bun
// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The form an artist fills in (src/form/), as one page: it opens by double-clicking, and is the
// one file to put online. The engine is inside it, to show their pictures moving.
//
//   bun scripts/form.mjs [OUT]       writes OUT/index.html; OUT is dist-form/ here unless given
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { holding, joined, oneFile, parts, remark } from "./one-file.mjs";

const root = resolve(import.meta.dirname, "..");
const out = resolve(process.argv[2] ?? join(root, "dist-form"));
const part = join(out, ".index.html.part");
const work = realpathSync(mkdtempSync(join(tmpdir(), "fabulartor-form-")));
process.on("exit", () => [work, part].forEach((left) => rmSync(left, { recursive: true, force: true })));

// The engine as it comes, clear, showing the art it is handed and no other. Blank is a setting's
// own value, so that none of these in this checkout's .env files, which are another site's, is taken.
for (const name of Object.keys(process.env)) if (name.startsWith("VITE_SITE_")) delete process.env[name];
const own = { NAME: "", TAGLINE: "", DESCRIPTION: "", WORD: "", LETTERS: "", OTHER: "", KEY: "fabulartor-form", MODE: "clear", YOUR_ART: "off", MADE_UP: "off" };
const env = { ...process.env, NODE_ENV: "production", ...Object.fromEntries(Object.entries(own).map(([name, value]) => [`VITE_SITE_${name}`, value])) };
function build(name, ...from) {
  execFileSync(process.execPath, ["--bun", "vite", "build", ...from, "--config", join(root, "vite.config.ts"), "--logLevel", "warn", "--emptyOutDir", "--outDir", join(work, name)], { cwd: root, stdio: "inherit", env });
  return join(work, name);
}

const clear = build("engine");
const engine = oneFile({ clear });
const form = parts(build("form", "src/form"));
// It is put into the page as it is, where either of these would end it early.
if (/<\/script|<!--/i.test(form.script)) throw new Error("the form's script holds text that would end it early inside a page");
// The page goes out alone, so the licences are in it, where a site has files beside it: the
// engine's, and those of the libraries in the engine and in the form.
const licences = [readFileSync(join(root, "LICENSE-MIT"), "utf8"), parts(clear).notices, form.notices].map(remark);
const page = joined(form, [...licences, holding("engine", engine), `<script type="module">${form.script}</script>`]);
mkdirSync(out, { recursive: true });
writeFileSync(part, page);
renameSync(part, join(out, "index.html"));
console.log(`the form: ${join(out, "index.html")} (opens by double-clicking)`);
