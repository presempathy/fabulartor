// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The engine showing the artist's own pictures, as a page to put in a frame. The engine comes
// inside the form's own page (scripts/form.mjs), and the art is handed to it from here, so
// nothing is asked of a server and nothing is kept.
import { FULL, type Made, make, small } from "../ingest";
import type { Picture } from "./plan";

/** The engine's page, when the form was built with one (`just form`). */
const engine = (): string | null => {
  const held = document.getElementById("engine")?.textContent;
  return held ? JSON.parse(held) : null;
};

/** Whether this browser can draw the engine at all. */
export const canMove = (): boolean => engine() !== null && !!document.createElement("canvas").getContext("webgl2");

/** The engine's page, with the files of `art` as what it finds in ./art/. */
export function withArt(page: string, art: Record<string, string>): string {
  const empty = '<script id="art" type="application/json">{}</script>';
  if (!page.includes(empty)) throw new Error("the engine's page has no place for the art");
  return page.replace(empty, () => empty.replace("{}", () => JSON.stringify(art).replaceAll("<", "\\u003c")));
}

type Credit = { text: string; url?: string } | undefined;

/** The engine's `page` with this set for its art, credited to `credit`, and the way to let the set go. */
export function pageWith(page: string, { index, files }: Made, credit: Credit): { page: string; release: () => void } {
  const art: Record<string, string> = {};
  const release = () => Object.values(art).forEach((url) => URL.revokeObjectURL(url));
  const credited = new Blob([JSON.stringify({ ...index, credit })], { type: "application/json" });
  try {
    for (const [name, file] of new Map([...files, ["index.json", credited]])) art[`./art/${name}`] = URL.createObjectURL(file);
    return { page: withArt(page, art), release };
  } catch (error) {
    release();
    throw error;
  }
}

/** A page of the engine showing these pictures, as `pageWith` gives it. */
export async function moving(pictures: { color: Picture[]; ink: Picture[] }, credit: Credit, onStep: (done: number, total: number) => void): Promise<{ page: string; release: () => void }> {
  // Cropped one at a time, since a phone's photo is large once it is opened.
  const blobs = async (list: Picture[]) => {
    const out: Blob[] = [];
    for (const { file, corners } of list) out.push((corners && (await small(file, FULL, corners))) || file);
    return out;
  };
  return pageWith(engine() ?? "", await make(await blobs(pictures.color), await blobs(pictures.ink), onStep), credit);
}
