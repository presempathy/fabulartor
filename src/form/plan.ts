// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// What the artist's form knows, and what it decides from it with no page in sight: what is wrong
// and where, what goes into the packet and under which names, and which pictures the preview
// shows. The rules are the build's own (packet.ts, site-plan.mjs), so nothing accepted here is
// refused later; the words are the form's.
import { settings } from "../../scripts/site-plan.mjs";
import { type Corners, flatSize, isCorners, LEAST } from "../flatten";
import { isLink, MAX } from "../packet";

/** What an artist agrees to with one tick; it goes into their packet as it stands here. */
export const PERMISSION = "This is my own work, and I am happy for a website made from these pictures to show it.";

/** One picture they added. `kind` is what the file holds (`pictureKind`), whatever it was called; `corners` are the work's in it, when it is to be cropped. */
export type Picture = { id: string; file: Blob; name: string; kind: string; ink: boolean; out: boolean; corners?: Corners };
export const FIELDS = ["name", "key", "link", "tagline", "description", "word"] as const;
export type Field = (typeof FIELDS)[number];
/** Everything they have given so far; a field is empty until they fill it in. */
export type Draft = { pictures: Picture[]; said: Record<Field, string>; agreed: boolean };
export const BLANK: Draft = { pictures: [], said: { name: "", key: "", link: "", tagline: "", description: "", word: "" }, agreed: false };

export type Place = "pictures" | Field | "permission";
/** What is wrong at one place. `missing`: nothing is there yet, which is no fault until they save. */
export type Fault = { at: Place; says: string; missing?: true };

/** The most a packet holds: a phone or a mail program has trouble long before a zip's own 4 GiB. */
const MOST = 2 * 2 ** 30;

export const size = (bytes: number): string => (bytes < 1e9 ? `${Math.max(1, Math.round(bytes / 1e6))} MB` : `${(bytes / 1e9).toFixed(1)} GB`);
export const kept = (draft: Draft): Picture[] => draft.pictures.filter((picture) => !picture.out);

/** A name for how a picture looks: another once it is cropped another way. */
export const lookOf = ({ id, corners }: Picture): string => (corners ? `${id} ${corners.join(" ")}` : id);

/** `corners` with the one at `which` moved to (x, y), or as they were when nothing could be cut by that from a picture of this size. */
export function cropTo(corners: Corners, which: number, [x, y]: readonly [number, number], { width, height }: { width: number; height: number }): Corners {
  const tidy = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 1e4) / 1e4;
  const next = corners.map((at, n) => (n === which ? [tidy(x), tidy(y)] : at)) as unknown as Corners;
  return isCorners(next) && Math.min(...flatSize(next, width, height)) >= LEAST ? next : corners;
}

/** What is filled in, as `settings()` takes it. A key they typed for an earlier name is not used for one that needs none. */
function given(draft: Draft): { name: string } & Partial<Record<Field, string>> {
  const filled = Object.entries(draft.said).flatMap(([field, value]) => (value.trim() ? [[field, value.trim()]] : []));
  const { key, ...rest } = { name: "", ...Object.fromEntries(filled) };
  return needsKey(rest.name) && key ? { ...rest, key } : rest;
}

/** The option `settings()` refuses these for, if it refuses them; "?" if it does not say, which is a refusal all the same. */
function refused(of: Partial<Record<Field, string>>): string | undefined {
  try {
    settings(of);
  } catch (error) {
    return /^--([a-z]+)/.exec((error as Error).message)?.[1] ?? "?";
  }
}

/** Whether this name has nothing in it to make a web key from, so the artist is asked for one. */
export const needsKey = (name: string): boolean => !!name.trim() && refused({ name }) === "key";

/** The settings the name alone gives, shown where the artist has typed nothing. */
export function fromName(name: string): Record<"tagline" | "description" | "word", string> {
  const { VITE_SITE_TAGLINE, VITE_SITE_DESCRIPTION, VITE_SITE_WORD } = settings({ name: refused({ name, key: "a" }) ? "Your name" : name, key: "a" });
  return { tagline: VITE_SITE_TAGLINE, description: VITE_SITE_DESCRIPTION, word: VITE_SITE_WORD ?? "fabulous" };
}

/** An address as they are likely to type it, made whole: `example.com` is https://example.com. */
export function asLink(text: string): string {
  const typed = text.trim();
  return /^[^\s@:/]+\.[^\s@]+$/.test(typed) && URL.canParse(`https://${typed}`) ? `https://${typed}` : typed;
}

const RULES: Record<Exclude<Field, "link">, string> = {
  name: "At most 60 characters.",
  key: "Small letters a to z, digits, dots and dashes, at most 40, starting with a letter or a digit.",
  tagline: "At most 80 characters.",
  description: "At most 300 characters.",
  word: "2 to 24 letters, a to z, with no spaces. A few words are taken, such as help and love.",
};

/** Everything wrong with the draft, in the order the page shows it. Empty when it can be saved. */
export function faults(draft: Draft): Fault[] {
  const out: Fault[] = [];
  const pictures = kept(draft);
  const drawings = pictures.filter((picture) => picture.ink).length;
  const colour = pictures.length - drawings;
  if (!pictures.length) out.push({ at: "pictures", says: "Add at least one picture.", missing: true });
  else if (!colour) out.push({ at: "pictures", says: "Add at least one picture that is not a line drawing." });
  for (const [count, what] of [[colour, "pictures"], [drawings, "line drawings"]] as const) {
    if (count > MAX) out.push({ at: "pictures", says: `${count} ${what}: a site holds ${MAX}. Leave out ${count - MAX}.` });
  }
  const bytes = pictures.reduce((sum, picture) => sum + picture.file.size, 0);
  if (bytes > MOST) out.push({ at: "pictures", says: `These come to ${size(bytes)}, and one file holds ${size(MOST)}. Leave some out.` });

  const said = given(draft);
  if (!said.name) out.push({ at: "name", says: "Type your name.", missing: true });
  else if (refused({ name: said.name, key: "a" })) out.push({ at: "name", says: RULES.name });
  else if (needsKey(said.name)) {
    if (!said.key) out.push({ at: "key", says: "Type a short name for the web, in the letters a to z.", missing: true });
    else if (refused({ name: said.name, key: said.key })) out.push({ at: "key", says: RULES.key });
  }
  if (said.link && !isLink(asLink(said.link))) out.push({ at: "link", says: "A link starts with https://" });
  for (const field of ["tagline", "description", "word"] as const) {
    if (said[field] && refused({ name: "a", [field]: said[field] })) out.push({ at: field, says: RULES[field] });
  }
  if (!draft.agreed) out.push({ at: "permission", says: "Tick this if you agree. Without it your art is not shown.", missing: true });
  return out;
}

/** What the packet is called, and the files in it: the artist's answers, and their pictures by number, in the order shown. */
export function packetOf(draft: Draft, today: Date): { name: string; files: { path: string; body: Blob }[] } {
  const { link, ...said } = given(draft);
  const two = (n: number) => String(n).padStart(2, "0");
  // The day where they are, which is the day they would say it was.
  const date = `${today.getFullYear()}-${two(today.getMonth() + 1)}-${two(today.getDate())}`;
  const pictures = kept(draft).map(({ file, ink, kind, corners }, at) => ({ path: `${ink ? "ink/" : ""}${String(at + 1).padStart(3, "0")}.${kind}`, body: file, corners }));
  const corners = Object.fromEntries(pictures.flatMap((picture) => (picture.corners ? [[picture.path, picture.corners]] : [])));
  const answers = { fabulartor: 1, ...said, ...(link && { link: asLink(link) }), ...(Object.keys(corners).length && { corners }), permission: { words: PERMISSION, date } };
  return {
    name: `${settings(said).VITE_SITE_KEY}.zip`,
    files: [
      { path: "artist.json", body: new Blob([JSON.stringify(answers, null, 2), "\n"]) },
      ...pictures.map(({ path, body }) => ({ path, body })),
    ],
  };
}

/** The kinds (`pictureKind`) that Safari shows and other browsers do not. */
const SOME = ["heic", "heif", "tif"];

/** What is said in place of a picture that has no small copy here. */
export const unseen = ({ name, kind }: Picture): string =>
  SOME.includes(kind)
    ? `${name}: this browser cannot show this one. It will still be used. To see it or crop it, open this page in Safari.`
    : `${name}: this one could not be shown here. It may be damaged, or very large. Look at it before you send it, or leave it out.`;

/** The most pictures the preview shows: a phone has less room than a site's visitor. */
const SAMPLE = 24;

/** The pictures the preview shows, of those this browser can (`canShow`): the first of each kind, drawings at most a third. */
export function sample(draft: Draft, canShow: (picture: Picture) => boolean): { color: Picture[]; ink: Picture[] } {
  const able = kept(draft).filter(canShow);
  const ink = able.filter((picture) => picture.ink).slice(0, SAMPLE / 3);
  return { color: able.filter((picture) => !picture.ink).slice(0, SAMPLE - ink.length), ink };
}
