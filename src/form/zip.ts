// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// Files into one .zip, in the browser. Nothing is compressed: pictures hardly shrink.
import { Zip, ZipPassThrough } from "fflate";

/** One .zip of `files`. `onStep(done)` says how many are in it so far. */
export async function zipOf(files: { path: string; body: Blob }[], onStep: (done: number) => void = () => {}): Promise<Blob> {
  const whole: Blob[] = [];
  let parts: Uint8Array<ArrayBuffer>[] = [];
  let failed: Error | null = null;
  const zip = new Zip((error, part) => {
    if (error) failed = error;
    else parts.push(part as Uint8Array<ArrayBuffer>);
  });
  // Handed to the browser file by file, which may keep a blob on disk: a packet can be larger than a phone's memory.
  const hand = () => {
    if (failed) throw failed;
    whole.push(new Blob(parts));
    parts = [];
  };
  for (const [at, { path, body }] of files.entries()) {
    const entry = new ZipPassThrough(path);
    zip.add(entry);
    const reader = body.stream().getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      entry.push(value);
    }
    entry.push(new Uint8Array(0), true);
    hand();
    onStep(at + 1);
  }
  zip.end();
  hand();
  return new Blob(whole, { type: "application/zip" });
}
