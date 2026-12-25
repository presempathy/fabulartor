// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// What an artist's packet may hold: their pictures, and their answers in artist.json. The command
// that takes a packet (scripts/packet.mjs) and a page that makes one go by the same rules, so
// nothing here needs Node.

/** WebGL 2 promises at least 256 layers in an array texture, so a set holds no more colour, or ink, pictures than that. */
export const MAX = 256;
export const PICTURES: ReadonlySet<string> = new Set([".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".tif", ".tiff", ".gif", ".avif", ".bmp"]);

// In the order of PICTURES' kinds. A HEIC and an AVIF say which they are after "ftyp", where a film
// says it is one; "BM" could begin a letter, so a BMP is known by its header's length as well.
const HEADS =
  /^(?:\xff\xd8\xff|\x89PNG\r\n\x1a\n|RIFF[^]{4}WEBP|[^]{4}ftyp(?:hei[cxms]|hev[cxms]|mif1|msf1|avi[fs])|II[*+]\0|MM\0[*+]|GIF8[79]a|BM[^]{12}[\x0c(48@l|]\0\0\0)/;

/** Whether a file whose first 32 bytes are `head` is a picture of a kind in PICTURES, whatever it is called. */
export const isPicture = (head: Uint8Array): boolean => HEADS.test(String.fromCharCode(...head.subarray(0, 32)));

/** Whether a credit can link to `value`: the page drops one that is not a web address. */
export const isLink = (value: string): boolean => /^https?:\/\/[^\s/]/i.test(value) && URL.canParse(value);

/** The packet this engine reads, as its artist.json numbers it. */
const VERSION = 1;
const TEXTS = ["name", "link", "tagline", "description", "word", "key"] as const;
export type Answers = Partial<Record<(typeof TEXTS)[number], string>>;

/** Whether `value` is a day of the calendar, as "2026-12-23". */
function isDay(value: unknown): boolean {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value);
}

/**
 * What the artist answered, as `settings()` takes it (scripts/site-plan.mjs), from what their
 * artist.json holds; one left blank is left out. Throws, naming the answer, when one is missing,
 * unknown or of the wrong kind, or when no words of permission, or no day, came with them: what the
 * words say is for whoever runs the command to read. Whether the page can use an answer is for
 * `settings()`, and `isLink`, to say.
 */
export function answers(given: unknown): Answers {
  const wrong = (why: string) => new Error(`artist.json: ${why}`);
  const { fabulartor, permission, ...rest } = (given ?? {}) as Record<string, unknown>;
  if (fabulartor !== VERSION) throw wrong(`"fabulartor" has to be ${VERSION}, the packet this engine reads, and is ${JSON.stringify(fabulartor) ?? "missing"}`);
  const { words, date } = (permission ?? {}) as Record<string, unknown>;
  if (typeof words !== "string" || !words.trim() || !isDay(date)) {
    throw wrong('"permission" has to hold the "words" the artist agreed to and the "date" they did, as "2026-12-23": without it their art is not shown');
  }
  const out: Answers = {};
  for (const [key, value] of Object.entries(rest)) {
    const known = TEXTS.find((text) => text === key);
    if (!known) throw wrong(`${JSON.stringify(key)} is not an answer this engine knows; those are ${TEXTS.join(", ")}`);
    if (typeof value !== "string") throw wrong(`"${known}" has to be text in quotes`);
    if (value.trim()) out[known] = value.trim();
  }
  if (!out.name) throw wrong('"name" is missing: say whose art it is');
  return out;
}
