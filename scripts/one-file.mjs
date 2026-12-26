// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// A site as one page that opens by double-clicking. A browser lets a page opened from a file run
// what is written in it, and neither run nor fetch a file beside it. So both modes and the art go
// into the page, and its requests for art are sent to addresses that hold the art themselves.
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
export const holding = (id, value) => `<script id="${id}" type="application/json">${JSON.stringify(value).replaceAll("<", "\\u003c")}</script>`;

/** Something for whoever reads the page's source, and for no browser. */
export function remark(text) {
  if (/--!?>/.test(text)) throw new Error("a licence holds text that would end its comment early");
  return `<!--\n${text}\n-->`;
}

/** The page, script and stylesheet of a build, and the licences of what is in it. Throws unless it is made of one of each. */
export function parts(dir) {
  const html = readFileSync(join(dir, "index.html"), "utf8");
  const asked = [];
  const page = html.replace(/<(?:script|link)\b[^>]*\s(?:src|href)="\.\/([^"]+)"[^>]*>(?:<\/script>)?\s*/g, (_, file) => {
    asked.push(file);
    return "";
  });
  const files = [...new Set([...asked, ...readdirSync(join(dir, "assets")).map((name) => `assets/${name}`)])];
  const [script, style] = [".js", ".css"].map((kind) => asked.find((file) => file.endsWith(kind)));
  if (!script || !style || files.length !== 2) throw new Error(`a page is made of one script and one stylesheet, and this build has: ${files.join(", ")}`);
  return { page, script: readFileSync(join(dir, script), "utf8"), style: readFileSync(join(dir, style), "utf8"), notices: readFileSync(join(dir, "licenses.txt"), "utf8") };
}

/** A build's `page` with its style in its head and `scripts` last, once what it says while it loads has been read. */
export function joined({ page, style }, scripts) {
  if (/<\/style/i.test(style)) throw new Error("the stylesheet holds text that would end it early inside a page");
  for (const end of ["</head>", "</body>"]) if (!page.includes(end)) throw new Error(`the page has no ${end}, where something is to go`);
  // Functions, since "$&" in a string would be taken for a pattern.
  return page.replace("</head>", () => `<style>${style}</style>\n</head>`).replace("</body>", () => `${scripts.join("\n")}\n</body>`);
}

/** Every file of the art in the folder `dir`, as the page asks for it and as an address that holds it. */
export function artIn(dir) {
  const held = {};
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    const type = TYPES[extname(file)];
    if (!type) throw new Error(`the art has a file this does not know how to put in one page: ${relative(dir, file)}`);
    held[`./art/${relative(dir, file)}`] = `data:${type};base64,${readFileSync(file, "base64")}`;
  }
  return held;
}

/**
 * One page holding the build in the folder `clear`, the one in `wild` if there is one, whose links
 * to each other are "?wild" and "?", and `art`, as `artIn` gives it.
 */
export function oneFile({ clear, wild }, art = {}) {
  const first = parts(clear);
  const second = wild && parts(wild);
  if (second && second.style !== first.style) throw new Error("the two modes' stylesheets differ, and one page has one");
  // Once, when both modes are made of the same.
  const notices = [...new Set([first, ...(second ? [second] : [])].map((mode) => remark(mode.notices)))];
  return joined(first, [...notices, holding("clear", first.script), ...(second ? [holding("wild", second.script)] : []), holding("art", art), `<script>(${start})(window, document);</script>`]);
}
