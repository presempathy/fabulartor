// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The artist's form, in the parts that decide something: what it says is wrong and where, the
// packet it saves, the draft it keeps, and what its preview shows. There is no browser here.
import { afterAll, expect, jest, spyOn, test } from "bun:test";
import { resolveObjectURL } from "node:buffer";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { packet } from "../scripts/packet.mjs";
import { settings } from "../scripts/site-plan.mjs";
import { WHOLE } from "../src/flatten";
import { draftOf, noteOf, patiently, reopen, SAYS, together } from "../src/form/keep";
import { asLink, BLANK, cropTo, type Draft, faults, fromName, lookOf, needsKey, packetOf, PERMISSION, sample, unseen } from "../src/form/plan";
import { pageWith, withArt } from "../src/form/preview";
import { zipOf } from "../src/form/zip";
import type { Made } from "../src/ingest";
import { pictureKind } from "../src/packet";

const scratch = mkdtempSync(join(tmpdir(), "fabulartor-form-"));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000080000000810020000001bfdf5", "hex");
/** `n` pictures, each its own, marked as `mark` says. */
const some = (n: number, mark: Partial<Draft["pictures"][number]> = {}, from = 0) =>
  Array.from({ length: n }, (_, at) => ({ id: `p${from + at}`, file: new Blob([png, String(from + at)]), name: `IMG_${from + at}.PNG`, kind: "png", ink: false, out: false, ...mark }));
const draft = (said: Partial<Draft["said"]> = {}, pictures = some(1), agreed = true): Draft => ({ pictures, said: { ...BLANK.said, ...said }, agreed });
const wrong = (of: Draft) => faults(of).map(({ at, says }) => [at, says]);

test("an empty form is missing its pictures, a name and the tick, in the order of the page", () => {
  expect(faults(BLANK).map(({ at, missing }) => [at, missing])).toEqual([["pictures", true], ["name", true], ["permission", true]]);
  expect(faults(draft({ name: "Some Artist" }))).toEqual([]);
});

test("what is wrong with the pictures is said beside them, and says what to do", () => {
  const named = { name: "Some Artist" };
  expect(wrong(draft(named, some(260)))).toEqual([["pictures", "260 pictures: a site holds 256. Leave out 4."]]);
  // The cap is for each kind, and a picture left out is not counted.
  expect(wrong(draft(named, [...some(256), ...some(256, { ink: true }), ...some(9, { out: true })]))).toEqual([]);
  expect(wrong(draft(named, [...some(1), ...some(257, { ink: true })]))).toEqual([["pictures", "257 line drawings: a site holds 256. Leave out 1."]]);
  expect(wrong(draft(named, some(3, { ink: true })))).toEqual([["pictures", "Add at least one picture that is not a line drawing."]]);
  expect(wrong(draft(named, some(3, { out: true })))).toEqual([["pictures", "Add at least one picture."]]);
  const large = { size: 1.2e9 } as Blob;
  expect(wrong(draft(named, some(2, { file: large })))).toEqual([["pictures", "These come to 2.4 GB, and one file holds 2.1 GB. Leave some out."]]);
});

test("the form and the build agree on names, and only a name with no letter or digit needs a key", () => {
  for (const name of ["Zoë O'Hara", "Ann Glover", "Harbour Street Printmakers", "7", "n".repeat(60)]) {
    expect([name, wrong(draft({ name })), needsKey(name)]).toEqual([name, [], false]);
    expect(() => settings({ name })).not.toThrow();
  }
  expect(wrong(draft({ name: "n".repeat(61) }))).toEqual([["name", "At most 60 characters."]]);
  expect(needsKey("北斎")).toBe(true);
  expect(faults(draft({ name: "北斎" }))).toEqual([{ at: "key", says: "Type a short name for the web, in the letters a to z.", missing: true }]);
  expect(wrong(draft({ name: "北斎", key: "Hoku sai" }))).toEqual([["key", "Small letters a to z, digits, dots and dashes, at most 40, starting with a letter or a digit."]]);
  expect(wrong(draft({ name: "北斎", key: "hoku.sai" }))).toEqual([]);
  expect(wrong(draft({ name: "北斎", key: "hokusai" }))).toEqual([]);
  // One typed for an earlier name is not what the next name is called.
  expect(packetOf(draft({ name: "Zoë", key: "hokusai" }), new Date()).name).toBe("zoe.zip");
});

test("each answer the page cannot use is refused at its own field, all of them at once", () => {
  const bad = draft({ name: "Zoë", link: "my page", tagline: "t".repeat(81), description: "d".repeat(301), word: "help" });
  expect(wrong(bad).map(([at]) => at)).toEqual(["link", "tagline", "description", "word"]);
  expect(wrong(draft({ name: "Zoë", tagline: "t".repeat(80), description: "d".repeat(300), word: "paper", link: " " }))).toEqual([]);
});

test("an address is made whole when it is one, and otherwise left to be put right", () => {
  const typed = {
    "example.com": "https://example.com",
    " example.com/zoë?a=1#b ": "https://example.com/zoë?a=1#b",
    "http://example.com/": "http://example.com/",
    "HTTPS://example.com": "HTTPS://example.com",
    "zoe@example.com": "zoe@example.com",
    "mailto:zoe@example.com": "mailto:zoe@example.com",
    "javascript:alert(1.5)": "javascript:alert(1.5)",
    example: "example",
    "": "",
  };
  for (const [text, link] of Object.entries(typed)) expect([text, asLink(text)]).toEqual([text, link]);
  expect(wrong(draft({ name: "Zoë", link: "example.com" }))).toEqual([]);
  for (const link of ["zoe@example.com", "mailto:zoe@example.com", "javascript:alert(1.5)", "example", "https://"]) {
    expect([link, wrong(draft({ name: "Zoë", link }))]).toEqual([link, [["link", "A link starts with https://"]]]);
  }
});

test("what the name alone gives is shown, whatever has been typed so far", () => {
  expect(fromName("Zoë O'Hara")).toEqual({ tagline: "art, alive", description: "Zoë O'Hara: art, alive, with no goal at all.", word: "zoeohara" });
  expect(fromName("Ann Glover").word).toBe("fabulous");
  for (const name of ["", " ", "n".repeat(61)]) expect(fromName(name).description).toBe("Your name: art, alive, with no goal at all.");
});

const canUnzip = !!Bun.which("unzip");
if (!canUnzip) console.warn("no unzip: the packet the form saves is not read back");

test.skipIf(!canUnzip)("the packet it saves is one just site takes, with the same answers and the pictures as marked", async () => {
  const four = [[0.1, 0.05], [0.9, 0], [1, 0.9], [0, 1]] as const;
  const pictures = [...some(1), ...some(1, { ink: true, corners: four }, 1), ...some(1, { out: true, corners: four }, 2), ...some(1, { kind: "heic" }, 3)];
  // The day by the artist's own clock: tests run at UTC, where the two would be the same.
  const today = { getFullYear: () => 2026, getMonth: () => 0, getDate: () => 5 } as Date;
  const made = packetOf(draft({ name: " Zoë O'Hara ", link: "example.com/a", word: "paper", tagline: " " }, pictures), today);
  expect(made.name).toBe("zoe-o-hara.zip");
  const steps: number[] = [];
  const zip = join(scratch, made.name);
  writeFileSync(zip, Buffer.from(await (await zipOf(made.files, (done) => steps.push(done))).arrayBuffer()));
  expect(steps).toEqual([1, 2, 3, 4]);

  const into = join(scratch, "into");
  mkdirSync(into);
  const read = packet(zip, into);
  const answers = { name: "Zoë O'Hara", link: "https://example.com/a", word: "paper" };
  expect(read.answers).toEqual(answers);
  // Under the name the picture has in the packet; those of one left out are not in it.
  expect([...read.corners]).toEqual([["ink/002.png", four]]);
  // Numbered in the order shown; nothing the pictures were called is in it, nor one left out.
  expect((readdirSync(read.pictures, { recursive: true }) as string[]).sort()).toEqual(["001.png", "003.heic", "artist.json", "ink", "ink/002.png"]);
  expect(readFileSync(join(read.pictures, "ink/002.png"))).toEqual(Buffer.concat([png, Buffer.from("1")]));
  // Only what they filled in is written down.
  expect(JSON.parse(readFileSync(join(read.pictures, "artist.json"), "utf8"))).toEqual({ fabulartor: 1, ...answers, corners: { "ink/002.png": four }, permission: { words: PERMISSION, date: "2026-01-05" } });
  const plain = packetOf(draft({ name: "Zoë" }), today).files.find(({ path }) => path === "artist.json")!;
  expect(Object.keys(JSON.parse(await plain.body.text()))).toEqual(["fabulartor", "name", "permission"]);
});

test("a corner stays where it was rather than go where nothing could be cut", () => {
  const size = { width: 1000, height: 500 };
  const at = (x: number, y: number) => cropTo(WHOLE, 0, [x, y], size);
  expect(at(0.1, 0.2)).toEqual([[0.1, 0.2], [1, 0], [1, 1], [0, 1]]);
  // Off the picture's edge is its edge, and a place is written down no finer than it can be seen.
  expect(at(-0.3, 1 / 3)).toEqual([[0, 0.3333], [1, 0], [1, 1], [0, 1]]);
  // Past the line between its neighbours the shape would fold in; on another corner there is none.
  expect(at(0.6, 0.6)).toEqual(WHOLE);
  expect(at(1, 0)).toEqual(WHOLE);
  // 64 pixels of the picture is the least on a side, so how far a corner goes is by the picture's size: 0.13 of 500 will do, and of 400 will not.
  const strip = [[0, 0], [1, 0], [1, 0.2], [0, 0.2]] as const;
  expect(cropTo(cropTo(strip, 3, [0, 0.13], size), 2, [1, 0.13], size)).toEqual([[0, 0], [1, 0], [1, 0.13], [0, 0.13]]);
  expect(cropTo([[0, 0], [1, 0], [1, 0.13], [0, 0.2]], 3, [0, 0.12], { width: 1000, height: 400 })).toEqual([[0, 0], [1, 0], [1, 0.13], [0, 0.2]]);
});

test("a picture cropped again looks another way, and one put back as it was does not", () => {
  const [picture] = some(1);
  const corners = [[0.1, 0], [1, 0], [1, 1], [0, 1]] as const;
  expect(lookOf({ ...picture, corners })).not.toBe(lookOf(picture));
  expect(lookOf({ ...picture, corners })).toBe(lookOf({ ...picture, ink: true, corners: [...corners] }));
  expect(lookOf({ ...picture, corners })).not.toBe(lookOf({ ...picture, id: "p9", corners }));
  expect(lookOf({ ...picture, corners })).not.toBe(lookOf({ ...picture, corners: [[0.2, 0], [1, 0], [1, 1], [0, 1]] }));
  expect(lookOf({ ...picture, corners: undefined })).toBe(lookOf(picture));
});

test("a picture whose reading fails part way stops the packet, rather than going in short", async () => {
  const torn = { stream: () => new ReadableStream({ start: (to) => to.error(new Error("the card was taken out")) }) } as unknown as Blob;
  await expect(zipOf([{ path: "001.png", body: new Blob([png]) }, { path: "002.png", body: torn }])).rejects.toThrow("the card was taken out");
});

test("a picture that stops being read part way is given up on, so that saving can be tried again", async () => {
  const stuck = { stream: () => new ReadableStream({ start: (to) => to.enqueue(png) }) } as unknown as Blob;
  const ended = zipOf([{ path: "001.png", body: stuck }], () => {}, 20).then(() => "saved", (error: Error) => error.message);
  // Against the clock: one that waits for ever has to fail here, not hold up every test after it.
  expect(await Promise.race([ended, Bun.sleep(1000).then(() => "still waiting")])).toBe("a picture stopped being read");
});

test("a draft written down and read back is the same, but for a picture that has gone", () => {
  const before = draft({ name: "Zoë", tagline: " as typed " }, [...some(1), ...some(1, { corners: [[0.1, 0], [1, 0], [1, 1], [0, 1]] }, 1), ...some(1, { ink: true, out: true }, 2)]);
  // As a browser's store gives it back: a copy, with the pictures kept beside it.
  const note = JSON.parse(JSON.stringify(noteOf(before)));
  const file = (id: string) => before.pictures.find((picture) => picture.id === id)?.file;
  expect(draftOf(note, file)).toEqual(before);
  expect((draftOf(note, (id) => (id === "p1" ? undefined : file(id))) as Draft).pictures.map(({ id }) => id)).toEqual(["p0", "p2"]);
  expect(draftOf(undefined, file)).toBe(null);
});

test("what was begun before the kept draft was read is added to it, and neither is lost", () => {
  const found = draft({ name: "Zoë", tagline: "paper" }, some(2), true);
  const now = draft({ name: "Zoë O'Hara", link: "example.com" }, some(1, {}, 2), false);
  expect(together(found, now)).toEqual(draft({ name: "Zoë O'Hara", tagline: "paper", link: "example.com" }, some(3), true));
  expect(together(found, BLANK)).toEqual(found);
});

test("a draft from a later version of the page is told apart, so it can be left alone", () => {
  expect(draftOf({ ...noteOf(draft()), version: 2 }, () => undefined)).toBe("later");
});

test("the browser has a minute to give the draft back, and after a second the page may say it is looking", async () => {
  jest.useFakeTimers();
  try {
    // One that never comes: what is heard of it, and when.
    const heard: string[] = [];
    patiently(new Promise(() => {}), "no answer", () => heard.push("looking")).done.catch((error: Error) => heard.push(error.message));
    const after = async (ms: number) => {
      jest.advanceTimersByTime(ms);
      for (let turn = 0; turn < 9; turn++) await Promise.resolve();
      return [...heard];
    };
    expect(await after(999)).toEqual([]);
    expect(await after(1)).toEqual(["looking"]);
    expect(await after(58_999)).toEqual(["looking"]);
    expect(await after(1)).toEqual(["looking", "no answer"]);

    // One that has come, or that the page has gone from, is not looked for.
    heard.length = 0;
    expect(await patiently(Promise.resolve("a draft"), "no answer", () => heard.push("looking")).done).toBe("a draft");
    const left = patiently(new Promise(() => {}), "no answer", () => heard.push("looking"));
    left.done.catch((error: Error) => heard.push(error.message));
    left.cancel();
    expect(await after(120_000)).toEqual([]);
  } finally {
    jest.useRealTimers();
  }
});

test("the page says it is looking for a kept draft only while it is, and says when none is kept", async () => {
  jest.useFakeTimers();
  const warned = spyOn(console, "warn").mockImplementation(() => {});
  try {
    const looking = { top: "Looking for what you left here before…" };
    /** What the page says, and the draft it has, as time goes by. `act` is what is done to the waiting before that. */
    const opening = (read: Promise<Draft | "later" | null>) => {
      const page: { says: (typeof SAYS)["yes"]; draft?: Draft } = { says: SAYS.asking };
      const waiting = reopen(read, (keeping) => (page.says = SAYS[keeping]), (draft) => (page.draft = draft));
      return async (ms: number, act?: "forget" | "cancel") => {
        if (act) waiting[act]();
        jest.advanceTimersByTime(ms);
        for (let turn = 0; turn < 9; turn++) await Promise.resolve();
        return page;
      };
    };

    let answer = (_: Draft | "later" | null) => {};
    let refuse = (_: Error) => {};
    const kept = { ...BLANK, agreed: true };
    const slow = opening(new Promise((done) => (answer = done)));
    expect(await slow(999)).toEqual({ says: {} });
    expect(await slow(1)).toEqual({ says: looking });
    expect(await slow(50_000)).toEqual({ says: looking });
    answer(kept);
    expect(await slow(0)).toEqual({ says: {}, draft: kept });
    expect(await slow(60_000)).toEqual({ says: {}, draft: kept });

    // Cleared while it was looked for: what is found does not come back, and what is done next is kept.
    const cleared = opening(new Promise((done) => (answer = done)));
    expect(await cleared(1000)).toEqual({ says: looking });
    expect(await cleared(0, "forget")).toEqual({ says: {} });
    expect(await cleared(5000)).toEqual({ says: {} });
    answer(kept);
    // It is heard all the same that the browser keeps drafts, or what they do next would not be kept.
    expect((await cleared(0)).says).toBe(SAYS.yes);
    expect(await cleared(0)).toEqual({ says: {} });
    // Nor is it said to be looked for when it was cleared before that.
    const early = opening(new Promise(() => {}));
    expect(await early(500, "forget")).toEqual({ says: {} });
    expect(await early(5000)).toEqual({ says: {} });
    await early(0, "cancel");
    expect(await early(60_000)).toEqual({ says: {} });

    // With the page gone, whatever comes is dropped: a draft, or the browser's refusal.
    for (const last of [() => answer(kept), () => refuse(new Error("no"))]) {
      const gone = opening(new Promise((done, fail) => ([answer, refuse] = [done, fail])));
      expect(await gone(1000)).toEqual({ says: looking });
      await gone(0, "cancel");
      last();
      expect(await gone(60_000)).toEqual({ says: looking });
    }

    // One that comes at once is never looked for, and nor is there anything to say of having none.
    const quick = opening(Promise.resolve(kept));
    for (const ms of [0, 5000]) expect(await quick(ms)).toEqual({ says: {}, draft: kept });
    expect(await opening(Promise.resolve(null))(0)).toEqual({ says: {} });
    // A later version's is let be, and said.
    const newer = "A newer version of this page left work on this device. It is still there, untouched, and what you do now is not kept.";
    const later = opening(new Promise((done) => (answer = done)));
    await later(1000);
    answer("later");
    expect(await later(0)).toEqual({ says: { foot: newer } });
    // Clearing the page after that changes nothing of it.
    expect(await later(0, "forget")).toEqual({ says: { foot: newer } });
    expect(warned).not.toHaveBeenCalled();

    const never = opening(new Promise(() => {}));
    expect(await never(59_999)).toEqual({ says: looking });
    const none = { says: { foot: "This browser is not keeping your work: finish before you close the page." } };
    expect(await never(1)).toEqual(none);
    expect(await never(0, "forget")).toEqual(none);
    expect(warned.mock.calls).toEqual([["the draft is not kept: the browser's store did not answer"]]);
  } finally {
    warned.mockRestore();
    jest.useRealTimers();
  }
});

test("a picture with no small copy is said to need another browser only when it is of a kind that may", () => {
  // The kinds as they are found in a file's first bytes, which is where the form has them from.
  const kinds = (heads: string[]) => heads.map((head) => String(pictureKind(Buffer.from(head, "latin1"))));
  const says = (kind: string) => unseen({ ...some(1)[0], name: "IMG_1", kind });
  const [few, most] = [kinds(["....ftypheic", "....ftypmif1", "....ftypmsf1", "II*\0", "MM\0*"]), kinds(["....ftypavif", "\xff\xd8\xff", "\x89PNG\r\n\x1a\n", "GIF89a", "RIFF....WEBP"])];
  expect([...few, ...most]).toEqual(["heic", "heif", "heif", "tif", "tif", "avif", "jpg", "png", "gif", "webp"]);
  for (const kind of few) expect([kind, says(kind)]).toEqual([kind, "IMG_1: this browser cannot show this one. It will still be used. To see it or crop it, open this page in Safari."]);
  for (const kind of most) expect([kind, says(kind)]).toEqual([kind, "IMG_1: this one could not be shown here. It may be damaged, or very large. Look at it before you send it, or leave it out."]);
});

test("the preview shows the first pictures this browser can, with room for drawings", () => {
  const ids = (list: { id: string }[]) => list.map(({ id }) => id);
  const many = draft({}, [...some(1, { out: true }), ...some(30, {}, 1), ...some(20, { ink: true }, 31)]);
  const shown = sample(many, ({ id }) => id !== "p2");
  expect([shown.color.length, shown.ink.length]).toEqual([16, 8]);
  expect(ids(shown.color).slice(0, 3)).toEqual(["p1", "p3", "p4"]);
  expect(ids(shown.ink)[0]).toBe("p31");
  expect(sample(draft({}, some(30)), () => true).color).toHaveLength(24);
});

test("the preview's page finds each file of the art where it asks for it, with the credit, until they are let go", async () => {
  const index = { full: "full" } as unknown as Made["index"];
  const set = { index, files: new Map([["index.json", new Blob(["{}"])], ["full/c1.webp", new Blob(["a picture"])]]) };
  const credit = { text: "Zoë", url: "https://example.org/" };
  const { page, release } = pageWith('<script id="art" type="application/json">{}</script>', set, credit);
  const art: Record<string, string> = JSON.parse(/json">(.*)<\/script>/.exec(page)![1]);
  expect(Object.keys(art).sort()).toEqual(["./art/full/c1.webp", "./art/index.json"]);
  expect(await (await fetch(art["./art/index.json"])).json()).toEqual({ full: "full", credit });
  expect(await (await fetch(art["./art/full/c1.webp"])).text()).toBe("a picture");
  release();
  expect(Object.values(art).map((url) => resolveObjectURL(url))).toEqual([undefined, undefined]);

  // A page with no place for them: what was made for it is let go too.
  const making = spyOn(URL, "createObjectURL");
  expect(() => pageWith("<p>", set, credit)).toThrow("no place for the art");
  const left = making.mock.results.map(({ value }) => resolveObjectURL(value));
  making.mockRestore();
  expect(left).toEqual([undefined, undefined]);
});

test("just form writes one page that needs no other file, with the engine in it showing only what it is handed", () => {
  const out = join(scratch, "built");
  // Another site's settings in the environment must not reach this one.
  const env = { ...process.env, VITE_SITE_NAME: "Somebody Else", VITE_SITE_MODE: "wild", VITE_SITE_OTHER: "wild/", VITE_SITE_ODD: "odd-one", VITE_ELSEWHERE: "private-one" };
  const made = spawnSync(process.execPath, [join(import.meta.dir, "..", "scripts", "form.mjs"), out], { encoding: "utf8", env, timeout: 60_000 });
  if (made.status !== 0) console.error(made.stderr);
  expect([made.status, readdirSync(out)]).toEqual([0, ["index.html"]]);
  const page = readFileSync(join(out, "index.html"), "utf8");
  expect(page).toContain(PERMISSION);
  // It goes out alone, so the engine's licence goes in it.
  expect(page).toContain(readFileSync(join(import.meta.dir, "..", "LICENSE-MIT"), "utf8").trim());
  // And those of the libraries in the form, and in the engine inside it.
  for (const whose of [/fflate [\d.]+ \(MIT\)\n\nMIT License\n\nCopyright \(c\) \d+ Arjun Barrett/, /three [\d.]+ \(MIT\)\n\nThe MIT License\n\nCopyright © 2010-\d+ three\.js authors/, /postprocessing [\d.]+ \(Zlib\)/, /@react-three\/fiber [\d.]+ \(MIT\)\n\nMIT License/, /Copyright \(c\) Meta Platforms/]) expect([whose, whose.test(page)]).toEqual([whose, true]);
  // Nor anything else that is set where it is built: this page is put online.
  expect(page).not.toMatch(/Somebody Else|odd-one|private-one/);
  expect(page).not.toMatch(/<(?:script|link|img)[^>]*\s(?:src|href)="(?!data:)/);

  const engine: string = JSON.parse(/<script id="engine" type="application\/json">(.*)<\/script>/.exec(page)![1]);
  for (const setting of ["MODE:.clear", "YOUR_ART:.off", "MADE_UP:.off", "KEY:.fabulartor-form"]) expect(engine).toMatch(new RegExp(`VITE_SITE_${setting}\\W`));
  expect(engine).not.toMatch(/VITE_SITE_OTHER:.[^`"',]/);
  const art = { "./art/index.json": "blob:</script>$&" };
  const shown = withArt(engine, art);
  expect(JSON.parse(/<script id="art" type="application\/json">(.*)<\/script>/.exec(shown)![1])).toEqual(art);
  expect(shown).not.toContain("blob:</script>");
  expect(() => withArt("<p>", art)).toThrow("no place for the art");
}, 60_000);
