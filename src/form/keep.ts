// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The draft, kept in this browser as it changes, so the page can be closed and come back to for
// as long as the browser keeps it. The pictures are kept one by one, beside a note of their
// order, their marks and the answers.
import { deadline } from "../deadline";
import { BLANK, FIELDS, type Draft, type Picture } from "./plan";

const VERSION = 1;
type Note = { version: number; pictures: Omit<Picture, "file">[]; said: Draft["said"]; agreed: boolean };

/** What is written down of a draft: everything but the pictures themselves. */
export const noteOf = ({ pictures, said, agreed }: Draft): Note => ({ version: VERSION, pictures: pictures.map(({ file: _, ...rest }) => rest), said, agreed });

/**
 * The draft a note and its pictures make. A picture that is no longer there is left out. Null when
 * there is no note; "later" when a later version of this page wrote it, which is to be left alone.
 */
export function draftOf(note: unknown, file: (id: string) => Blob | undefined): Draft | "later" | null {
  if (!note || typeof note !== "object") return null;
  const { version, pictures, said, agreed } = note as Partial<Note>;
  if (version !== VERSION) return "later";
  return {
    pictures: (pictures ?? []).flatMap((picture) => {
      const held = file(picture.id);
      return held instanceof Blob ? [{ ...picture, file: held }] : [];
    }),
    said: Object.fromEntries(FIELDS.map((field) => [field, String(said?.[field] ?? BLANK.said[field])])) as Draft["said"],
    agreed: agreed === true,
  };
}

/** The draft that was kept and what was begun before it had been read, as one; what was typed since stands. */
export const together = (found: Draft, now: Draft): Draft => ({
  pictures: [...found.pictures, ...now.pictures],
  said: Object.fromEntries(Object.entries(now.said).map(([field, typed]) => [field, typed || found.said[field as keyof Draft["said"]]])) as Draft["said"],
  agreed: found.agreed || now.agreed,
});

/**
 * `work` of the browser's store, given a minute, since a phone may have many photos to go through:
 * a store can also fail to answer at all, and then it is a rejection saying `message`. `onSlow` is
 * called after a second of it, when an empty page would begin to look like a lost draft. `cancel`
 * stops both clocks.
 */
export function patiently<T>(work: Promise<T>, message: string, onSlow = () => {}): { done: Promise<T>; cancel: () => void } {
  const slow = setTimeout(onSlow, 1000);
  const { done, cancel } = deadline(work, 60_000, message);
  return {
    done: done.finally(() => clearTimeout(slow)),
    cancel: () => {
      clearTimeout(slow);
      cancel();
    },
  };
}

const NOTE = "note";
const FILES = "files";

function open(): Promise<IDBDatabase> {
  return new Promise((done, fail) => {
    const request = indexedDB.open("fabulartor-form-draft", 1);
    request.onupgradeneeded = () => [NOTE, FILES].forEach((store) => request.result.createObjectStore(store));
    request.onsuccess = () => done(request.result);
    request.onerror = () => fail(request.error);
  });
}

/** Runs `act` on both stores and settles when all it did is written, or none of it. */
async function within<T>(mode: IDBTransactionMode, act: (note: IDBObjectStore, files: IDBObjectStore) => () => T): Promise<T> {
  const db = await open();
  let result: () => T;
  return new Promise<void>((done, fail) => {
    const transaction = db.transaction([NOTE, FILES], mode);
    result = act(transaction.objectStore(NOTE), transaction.objectStore(FILES));
    transaction.oncomplete = () => done();
    transaction.onabort = () => fail(transaction.error ?? new Error("the draft could not be kept or read"));
  })
    .then(() => result())
    .finally(() => db.close());
}

/** The draft this browser kept, as `draftOf` gives it. */
export function draft(): Promise<Draft | "later" | null> {
  return within("readonly", (note, files) => {
    const [said, ids, blobs] = [note.get(NOTE), files.getAllKeys(), files.getAll()];
    return () => draftOf(said.result, (id) => blobs.result[ids.result.indexOf(id)]);
  });
}

/** Keeps `now` in place of what was kept. Only a picture that is new is written, and one that is gone is let go. */
export function keep(now: Draft): Promise<void> {
  return within("readwrite", (note, files) => {
    note.put(noteOf(now), NOTE);
    const ids = files.getAllKeys();
    ids.onsuccess = () => {
      const had = new Set(ids.result);
      for (const { id, file } of now.pictures) if (!had.delete(id)) files.put(file, id);
      for (const id of had) files.delete(id);
    };
    return () => undefined;
  });
}
