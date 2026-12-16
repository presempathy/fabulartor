// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// Run by site-uses.test.ts in a Bun process of its own, with a site's settings in the
// environment (Bun's import.meta.env is the environment, as a build's is the settings it was
// given). Loads the modules that use the settings the way the page does, with the browser's
// storage and events stood in for, types the letters given as its first argument, and prints what
// was touched as one line of JSON. Its second argument says how the site's server answers for its
// art: `index` (the default) with a set of the site's own for every file, `404` with status 404
// for every request, and `files404` with the set's index but 404 for each file the index names.
// Three more answer with the index and then, for each file it names: `wide`, a picture whose
// header claims more pixels a side than the page reads; `long`, a body said to be longer than the
// page reads; and `heroes`, nothing until fifteen full pictures have been asked for (one more
// than the page keeps), and then a small picture for each but the last, which is not found.
const art = process.argv[3] ?? "index";
/** Pictures decoded, decoded pictures let go, bodies given up on, and (heroes) the files held back. */
let [decoded, closed, cancelled] = [0, 0, 0];
const held: (() => void)[] = [];
const touched = new Set<string>();
const handlers = new Map<string, (event: object) => void>();
// The site's own art set: one piece of each kind, so the page never has to make its own, or,
// where full pictures are what is asked for, fifteen colour pieces and a sixteenth whose id is
// not a file's name, so that its picture is never fetched.
const index = {
  tile: 256,
  grid: 8,
  color: Array.from({ length: art === "heroes" ? 16 : 1 }, (_, i) => ({ id: i === 15 ? "../c15" : `c${i}`, a: 1, p: ["#ff0000"], m: "#808080" })),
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
  // A picture decoded: for made-up art the same stand-in as a canvas, for a full picture one that
  // counts being let go.
  createImageBitmap: async () => (decoded++, art === "heroes" ? { width: 4, height: 4, close: () => void closed++ } : anything),
  fetch: async (url: string) => {
    if (art === "404" || (art === "files404" && !String(url).endsWith("index.json"))) return new Response("not found", { status: 404 });
    if (String(url).endsWith("index.json") || art === "index" || art === "files404") return Response.json(index);
    // A PNG's signature and header, claiming 8193 pixels across and 16 down.
    if (art === "wide") return new Response(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0x20, 0x01, 0, 0, 0, 16, 8, 6, 0, 0, 0]));
    // One byte more than 64 MiB, by what the server says of it; the body counts being given up on.
    if (art === "long") {
      // It ends after 64 KiB, so a page that read it instead would go on to decode it.
      let sent = 0;
      const body = new ReadableStream({ pull: (stream) => (sent++ < 64 ? stream.enqueue(new Uint8Array(1024)) : stream.close()), cancel: () => void cancelled++ });
      return new Response(body, { headers: { "content-length": String(64 * 2 ** 20 + 1) } });
    }
    await new Promise<void>((go) => held.push(go));
    return String(url).endsWith("/c14.webp") ? new Response("not found", { status: 404 }) : new Response("a picture");
  },
  window: {
    innerWidth: 800,
    innerHeight: 600,
    setTimeout: (run: () => void) => (run(), 0),
    clearTimeout() {},
    addEventListener: (type: string, on: (event: object) => void) => handlers.set(type, on),
    removeEventListener() {},
  },
  document: { createElement: () => anything, documentElement: { addEventListener() {}, removeEventListener() {} } },
  // The keys ask whether they were pressed on a button or a link; here nothing is either.
  HTMLButtonElement: class {},
  HTMLAnchorElement: class {},
});

const { godel } = await import("../src/godel.ts");
const { ART_FROM, bank } = await import("../src/art.ts");
const { on, S, WORLD_NAMES } = await import("../src/state.ts");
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
// The worlds asked for by number.
const nexts: (number | null)[] = [];
on("next", (world?: number) => void nexts.push(world ?? null));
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
const nav = /<nav[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? "";
const hud = {
  name: /<h1 class="mark">([^<]*)<\/h1>/.exec(html)?.[1],
  // The footer's links, in order: what each says and where it goes.
  links: [...nav.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map(([, href, text]) => ({ text, href })),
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
const load = art !== "index" && art !== "heroes" && ART_FROM !== "generated" ? await bank.load(() => {}).then(() => "loaded", (error: Error) => error.message) : "";
// Fifteen full pictures asked for while none has come: the page keeps fourteen, so the first is
// let go, and the last is not found. Each answer is noted by its piece. An asker that throws is
// given each of the three kinds of answer: with another asker for the first piece, for a picture
// already showing, and for the piece whose picture is never fetched (`threw` counts its calls,
// `said` what the page then says in the console, `warned` its words on a picture that failed).
const heroes = { shown: [] as number[], gone: [] as number[], closed: 0, threw: [] as string[], fetchedLate: 0, said: 0, warned: 0 };
if (art === "heroes") {
  const { error, warn } = console;
  console.error = () => void heroes.said++;
  console.warn = () => void heroes.warned++;
  const note = (i: number) => (texture: object | null) => void (texture ? heroes.shown : heroes.gone).push(i);
  const thrower = (texture: object | null) => {
    heroes.threw.push(texture ? "a picture" : "none");
    throw new Error("an asker that fails");
  };
  // For at most ten seconds: what has not happened by then is left for the test to find missing.
  const until = async (there: () => boolean) => {
    for (const end = Date.now() + 10_000; !there() && Date.now() < end; ) await new Promise((later) => setTimeout(later, 1));
  };
  bank.hero(0, thrower);
  for (let i = 0; i < 15; i++) bank.hero(i, note(i));
  await until(() => held.length >= 15);
  for (const go of held) go();
  // Every asker answered, and every picture that came decoded: the one let go arrives too.
  await until(() => heroes.shown.length + heroes.gone.length >= 15 && decoded >= 14);
  await new Promise((later) => setTimeout(later, 20)); // a moment more, in which nothing further may be closed
  const fetched = held.length;
  bank.hero(1, thrower); // showing: answered at once
  bank.hero(15, thrower); // never fetched: answered at once that it will not come
  heroes.fetchedLate = held.length - fetched;
  Object.assign(console, { error, warn });
  heroes.shown.sort((a, b) => a - b);
  heroes.closed = closed;
}
const sheetWorlds = SENSES.find(([, does]) => does.includes("gallery, ")) ?? [];
// What the page says of being left alone: its hint, and the sheet's row for the look, if it has one.
const alone = { hint: HINTS.filter((hint) => hint.includes("alone")), look: SENSES.find(([sense]) => sense === "the look")?.[1] ?? "" };
console.log(JSON.stringify({ touched: [...touched].sort(), from: ART_FROM, load, decoded, cancelled, heroes, words, painted, el: Array.from(S.el), worlds: WORLD_NAMES, nexts, sheetWorlds, alone, hud }));
