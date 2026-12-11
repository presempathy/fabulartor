// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { local, localFile } from "../local";

let home = "";
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "fabulartor-home-"));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

/** Writes `text` as this machine's file for the site keyed `key`, and returns its path. */
function file(key: string, text: string): string {
  const path = join(home, ".config", "fabulartor", key, "config.toml");
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
  return path;
}

test("the file is ~/.config/fabulartor/<the site's key>/config.toml", () => {
  expect(localFile("/home/a", "harbour-prints")).toBe("/home/a/.config/fabulartor/harbour-prints/config.toml");
});

test("with no file, or one that says nothing, a site has no whiteouts", () => {
  expect(local(home, "harbour-prints")).toEqual({ whiteouts: false });
  file("harbour-prints", "# nothing here\n");
  expect(local(home, "harbour-prints")).toEqual({ whiteouts: false });
});

test("whiteouts = true turns them on for that site alone", () => {
  file("harbour-prints", "whiteouts = true   # the bored invert and all\n");
  expect(local(home, "harbour-prints")).toEqual({ whiteouts: true });
  expect(local(home, "fabulartor")).toEqual({ whiteouts: false });
  file("fabulartor", "whiteouts = false\n");
  expect(local(home, "fabulartor")).toEqual({ whiteouts: false });
});

test("anything else in the file makes local() throw, naming the file", () => {
  for (const text of ['whiteouts = "yes"\n', "whiteouts = 1\n", "colour = true\n", "whiteouts = \n", "[whiteouts]\n"]) {
    const path = file("harbour-prints", text);
    expect(() => local(home, "harbour-prints"), text).toThrow(path);
  }
});
