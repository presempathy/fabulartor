// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The page an artist fills in: pictures, a name, a tick, and one file to send. Nothing leaves the
// browser. What is right and wrong, and what is in the file, is plan.ts's to say.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { deadline } from "../deadline";
import { small } from "../ingest";
import { pictureKind } from "../packet";
import { draft as readDraft, keep, together } from "./keep";
import { asLink, BLANK, type Draft, type Fault, faults, type Field, fromName, kept, needsKey, packetOf, PERMISSION, type Picture, type Place, sample, size, unseen } from "./plan";
import { canMove, moving } from "./preview";
import { zipOf } from "./zip";

const KINDS = "JPG, PNG, HEIC, WebP, AVIF, GIF, TIFF or BMP";

const few = (names: string[]) => `${names.slice(0, 5).join(", ")}${names.length > 5 ? ` and ${names.length - 5} more` : ""}`;

/** A place's fault, beside it. The empty line is always there, so a screen reader hears it fill. */
const Wrong = ({ at, says }: { at: Place; says?: string }) => (
  <span className="wrong" id={`${at}-wrong`} role="status">
    {says && `▲ ${says}`}
  </span>
);

function TextField(props: { at: Field; label: string; hint?: string; value: string; from?: string; says?: string; long?: boolean; type?: string; fill?: string; onText: (text: string) => void; onLeave?: () => void }) {
  const { at, label, hint, value, from, says, long, type = "text", fill = "off", onText, onLeave } = props;
  const shared = {
    id: at,
    value,
    placeholder: from,
    autoComplete: fill,
    "aria-invalid": !!says,
    "aria-describedby": `${hint ? `${at}-hint ` : ""}${at}-wrong`,
    onChange: (event: { target: { value: string } }) => onText(event.target.value),
    onBlur: onLeave,
  };
  return (
    <div className="field">
      <label htmlFor={at}>{label}</label>
      {hint && <small id={`${at}-hint`}>{hint}</small>}
      {long ? <textarea rows={3} {...shared} /> : <input type={type} autoCapitalize={type === "url" ? "none" : undefined} spellCheck={false} {...shared} />}
      <Wrong at={at} says={says} />
    </div>
  );
}

/** One picture on the wall: a small copy of it (`thumb`; empty when this browser cannot show it) and its two marks. */
function Tile({ picture, number, thumb, onMark }: { picture: Picture; number: number; thumb?: string; onMark: (mark: Partial<Picture>) => void }) {
  const mark = (key: "ink" | "out", label: string): ReactNode => (
    <label className="mark-box">
      <input type="checkbox" checked={picture[key]} onChange={(event) => onMark({ [key]: event.target.checked })} aria-label={`Picture ${number}, ${picture.name}: ${label}`} />
      {label}
    </label>
  );
  return (
    <li className={picture.out ? "tile out" : "tile"}>
      <div className="hung">
        {thumb ? <img src={thumb} alt={`Picture ${number}, ${picture.name}`} /> : <p>{thumb === undefined ? "…" : unseen(picture)}</p>}
        {picture.out && <strong>Left out</strong>}
      </div>
      {mark("ink", "Line drawing")}
      {mark("out", "Leave out")}
    </li>
  );
}

/** The engine, showing the first of their pictures, made again once they have been still for a moment. `onFrame` is given the window it runs in. */
function Moving({ draft, thumbs, onFrame }: { draft: Draft; thumbs: Record<string, string>; onFrame: (frame: Window) => () => void }) {
  const [able] = useState(canMove);
  const [asked, setAsked] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [page, setPage] = useState("");
  const [says, setSays] = useState("");
  const before = useRef<Promise<unknown>>(Promise.resolve());
  const release = useRef(() => {});
  /** Stops listening to the frame as it was last loaded. */
  const unlisten = useRef(() => {});
  const now = useRef(draft);
  now.current = draft;

  const settled = draft.pictures.every(({ id }) => thumbs[id] !== undefined);
  const shown = sample(draft, (id) => !!thumbs[id]);
  const count = shown.color.length + shown.ink.length;
  const which = [...shown.color.map(({ id }) => id), "|", ...shown.ink.map(({ id }) => id)].join();
  const ready = able && asked && settled && shown.color.length > 0;

  useEffect(() => {
    if (!ready) return;
    let gone = false;
    const timer = window.setTimeout(() => {
      // One at a time: two sets being made at once is more than a phone has room for.
      before.current = before.current.then(async () => {
        if (gone) return;
        const { name, link } = now.current.said;
        try {
          const making = moving(sample(now.current, (id) => !!thumbs[id]), name.trim() ? { text: name.trim(), url: asLink(link) } : undefined, (done, total) => !gone && setSays(`Mixing paint: ${Math.round((100 * done) / total)}%`));
          // Long enough for a slow phone. One that is done after that is let go, not shown.
          const made = await deadline(making, 300_000, "it took too long").done.catch((error: Error) => {
            making.then((late) => late.release(), () => {});
            throw error;
          });
          if (gone) return made.release();
          release.current();
          release.current = made.release;
          setPage(made.page);
          setSays("");
        } catch (error) {
          if (!gone) setSays(`Your pictures could not be shown moving here (${(error as Error).message}). Your file will still be right.`);
        }
      });
    }, 2500);
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
    // The pictures by name, not the draft: typing a name does not start it again.
  }, [ready, which]);

  // With nothing left to show, the last ones are let go.
  const none = !shown.color.length;
  useEffect(() => {
    if (!none) return;
    release.current();
    release.current = () => {};
    setPage("");
    setSays("");
  }, [none]);

  const all = kept(draft).length;
  return (
    <section aria-labelledby="moving">
      <h2 id="moving">See it move</h2>
      {!able && <p>This browser cannot show your pictures moving. Everything else here works, and your site will move.</p>}
      {able && !all && <p>{draft.pictures.length ? "Every picture is left out, so there is none to show moving." : "Your pictures move here once you have added some."}</p>}
      {able && !!all && settled && none && (
        <p>{shown.ink.length ? "Your pictures move here once there is one this browser can show that is not a line drawing." : "This browser cannot show any of these pictures, so they cannot move here. They will on your site."}</p>
      )}
      {able && !asked && !none && (
        <button type="button" onClick={() => setAsked(true)}>
          Start it moving
        </button>
      )}
      {page && !none && <iframe title="Your pictures, moving" srcDoc={page} onLoad={(event) => {
        unlisten.current();
        unlisten.current = onFrame(event.currentTarget.contentWindow!);
      }} />}
      {ready && !page && !says && <p>Waiting until you have finished adding.</p>}
      <p role="status">{says || (page && count > 0 && `${count < all ? `This shows ${count} of your ${all} pictures; your site has them all. ` : ""}Your site says your name where this says fabulartor.`)}</p>
    </section>
  );
}

type Saved = { name: string; file: File; url: string };

const CHANGED = "▲ Something changed while the file was being made. Save it again.";
const packing = (says: string) => says.startsWith("Packing");

/** How long this browser has to read or write the draft: a phone may have many photos to go through. */
const STORE = 60_000;

export function Form() {
  const [draft, setDraft] = useState<Draft>(BLANK);
  /** By picture: an address for its small copy, or "" when none could be made here. Not there until it has been tried. */
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [turned, setTurned] = useState("");
  const [tried, setTried] = useState(false);
  const [linkLeft, setLinkLeft] = useState(false);
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState(false);
  const [again, setAgain] = useState(false);
  const [saving, setSaving] = useState("");
  const [saved, setSaved] = useState<Saved | null>(null);
  /** Whether this browser is keeping the draft: not asked yet, yes, no, or no because a later version's is there. */
  const [keeping, setKeeping] = useState<"asking" | "yes" | "no" | "later">("asking");
  /** Whether reading the kept draft is taking long enough that an empty page would look like a lost one. */
  const [slow, setSlow] = useState(false);
  /** The draft last kept. */
  const [written, setWritten] = useState<Draft | null>(null);
  /** Whether the page was cleared before the kept draft had been read, which is then not to come back. */
  const cleared = useRef(false);
  const picker = useRef<HTMLInputElement>(null);
  /** How many changes and saves there have been, so a file still being packed knows it is out of date. */
  const changes = useRef(0);

  /** Puts `next` in place of the saved file, which is let go. */
  const replaceSaved = (next: Saved | null) =>
    setSaved((was) => {
      if (was) URL.revokeObjectURL(was.url);
      return next;
    });
  /** Every change goes through here: a file saved before it is no longer what is on the page. */
  const change = useCallback((next: (now: Draft) => Draft) => {
    changes.current++;
    setDraft(next);
    setTurned("");
    setSaving((says) => (packing(says) || says === CHANGED ? CHANGED : ""));
    replaceSaved(null);
  }, []);
  const say = (field: Field) => (text: string) => change((now) => ({ ...now, said: { ...now.said, [field]: text } }));

  /** The reason is the browser's own, and no help to an artist; it is there for whoever looks into it. */
  const notKept = (error: Error) => {
    console.warn(`the draft is not kept: ${error.message}`);
    setKeeping("no");
  };
  const write = (now: Draft) => void deadline(keep(now), STORE, "the browser's store did not finish").done.then(() => setWritten(now), notKept);
  useEffect(() => {
    // A browser's store can fail to answer at all, and then nobody would be told.
    const reading = deadline(readDraft(), STORE, "the browser's store did not answer");
    const looking = window.setTimeout(() => setSlow(true), 1000);
    reading.done.then(
      (found) => {
        if (found && found !== "later" && !cleared.current) setDraft((now) => together(found, now));
        setKeeping(found === "later" ? "later" : "yes");
      },
      notKept,
    );
    return () => {
      window.clearTimeout(looking);
      reading.cancel();
    };
  }, []);

  useEffect(() => {
    if (keeping !== "yes") return;
    const timer = window.setTimeout(() => write(draft), 400);
    return () => window.clearTimeout(timer);
  }, [draft, keeping]);

  // Small copies are made one at a time, since a phone's photo is large once it is opened.
  const next = draft.pictures.find(({ id }) => thumbs[id] === undefined);
  useEffect(() => {
    if (!next) return;
    let gone = false;
    // One that never opens must not hold up those after it.
    deadline(small(next.file, 360), 60_000, "the picture did not open")
      .done.catch(() => null)
      .then((copy) => !gone && setThumbs((now) => ({ ...now, [next.id]: copy ? URL.createObjectURL(copy) : "" })));
    return () => {
      gone = true;
    };
  }, [next?.id]);

  const add = useCallback(
    async (files: File[]) => {
      const found: Picture[] = [];
      const not: string[] = [];
      const unread: string[] = [];
      for (const file of files) {
        const head = await file.slice(0, 32).arrayBuffer().catch(() => null);
        const kind = head && pictureKind(new Uint8Array(head));
        if (!head) unread.push(file.name);
        else if (kind) found.push({ id: crypto.randomUUID(), file, name: file.name, kind, ink: false, out: false });
        else not.push(file.name);
      }
      if (found.length) change((now) => ({ ...now, pictures: [...now.pictures, ...found] }));
      setTurned([not.length && `${few(not)}: not a picture this can use, which is ${KINDS}.`, unread.length && `${few(unread)}: could not be read. If that is a folder, open it and drop the pictures inside.`].filter(Boolean).join(" "));
    },
    [change],
  );

  /**
   * Takes files dropped on `on`, a window: this page's, and the preview's, whose drops do not reach
   * this one. It takes them on their way in, since the engine there refuses them (`takeDrops`).
   */
  const listen = useCallback((on: Window) => {
    const files = (event: DragEvent) => event.dataTransfer?.types.includes("Files");
    const drag = (event: DragEvent) => {
      if (!files(event)) return;
      event.preventDefault();
      event.stopPropagation();
      setOver(true);
    };
    const leave = (event: DragEvent) => event.relatedTarget === null && setOver(false);
    const drop = (event: DragEvent) => {
      setOver(false);
      if (!files(event)) return;
      event.preventDefault();
      event.stopPropagation();
      // As files of this window's own, which is how they are told from other things later.
      void add([...(event.dataTransfer?.files ?? [])].map((file) => new File([file], file.name, { type: file.type })));
    };
    on.addEventListener("dragover", drag, true);
    on.addEventListener("dragleave", leave);
    on.addEventListener("drop", drop, true);
    return () => {
      on.removeEventListener("dragover", drag, true);
      on.removeEventListener("dragleave", leave);
      on.removeEventListener("drop", drop, true);
    };
  }, [add]);
  useEffect(() => listen(window), [listen]);

  const all = faults(draft);
  // One is said as soon as it is known; that a place is empty, and a link still being typed, can wait.
  const said = (at: Place) => all.find((fault: Fault) => fault.at === at && (tried || (!fault.missing && (at !== "link" || linkLeft))))?.says;
  const { name } = draft.said;
  const from = fromName(name);
  const pictures = kept(draft);
  const drawings = pictures.filter((picture) => picture.ink).length;
  const count = [`${pictures.length - drawings} picture${pictures.length - drawings === 1 ? "" : "s"}`, drawings && `${drawings} line drawing${drawings === 1 ? "" : "s"}`, draft.pictures.length > pictures.length && `${draft.pictures.length - pictures.length} left out`].filter(Boolean).join(", ");

  async function save() {
    setTried(true);
    if (all.length) {
      const { at } = all[0];
      if (["tagline", "description", "word"].includes(at)) setOpen(true);
      // After the page has drawn the fault, and opened what it is in.
      requestAnimationFrame(() => document.getElementById(at)?.focus());
      return;
    }
    const packet = packetOf(draft, new Date());
    const as = ++changes.current;
    // Said before the first picture is in, since that alone can take a while, and a second press must find it said.
    setSaving(`Packing 0 of ${packet.files.length}`);
    try {
      const zip = await zipOf(packet.files, (done) => as === changes.current && setSaving(`Packing ${done} of ${packet.files.length}`));
      if (as !== changes.current) return;
      const file = new File([zip], packet.name, { type: "application/zip" });
      const url = URL.createObjectURL(file);
      replaceSaved({ name: packet.name, file, url });
      setSaving("");
      Object.assign(document.createElement("a"), { href: url, download: packet.name }).click();
    } catch (error) {
      if (as === changes.current) setSaving(`▲ The file could not be made (${(error as Error).message}). If a picture has moved since you added it, leave it out and add it again.`);
    }
  }

  function startAgain() {
    Object.values(thumbs).forEach((url) => url && URL.revokeObjectURL(url));
    setThumbs({});
    setTried(false);
    setLinkLeft(false);
    setAgain(false);
    change(() => BLANK);
    setSaving("");
    if (keeping === "asking") cleared.current = true;
    // At once, not after a pause: they may close the page straight after clearing it.
    if (keeping === "yes") write(BLANK);
    window.scrollTo(0, 0);
  }

  function share({ name, file }: Saved) {
    navigator.share({ files: [file] }).catch((error: Error) => {
      // They closed it themselves.
      if (error.name !== "AbortError") setSaving(`▲ ${name} is saved, but could not be sent from here (${error.message}). Send it the way you send any file.`);
    });
  }

  const canShare = !!saved && !!navigator.canShare?.({ files: [saved.file] });
  return (
    <main className={over ? "over" : undefined}>
      <header>
        <h1>Your art, alive.</h1>
        <p>Add your pictures and your name, and get back one file to send.</p>
        <p role="status">{slow && keeping === "asking" && "Looking for what you left here before…"}</p>
      </header>

      <section aria-labelledby="yours">
        <h2 id="yours">Your pictures</h2>
        <button type="button" id="pictures" className="main" aria-describedby="pictures-note pictures-wrong" onClick={() => picker.current?.click()}>
          Add pictures
        </button>
        <input ref={picker} type="file" multiple hidden accept="image/*,.heic,.heif,.avif,.tif,.tiff,.bmp" onChange={(event) => {
          void add([...(event.target.files ?? [])]);
          event.target.value = "";
        }} />
        <p id="pictures-note">Or drop them anywhere on this page. Photos of paintings and drawings are fine. Pictures stay on this device until you send the file.</p>
        <Wrong at="pictures" says={said("pictures")} />
        <p role="status" className="wrong">
          {turned && `▲ ${turned}`}
        </p>
        {draft.pictures.length > 0 && (
          <>
            <p role="status">{count}</p>
            <p>Tick <b>Line drawing</b> for ink or pencil on paper. Leave out anything with people in it who have not said yes.</p>
            <ul className="wall">
              {draft.pictures.map((picture, at) => (
                <Tile key={picture.id} picture={picture} number={at + 1} thumb={thumbs[picture.id]} onMark={(mark) => change((now) => ({ ...now, pictures: now.pictures.map((other) => (other.id === picture.id ? { ...other, ...mark } : other)) }))} />
              ))}
            </ul>
            <p>Photos go in as they are. If your phone notes where a photo was taken, that is in the file you send. It is not in the site.</p>
          </>
        )}
      </section>

      <Moving draft={draft} thumbs={thumbs} onFrame={listen} />

      <section aria-labelledby="you">
        <h2 id="you">You</h2>
        <TextField at="name" label="Your name" hint="As it should stand on the site." fill="name" value={name} says={said("name")} onText={say("name")} />
        {needsKey(name) && <TextField at="key" label="Your name for the web" hint="Your site's files are called this, in the letters a to z: hokusai, for 北斎." value={draft.said.key} says={said("key")} onText={say("key")} />}
        <TextField
          at="link"
          label="Your link"
          hint="Your own page, if you have one. Your name on the site goes there."
          type="url"
          fill="url"
          value={draft.said.link}
          says={said("link")}
          onText={say("link")}
          onLeave={() => {
            setLinkLeft(true);
            if (asLink(draft.said.link) !== draft.said.link) say("link")(asLink(draft.said.link));
          }}
        />
        <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
          <summary>The small print</summary>
          <p>These are filled in from your name. Change one only if you want to.</p>
          <TextField at="tagline" label="Under your name" from={from.tagline} value={draft.said.tagline} says={said("tagline")} onText={say("tagline")} />
          <TextField at="description" label="What a search or a shared link says" from={from.description} long value={draft.said.description} says={said("description")} onText={say("description")} />
          <TextField at="word" label="The hidden word" hint="Typed on the site, it writes your name on the glass." from={from.word} value={draft.said.word} says={said("word")} onText={(text) => say("word")(text.toLowerCase())} />
        </details>
      </section>

      <section aria-labelledby="send">
        <h2 id="send">Your file</h2>
        <label className="agree">
          <input type="checkbox" id="permission" checked={draft.agreed} aria-describedby="permission-wrong" onChange={(event) => change((now) => ({ ...now, agreed: event.target.checked }))} />
          {PERMISSION}
        </label>
        <Wrong at="permission" says={said("permission")} />
        <button type="button" className="main" onClick={() => void save()} disabled={packing(saving)}>
          Save my packet
        </button>
        <p role="status">{saving || (saved && `Saved as ${saved.name} (${size(saved.file.size)}). Send it to the person who sent you here.`)}</p>
        {saved && (
          <p className="row">
            {canShare && (
              <button type="button" onClick={() => share(saved)}>
                Send it from here
              </button>
            )}
            <a href={saved.url} download={saved.name}>
              Save it again
            </a>
          </p>
        )}
      </section>

      <footer>
        {/* Not said aloud, since it changes at every pause in typing. */}
        <p>{keeping === "yes" && (written === draft ? "Kept on this device for now, so you can close this page and come back to it." : "Keeping your work on this device…")}</p>
        <p role="status">
          {keeping === "no" && "This browser is not keeping your work: finish before you close the page."}
          {keeping === "later" && "A newer version of this page left work on this device. It is still there, untouched, and what you do now is not kept."}
        </p>
        {draft !== BLANK && (
          <p className="row">
            {again ? (
              <>
                <span>This clears the pictures and answers on this page. The originals on your device stay.</span>
                <button type="button" onClick={startAgain}>
                  Clear them
                </button>
                <button type="button" onClick={() => setAgain(false)}>
                  Keep them
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setAgain(true)}>
                Start again
              </button>
            )}
          </p>
        )}
      </footer>
    </main>
  );
}
