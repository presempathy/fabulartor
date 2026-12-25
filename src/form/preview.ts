// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The engine showing the artist's own pictures, as a page to put in a frame. The engine comes
// inside the form's own page (scripts/form.mjs), and the art is handed to it from here, so
// nothing is asked of a server and nothing is kept.
import { make } from "../ingest";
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

/** A page of the engine with these pictures for its art, credited to `credit`, and the way to let them go. */
export async function moving(pictures: { color: Picture[]; ink: Picture[] }, credit: { text: string; url?: string } | undefined, onStep: (done: number, total: number) => void): Promise<{ page: string; release: () => void }> {
  const blobs = (list: Picture[]) => list.map((picture) => picture.file);
  const { index, files } = await make(blobs(pictures.color), blobs(pictures.ink), onStep);
  files.set("index.json", new Blob([JSON.stringify({ ...index, credit })], { type: "application/json" }));
  const art = Object.fromEntries([...files].map(([name, file]) => [`./art/${name}`, URL.createObjectURL(file)]));
  return { page: withArt(engine() ?? "", art), release: () => Object.values(art).forEach((url) => URL.revokeObjectURL(url)) };
}
