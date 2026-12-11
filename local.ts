// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// What this machine adds to a site's build, kept outside every repository in
// ~/.config/fabulartor/<the site's key>/config.toml. Today it holds one thing:
//
//   whiteouts = true   # unset or false: no frame washes out to white
//
// vite.config.ts reads it when the site is built, so a build on a machine without the file gets
// the defaults. Anything else in the file stops the build, naming the file.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Bun's own TOML reader, the one part of Bun used here: Vite runs under Bun (`bun --bun vite`).
declare const Bun: { TOML: { parse(text: string): unknown } } | undefined;

export type Local = { whiteouts: boolean };

/** Where this machine keeps its settings for the site keyed `key`. */
export const localFile = (home: string, key: string) => join(home, ".config", "fabulartor", key, "config.toml");

/** This machine's settings for the site keyed `key`: the defaults without a file. */
export function local(home: string, key: string): Local {
  const file = localFile(home, key);
  if (!existsSync(file)) return { whiteouts: false };
  if (typeof Bun === "undefined") throw new Error(`${file}: read only under Bun; run Vite as \`bun --bun vite\``);
  let table: unknown;
  try {
    table = Bun.TOML.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
  for (const [name, value] of Object.entries(table as Record<string, unknown>)) {
    if (name !== "whiteouts") throw new Error(`${file}: ${name} is not a setting here (only whiteouts is)`);
    if (typeof value !== "boolean") throw new Error(`${file}: whiteouts is ${JSON.stringify(value)}, not true or false`);
  }
  return { whiteouts: (table as Record<string, unknown>).whiteouts === true };
}
