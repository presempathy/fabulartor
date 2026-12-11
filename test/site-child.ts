// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// Run by site-uses.test.ts in a Bun process of its own, with a site's settings in the
// environment (Bun's import.meta.env is the environment, as a build's is the settings it was
// given). Loads the modules that use the settings the way the page does, with the browser's
// storage and events stood in for, types the letters given as its first argument, and prints what
// was touched as one line of JSON. Its second argument says how the site's server answers for its
// art: `index` (the default) with a set of the site's own for every file, `404` with status 404
// for every request, and `files404` with the set's index but 404 for each file the index names.
const art = process.argv[3] ?? "index";
const touched = new Set<string>();
const handlers = new Map<string, (event: object) => void>();
// The site's own art set, one piece of each kind, so the page never has to make its own.
const index = {
  tile: 256,
  grid: 8,
  color: [{ id: "c", a: 1, p: ["#ff0000"], m: "#808080" }],
  ink: [{ id: "k", a: 1 }],
  atlasColor: ["color-0.webp"],
  atlasInk: ["ink-0.webp"],
  volume: { file: "volume.webp", size: 128, depth: 1, order: [0] },
};
// The paint layer draws on a canvas; this stands in for one, taking any property, call or `new`.
// Made-up art encodes its canvases, so one asked for a file gives an empty one.
const encoded = (done: (blob: Blob) => void) => done(new Blob());
const anything: object = new Proxy(function () {}, {
  get: (_target, key) => (key === Symbol.toPrimitive ? () => 0 : key === "then" ? undefined : key === "toBlob" ? encoded : anything),
  set: () => true,
  apply: () => anything,
  construct: () => anything,
});

Object.assign(globalThis, {
  location: { hash: "" },
  localStorage: {
    getItem: (key: string) => (touched.add(`localStorage ${key}`), null),
    setItem: (key: string) => touched.add(`localStorage ${key}`),
  },
  indexedDB: {
    open: (name: string) => {
      touched.add(`indexedDB ${name}`);
      throw new Error("no IndexedDB here");
    },
  },
  // A picture decoded, for made-up art: the same stand-in as a canvas.
  createImageBitmap: async () => anything,
  fetch: async (url: string) =>
    art === "404" || (art === "files404" && !String(url).endsWith("index.json"))
      ? new Response("not found", { status: 404 })
      : Response.json(index),
  window: {
    innerWidth: 800,
    innerHeight: 600,
    setTimeout: (run: () => void) => (run(), 0),
    clearTimeout() {},
    addEventListener: (type: string, on: (event: object) => void) => handlers.set(type, on),
    removeEventListener() {},
  },
  document: { createElement: () => anything, documentElement: { addEventListener() {}, removeEventListener() {} } },
});

const { godel } = await import("../src/godel.ts");
const { ART_FROM, bank } = await import("../src/art.ts");
const { on, S } = await import("../src/state.ts");
const { attachInputs } = await import("../src/inputs.ts");

const { createElement } = await import("react");
const { renderToString } = await import("react-dom/server");
const { useUi } = await import("../src/store.ts");
const { HINTS, Hud, SENSES, takeDrops } = await import("../src/Hud.tsx");
const { answerWord } = await import("../src/Director.tsx");
const { paint } = await import("../src/paint.ts");

godel.load();
// Words heard, and the letters painted on the glass in answer, as Director wires them.
const words: string[] = [];
const painted: string[] = [];
paint.glyph = (letter: string) => void painted.push(letter);
on("word", (word: string) => words.push(word));
on("word", answerWord);
attachInputs();
for (const key of process.argv[2] ?? "") handlers.get("keydown")?.({ key, target: null, repeat: false, preventDefault() {} });

// The page's words once the art has loaded, and what a drop does. A server render draws the
// store's first state, so that is where the art is marked loaded.
Object.assign(useUi.getInitialState(), { ready: true });
const html = renderToString(createElement(Hud));
// A file dragged over the page and dropped on it: refused or taken, and never left to the
// browser, which would leave the page to open it.
handlers.clear();
let taken = 0;
takeDrops((files) => void (taken += files.length));
const dragged = (type: string) => {
  const event = {
    defaultPrevented: false,
    dataTransfer: { types: ["Files"], files: [new File(["x"], "x.png", { type: "image/png" })], dropEffect: "copy" },
    preventDefault() {
      event.defaultPrevented = true;
    },
  };
  handlers.get(type)?.(event);
  return event;
};
const over = dragged("dragover");
const dropped = dragged("drop");
const hud = {
  name: /<h1 class="mark">([^<]*)<\/h1>/.exec(html)?.[1],
  tagline: /<p class="sub">([^<]*)<\/p>/.exec(html)?.[1],
  yourArt: {
    button: />your art<\/button>/.test(html),
    picker: /<input[^>]*type="file"/.test(html),
    hint: HINTS.some((hint) => hint.includes("drop")),
    sheet: SENSES.some(([sense]) => sense === "your art"),
    drop: {
      prevented: over.defaultPrevented && dropped.defaultPrevented,
      effect: over.dataTransfer.dropEffect,
      taken,
    },
  },
};
// Where the site's art does not come (no index, or none of its files), what loading it says: the
// reason the page gives on its veil.
const load = art !== "index" && ART_FROM !== "generated" ? await bank.load(() => {}).then(() => "loaded", (error: Error) => error.message) : "";
console.log(JSON.stringify({ touched: [...touched].sort(), from: ART_FROM, load, words, painted, el: Array.from(S.el), hud }));
