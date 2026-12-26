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

/** How it stands with keeping the draft: not known yet, not known after a second, kept from now on, not kept, or not kept because a later version's is there. */
export type Keeping = "asking" | "slow" | "yes" | "no" | "later";
/** What the page says of that, at its top or at its foot. */
export const SAYS: Record<Keeping, { top?: string; foot?: string }> = {
  asking: {},
  slow: { top: "Looking for what you left here before…" },
  yes: {},
  no: { foot: "This browser is not keeping your work: finish before you close the page." },
  later: { foot: "A newer version of this page left work on this device. It is still there, untouched, and what you do now is not kept." },
};

/** Says, for whoever looks into it, why the draft is not kept: the reason is the browser's own, and no help to an artist. */
export const whyNot = (error: Error) => console.warn(`the draft is not kept: ${error.message}`);

/**
 * Waits for `read`, the draft that was kept, telling how it stands as that changes and giving
 * `onFound` the draft if there is one. `forget` is for a page that was cleared: a draft that comes
 * after it is not given, and is not said to be looked for. `cancel` is for one that has gone:
 * nothing is given or told after it.
 */
export function reopen(read: Promise<Draft | "later" | null>, tell: (keeping: Keeping) => void, onFound: (draft: Draft) => void): { forget: () => void; cancel: () => void } {
  let [wanted, slow, gone] = [true, false, false];
  const { done, cancel } = patiently(read, "the browser's store did not answer", () => {
    if (!wanted) return;
    slow = true;
    tell("slow");
  });
  done.then(
    (found) => {
      slow = false;
      if (gone) return;
      if (wanted && found && found !== "later") onFound(found);
      tell(found === "later" ? "later" : "yes");
    },
    (error: Error) => {
      slow = false;
      if (gone) return;
      whyNot(error);
      tell("no");
    },
  );
  return {
    forget: () => {
      wanted = false;
      if (slow) tell("asking");
    },
    cancel: () => {
      gone = true;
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
