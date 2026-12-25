// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// A site as one page that opens by double-clicking. A browser lets a page opened from a file run
// what is written in it and nothing beside it: no script of the usual kind, no fetch(). So both
// modes and the art go into the page, and its requests for art are answered from there.
import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative } from "node:path";

const TYPES = { ".json": "application/json", ".webp": "image/webp" };

/** What the page runs first, as text, so it uses nothing from outside itself: it hands the page its art, then starts the mode its address asks for. */
export function start(window, document) {
  const held = (id) => JSON.parse(document.getElementById(id).textContent);
  const art = held("art");
  const ask = window.fetch.bind(window);
  window.fetch = (what, how) => ask(Object.hasOwn(art, what) ? art[what] : what, how);
  const mode = document.createElement("script");
  mode.type = "module";
  mode.textContent = held(window.location.search === "?wild" ? "wild" : "clear");
  document.body.append(mode);
}

/** A script the browser reads and does not run. No "<" is left in it to end it early. */
const holding = (id, value) => `<script id="${id}" type="application/json">${JSON.stringify(value).replaceAll("<", "\\u003c")}</script>`;

/** The page, script and stylesheet of a build. Throws unless it is made of one of each. */
function parts(dir) {
  const html = readFileSync(join(dir, "index.html"), "utf8");
  const asked = [];
  const page = html.replace(/<(?:script|link)\b[^>]*\s(?:src|href)="\.\/([^"]+)"[^>]*>(?:<\/script>)?\s*/g, (_, file) => {
    asked.push(file);
    return "";
  });
  const files = [...new Set([...asked, ...readdirSync(join(dir, "assets")).map((name) => `assets/${name}`)])];
  const [script, style] = [".js", ".css"].map((kind) => asked.find((file) => file.endsWith(kind)));
  if (!script || !style || files.length !== 2) throw new Error(`a page is made of one script and one stylesheet, and this build has: ${files.join(", ")}`);
  return { page, script: readFileSync(join(dir, script), "utf8"), style: readFileSync(join(dir, style), "utf8") };
}

/**
 * One page holding the builds in the folders `clear` and `wild`, whose links to each other are
 * "?wild" and "?", and every file of the folder `art`.
 */
export function oneFile(clear, wild, art) {
  const { page, script, style } = parts(clear);
  const held = {};
  for (const entry of readdirSync(art, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    const type = TYPES[extname(file)];
    if (!type) throw new Error(`the art has a file this does not know how to put in one page: ${relative(art, file)}`);
    held[`./art/${relative(art, file)}`] = `data:${type};base64,${readFileSync(file, "base64")}`;
  }
  const last = [holding("clear", script), holding("wild", parts(wild).script), holding("art", held), `<script>(${start})(window, document);</script>`].join("\n");
  // Functions, since "$&" in a string would be taken for a pattern.
  return page.replace("</head>", () => `<style>${style}</style>\n</head>`).replace("</body>", () => `${last}\n</body>`);
}
