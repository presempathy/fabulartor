// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The page an artist fills in: pictures, a name, a tick, and one file to send. Nothing leaves the
// browser. What is right and wrong, and what is in the file, is plan.ts's to say.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { deadline } from "../deadline";
import { small } from "../ingest";
import { pictureKind } from "../packet";
import { Crop } from "./Crop";
import { draft as readDraft, keep, type Keeping, patiently, reopen, SAYS, together, whyNot } from "./keep";
import { asLink, BLANK, type Draft, type Fault, faults, type Field, fromName, kept, lookOf, needsKey, packetOf, PERMISSION, type Picture, type Place, sample, size, unseen } from "./plan";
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

/** One picture on the wall: a small copy of it (`thumb`; empty when this browser cannot show it), which opens it to be cropped, and its two marks. */
function Tile({ picture, number, thumb, onMark, onCrop }: { picture: Picture; number: number; thumb?: string; onMark: (mark: Partial<Picture>) => void; onCrop: () => void }) {
  const mark = (key: "ink" | "out", label: string): ReactNode => (
    <label className="mark-box">
      <input type="checkbox" checked={picture[key]} onChange={(event) => onMark({ [key]: event.target.checked })} aria-label={`Picture ${number}, ${picture.name}: ${label}`} />
      {label}
    </label>
  );
  return (
    <li className={picture.out ? "tile out" : "tile"}>
      <div className="hung">
        {thumb ? (
          <button type="button" id={`crop-${picture.id}`} onClick={onCrop} aria-label={`Picture ${number}, ${picture.name}: ${picture.corners ? "cropped, crop it again" : "crop"}`}>
            <img src={thumb} alt="" />
            <span>{picture.corners ? "Cropped" : "Crop"}</span>
          </button>
        ) : (
          <p>{thumb === undefined ? "…" : unseen(picture)}</p>
        )}
        {picture.out && <strong>Left out</strong>}
      </div>
      {mark("ink", "Line drawing")}
      {mark("out", "Leave out")}
    </li>
  );
}

/** The engine, showing the first of their pictures, made again once they have been still for a moment, and not while they are `busy` with one. `onFrame` is given the window it runs in. */
function Moving({ draft, thumbs, busy, onFrame }: { draft: Draft; thumbs: Record<string, string>; busy: boolean; onFrame: (frame: Window) => () => void }) {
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
  /** Which pictures the page shows, as `which` has them. */
  const mixed = useRef("");

  const settled = draft.pictures.every((picture) => thumbs[lookOf(picture)] !== undefined);
  const shown = sample(draft, (picture) => !!thumbs[lookOf(picture)]);
  const count = shown.color.length + shown.ink.length;
  const which = [...shown.color.map(lookOf), "|", ...shown.ink.map(lookOf)].join();
  const ready = able && asked && settled && !busy && shown.color.length > 0;

  useEffect(() => {
    if (!ready || which === mixed.current) return;
    let gone = false;
    const timer = window.setTimeout(() => {
      // One at a time: two sets being made at once is more than a phone has room for.
      before.current = before.current.then(async () => {
        if (gone) return;
        const { name, link } = now.current.said;
        try {
          const making = moving(sample(now.current, (picture) => !!thumbs[lookOf(picture)]), name.trim() ? { text: name.trim(), url: asLink(link) } : undefined, (done, total) => !gone && setSays(`Mixing paint: ${Math.round((100 * done) / total)}%`));
          // Long enough for a slow phone. One that is done after that is let go, not shown.
          const made = await deadline(making, 300_000, "it took too long").done.catch((error: Error) => {
            making.then((late) => late.release(), () => {});
            throw error;
          });
          if (gone) return made.release();
          release.current();
          release.current = made.release;
          mixed.current = which;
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
    // The pictures by how they look, not the draft: typing a name does not start it again.
  }, [ready, which]);

  const none = !shown.color.length;
  // With nothing left to show, the last ones are let go; not while a new small copy is being made of one that was cropped.
  const over = none && settled;
  useEffect(() => {
    if (!over) return;
    release.current();
    release.current = () => {};
    mixed.current = "";
    setPage("");
    setSays("");
  }, [over]);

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
      {page && !over && <iframe title="Your pictures, moving" srcDoc={page} onLoad={(event) => {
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

export function Form() {
  const [draft, setDraft] = useState<Draft>(BLANK);
  /** By how a picture looks (`lookOf`): an address for its small copy, or "" when none could be made here. Not there until it has been tried. */
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  /** The last small copy of each picture, by its id, to show until the one of how it looks now is made. */
  const last = useRef<Record<string, string>>({});
  for (const picture of draft.pictures) last.current[picture.id] = thumbs[lookOf(picture)] || last.current[picture.id] || thumbs[lookOf(picture)];
  const [turned, setTurned] = useState("");
  const [tried, setTried] = useState(false);
  const [linkLeft, setLinkLeft] = useState(false);
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState(false);
  const [again, setAgain] = useState(false);
  /** The picture being cropped, by its id. */
  const [cropping, setCropping] = useState<string | null>(null);
  const [saving, setSaving] = useState("");
  const [saved, setSaved] = useState<Saved | null>(null);
  const [keeping, setKeeping] = useState<Keeping>("asking");
  /** The draft last kept. */
  const [written, setWritten] = useState<Draft | null>(null);
  /** The reading of the kept draft, for when the page is cleared before it is done. */
  const opening = useRef<ReturnType<typeof reopen> | null>(null);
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

  const write = (now: Draft) =>
    void patiently(keep(now), "the browser's store did not finish").done.then(
      () => setWritten(now),
      (error: Error) => {
        whyNot(error);
        setKeeping("no");
      },
    );
  useEffect(() => {
    opening.current = reopen(readDraft(), setKeeping, (found) => setDraft((now) => together(found, now)));
    return opening.current.cancel;
  }, []);

  useEffect(() => {
    if (keeping !== "yes") return;
    const timer = window.setTimeout(() => write(draft), 400);
    return () => window.clearTimeout(timer);
  }, [draft, keeping]);

  // Small copies are made one at a time, since a phone's photo is large once it is opened, and none while one is open to be cropped.
  const next = cropping === null ? draft.pictures.find((picture) => thumbs[lookOf(picture)] === undefined) : undefined;
  const nextLook = next && lookOf(next);
  useEffect(() => {
    if (!next || !nextLook) return;
    let gone = false;
    // One that never opens must not hold up those after it.
    const opening = deadline(small(next.file, 360, next.corners), 60_000, "the picture did not open");
    opening.done.catch(() => null).then((copy) => !gone && setThumbs((now) => ({ ...now, [nextLook]: copy ? URL.createObjectURL(copy) : "" })));
    return () => {
      gone = true;
      opening.cancel();
    };
  }, [nextLook]);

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
  const crop = draft.pictures.findIndex(({ id }) => id === cropping);
  /** The one after it that can be opened too. */
  const after = draft.pictures.slice(crop + 1).find((picture) => !picture.out && thumbs[lookOf(picture)] !== "");
  const count = [`${pictures.length - drawings} picture${pictures.length - drawings === 1 ? "" : "s"}`, drawings && `${drawings} line drawing${drawings === 1 ? "" : "s"}`, draft.pictures.length > pictures.length && `${draft.pictures.length - pictures.length} left out`].filter(Boolean).join(", ");

  const mark = (id: string, mark: Partial<Picture>) => change((now) => ({ ...now, pictures: now.pictures.map((other) => (other.id === id ? { ...other, ...mark } : other)) }));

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
    last.current = {};
    setTried(false);
    setLinkLeft(false);
    setAgain(false);
    change(() => BLANK);
    setSaving("");
    opening.current?.forget();
    // At once, not after a pause: they may close the page straight after clearing it. While the kept
    // draft is still being read it may be a later version's, which is not to be written over: then
    // it is cleared once that is known not to be so, and closing the page before brings it back.
    if (keeping === "yes") write(BLANK);
    window.scrollTo(0, 0);
  }

  function share({ name, file }: Saved) {
    navigator.share({ files: [file] }).catch((error: Error) => {
      // They closed it themselves.
      if (error.name !== "AbortError") setSaving(`▲ ${name} could not be sent from here (${error.message}). Save it, and send it the way you send any file.`);
    });
  }

  const canShare = !!saved && !!navigator.canShare?.({ files: [saved.file] });
  return (
    <main className={over ? "over" : undefined}>
      <header>
        <h1>Your art, alive.</h1>
        <p>Add your pictures and your name, and get back one file to send.</p>
        <p role="status">{SAYS[keeping].top}</p>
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
            <p>Tick <b>Line drawing</b> for ink or pencil on paper. Leave out anything with people in it who have not said yes. If a photo shows more than the work, press it to crop it.</p>
            <ul className="wall">
              {draft.pictures.map((picture, at) => (
                <Tile key={picture.id} picture={picture} number={at + 1} thumb={last.current[picture.id]} onMark={(is) => mark(picture.id, is)} onCrop={() => setCropping(picture.id)} />
              ))}
            </ul>
            <p>Photos go in as they are, with whatever you crop away. If your phone notes where a photo was taken, that is in the file you send too. Neither is in the site.</p>
          </>
        )}
      </section>

      <Moving draft={draft} thumbs={thumbs} busy={cropping !== null} onFrame={listen} />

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
        {/* Never "saved": an iPhone asks before it downloads, and the page is not told when the answer is no. */}
        <p role="status">{saving || (saved && `Your file is ready: ${saved.name} (${size(saved.file.size)}). ${canShare ? "Send it from here to the person who sent you, or save it and send it yourself." : "If your browser asks to download it, say yes. Then send it to the person who sent you here."}`)}</p>
        {saved && (
          <p className="row">
            {canShare && (
              <button type="button" onClick={() => share(saved)}>
                Send it from here
              </button>
            )}
            <a href={saved.url} download={saved.name}>
              Save it
            </a>
          </p>
        )}
      </section>

      {crop >= 0 && (
        <Crop
          key={cropping}
          picture={draft.pictures[crop]}
          number={crop + 1}
          onCorners={(corners) => mark(draft.pictures[crop].id, { corners })}
          onNext={after && (() => setCropping(after.id))}
          onClose={() => {
            setCropping(null);
            document.getElementById(`crop-${cropping}`)?.focus();
          }}
        />
      )}

      <footer>
        {/* Not said aloud, since it changes at every pause in typing. */}
        <p>{keeping === "yes" && (written === draft ? "Kept on this device for now, so you can close this page and come back to it." : "Keeping your work on this device…")}</p>
        <p role="status">{SAYS[keeping].foot}</p>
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
