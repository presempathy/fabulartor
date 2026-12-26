// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The libraries a built page has in it, and their licences (scripts/notices.mjs). What a whole
// build writes of them is in form.test.ts and artist-site.test.ts.
import { expect, test } from "bun:test";
import { listed } from "../scripts/notices.mjs";

test("each library is listed with the licence its package came with", () => {
  const text = listed([
    { name: "one", version: "1.2.3", identifier: "Zlib", text: "Copyright One" },
    { name: "@two/three", version: "4.0.0", text: "Copyright Two" },
  ]);
  expect(text).toContain("one 1.2.3 (Zlib)\n\nCopyright One\n");
  expect(text).toContain("@two/three 4.0.0\n\nCopyright Two\n");
});

test("one whose package came without its licence has the one its makers publish, until it brings its own", () => {
  const fiber = { name: "@react-three/fiber", version: "9.8.2", identifier: "MIT" };
  const text = listed([fiber]);
  expect(text).toMatch(/Copyright \(c\) 2019-\d+ Poimandres/);
  expect(text).toContain("The above copyright notice and this permission notice shall be included in all");
  expect(listed([{ ...fiber, text: "Its own" }])).toContain("(MIT)\n\nIts own\n");
  expect(listed([{ ...fiber, text: "Its own" }])).not.toContain("Poimandres");
});

test("a library with no licence to show, or a page with no libraries, stops the build", () => {
  expect(() => listed([{ name: "new-one", version: "1.0.0", identifier: "MIT" }])).toThrow("new-one 1.0.0");
  // As if the list had not been made: every page here has some.
  expect(() => listed([])).toThrow("no libraries");
});
