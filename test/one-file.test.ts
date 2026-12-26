// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// A site as one page that opens by double-clicking (scripts/one-file.mjs), read as a browser
// reads it: what its scripts hold, and what the one that runs then does.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { artIn, oneFile, start } from "../scripts/one-file.mjs";

const scratch = mkdtempSync(join(tmpdir(), "fabulartor-one-file-"));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

/** A folder such as `vite build` writes, holding `script`. */
function built(name: string, script: string, more = "", style = "p { color: red }", notices = "Copyright Some Library"): string {
  const dir = join(scratch, name);
  mkdirSync(join(dir, "assets"), { recursive: true });
  writeFileSync(join(dir, "assets", "index-a.js"), script);
  writeFileSync(join(dir, "assets", "index-b.css"), style);
  writeFileSync(join(dir, "licenses.txt"), notices);
  writeFileSync(
    join(dir, "index.html"),
    `<!doctype html><html><head><title>Zoë</title>
<script type="module" crossorigin src="./assets/index-a.js"></script>
<link rel="stylesheet" crossorigin href="./assets/index-b.css">${more}
</head><body><div id="root"></div></body></html>`,
  );
  return dir;
}

// Text that would end a script early, or hide the rest of the page, if it were put in as it is.
const clear = 'const a = "</script><!--<script>", b = "北斎 $& $1";';
const picture = Buffer.from([0x52, 0x49, 0x46, 0x46, 0x00, 0xff, 0x80]);
const art = join(scratch, "art");
mkdirSync(join(art, "set-1", "full"), { recursive: true });
writeFileSync(join(art, "index.json"), '{ "credit": "Zoë" }');
writeFileSync(join(art, "set-1", "full", "p.webp"), picture);

const page = oneFile({ clear: built("clear", clear), wild: built("wild", "wild()") }, artIn(art));

/** The page's scripts as a browser finds them, and every file it would ask for. */
async function parsed(html: string) {
  const scripts: { id: string | null; type: string | null; text: string }[] = [];
  const files: string[] = [];
  const at = (element: { getAttribute(name: string): string | null }) => files.push(...["src", "href"].flatMap((name) => element.getAttribute(name) ?? []));
  await new HTMLRewriter()
    .on("*", { element: at })
    .on("script", {
      element: (element) => void scripts.push({ id: element.getAttribute("id"), type: element.getAttribute("type"), text: "" }),
      text: ({ text }) => void (scripts.at(-1)!.text += text),
    })
    .transform(new Response(html))
    .text();
  return { scripts, files };
}

/** Starts the page at an address ending in `search`, as its one plain script does: what that adds to it, and its fetch. */
async function opened(search: string) {
  const { scripts } = await parsed(page);
  const added: { type?: string; textContent?: string }[] = [];
  const asked: unknown[] = [];
  const window = { location: { search }, fetch: (what: string, how?: unknown) => (what.startsWith("data:") ? fetch(what) : (asked.push([what, how]), Promise.resolve("the web"))) };
  const document = {
    getElementById: (id: string) => ({ textContent: scripts.find((script) => script.id === id)!.text }),
    createElement: () => ({}),
    body: { append: (element: object) => added.push(element) },
  };
  expect(scripts.filter((script) => script.type === null).map((script) => script.text)).toEqual([`(${start})(window, document);`]);
  start(window, document);
  return { added, asked, window };
}

test("the page needs no other file, and keeps the head of the site's own", async () => {
  const { files } = await parsed(page);
  expect(files).toEqual([]);
  expect(page).toContain("<title>Zoë</title>");
  expect(page).toContain("<style>p { color: red }</style>");
  // What it says while it loads is read before the art, which is long.
  expect(page.indexOf('<div id="root">')).toBeLessThan(page.indexOf("<script"));
});

test("it opens in clear mode, and in wild mode at ?wild, running each script as it was built", async () => {
  expect((await opened("")).added).toEqual([{ type: "module", textContent: clear }]);
  // Where wild mode's link back goes.
  expect((await opened("?")).added).toEqual([{ type: "module", textContent: clear }]);
  expect((await opened("?wild")).added).toEqual([{ type: "module", textContent: "wild()" }]);
});

test("the art the page asks for is the art inside it, and anything else is asked for as before", async () => {
  const { window, asked } = await opened("");
  const index = (await window.fetch("./art/index.json", {})) as Response;
  // What src/art.ts wants of an index before it reads it.
  expect([index.ok, index.headers.get("content-type")?.includes("json"), await index.json()]).toEqual([true, true, { credit: "Zoë" }]);
  const full = (await window.fetch("./art/set-1/full/p.webp")) as Response;
  expect([full.headers.get("content-type"), Buffer.from(await full.arrayBuffer())]).toEqual(["image/webp", picture]);
  for (const what of ["https://example.org/", "constructor"]) await window.fetch(what, 7);
  expect(asked).toEqual([["https://example.org/", 7], ["constructor", 7]]);
});

test("the page says whose libraries are in it, once, where it is read and not run", () => {
  expect(page.match(/<!--\nCopyright Some Library\n-->/g)).toHaveLength(1);
  // Two modes that came to differ in their libraries would each have theirs.
  const differs = oneFile({ clear: built("few", clear), wild: built("many", "wild()", "", undefined, "Copyright Another") });
  expect(differs).toContain("<!--\nCopyright Some Library\n-->");
  expect(differs).toContain("<!--\nCopyright Another\n-->");
  for (const end of ["-->", "--!>"]) expect(() => oneFile({ clear: built("open", clear, "", undefined, `Copyright ${end} <p>`) })).toThrow("a licence holds text that would end its comment early");
});

test("a build it cannot put whole into one page is refused, not half packed", () => {
  const wild = built("wild-too", "wild()");
  // A second file a build might come to ask for.
  expect(() => oneFile({ clear: built("more", clear, '<link rel="modulepreload" href="./assets/more.js">'), wild })).toThrow("assets/more.js");
  const noScript = built("bare", clear);
  writeFileSync(join(noScript, "index.html"), "<!doctype html><body></body>");
  expect(() => oneFile({ clear: noScript, wild })).toThrow("one script and one stylesheet");
  // A script in two parts names the second only inside itself.
  const parts = built("parts", clear);
  writeFileSync(join(parts, "assets", "world-c.js"), "");
  expect(() => oneFile({ clear: built("whole", clear), wild: parts })).toThrow("world-c.js");
  // One page has one style, so two that differ would leave wild mode wearing clear's.
  expect(() => oneFile({ clear: built("plain", clear), wild: built("dressed", "wild()", "", "p { color: blue }") })).toThrow("stylesheets differ");
  // Put in as it is, so it must not hold its own end.
  expect(() => oneFile({ clear: built("ended", clear, "", "p::after { content: \"</style>\" }") })).toThrow("the stylesheet holds text that would end it early");
  const headless = built("headless", clear);
  writeFileSync(join(headless, "index.html"), readFileSync(join(headless, "index.html"), "utf8").replace("</head>", ""));
  expect(() => oneFile({ clear: headless })).toThrow("no </head>");
  writeFileSync(join(art, "notes.txt"), "");
  expect(() => artIn(art)).toThrow("notes.txt");
  rmSync(join(art, "notes.txt"));
});
