// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The little the page says in words: its name, the visitor's number, what a touch was read
// as, what a guide said, a few small buttons, a sheet that lists what every sense does, and the
// way a visitor brings their own pictures in.
import { useEffect, useRef, useState } from "react";
import { Color } from "three";
import { ART, ART_FROM } from "./art";
import { godel } from "./godel";
import { forgetYours, keepYours, make, MAX_YOURS } from "./ingest";
import { canTilt, startTilt, toggleMic } from "./inputs";
import { MANNER } from "./manner";
import { SITE } from "./site";
import { toggleSound } from "./sound";
import { askShift, ELEMENTS, emit, on, S, WORLD_NAMES } from "./state";
import { useUi } from "./store";

export const HINTS = [
  "there is no goal",
  "move. tap. type. scroll. shout.",
  MANNER.autopilot ? "leave it alone and it shows you the art" : "it gets stranger when you leave it alone",
  "rest the pointer and an eye opens",
  "the colour you touch decides what happens",
  "now and then a picture is this page",
  "resize the window. it notices.",
  ...(SITE.yourArt ? ["drop your own pictures anywhere"] : []),
];

const LOADING = ["stretching canvas", "mixing paint", "stacking paintings into a solid block", "folding space"];

const HUES = ["red", "vermilion", "orange", "amber", "yellow", "lime", "green", "teal", "cyan", "azure", "blue", "indigo", "violet", "magenta", "rose"];
const NOTES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
const DOES = ["it swells", "it sets", "it rings", "it turns", "it reverses", "it opens"];

const hsl = { h: 0, s: 0, l: 0 };

/** A touched colour, said in words: its name, its element, its note, and what it does. */
function reading(color: Color, element: number): string {
  color.getHSL(hsl);
  let name = HUES[Math.floor(hsl.h * HUES.length) % HUES.length];
  if (hsl.l < 0.13) name = "black";
  else if (hsl.s < 0.12) name = hsl.l > 0.7 ? "white" : "ash";
  else if (hsl.l > 0.72) name = `pale ${name}`;
  else if (hsl.l < 0.3) name = `deep ${name}`;
  return `${name} · ${ELEMENTS[element]} · ${NOTES[Math.floor(hsl.h * 12) % 12]} · ${DOES[element]}`;
}

export const SENSES: [string, string][] = [
  ["move", "steers, and paints with the colour under the pointer"],
  ["wheel, touch pinch, arrows", "fly forward and back (shift: faster)"],
  ["tap", "the colour you touch is an element: fire, earth, water, air, the dark, the pale. Each does its own thing from where you touched"],
  ["rest the pointer", "an eye opens there and shows the place another way"],
  ["press and hold", "the eye opens all the way, and you fall through it to somewhere else"],
  ["circle the pointer", "twists, rolls and winds whatever can turn"],
  ["shake it", "breaks the picture into a kaleidoscope and shifts the place"],
  ["letters", "each turns one of eight dials. They mean something different in every world"],
  ["space", "shift dimension inside this world. Enter: another world"],
  ["tab", "another way of seeing: painted, lines, heat (shift+tab reaches the buttons)"],
  [`1 to ${WORLD_NAMES.length}`, WORLD_NAMES.join(", ")],
  ...(WORLD_NAMES.includes("look")
    ? ([["the look", "one piece, whole. The wheel or a pinch on a touch screen goes into it, a touch lights its own lines, a touch beside it or a shift (space, the shift button, a shake) hangs another. Left alone, the site shows you the art itself"]] as [string, string][])
    : []),
  ["escape", "zoom back, camera: out to the gallery, where a picture of where you were now hangs"],
  ["listen", "bass swells it, a held note tints it and lifts the guides, a clap kicks it"],
  ["tilt", "paint runs downhill, the view rolls"],
  ["the figures", "touch one. It says something true and opens a way"],
  ...(SITE.yourArt
    ? ([["your art", "drop pictures anywhere, or press your art: they become everything here. They stay in this browser and are sent nowhere"]] as [string, string][])
    : []),
];

type Adding = { done: number; total: number; error?: string } | null;

/**
 * Pictures dropped anywhere on the page are handed to `take`, on a site that lets visitors add
 * them. Elsewhere a drop is refused, so the browser does not leave the page to open the file.
 * Returns how to stop.
 */
export function takeDrops(take: (files: File[]) => void): () => void {
  const over = (e: DragEvent) => {
    if (!e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    if (!SITE.yourArt) e.dataTransfer.dropEffect = "none";
  };
  const drop = (e: DragEvent) => {
    if (!e.dataTransfer?.files.length) return;
    e.preventDefault();
    if (SITE.yourArt) take([...e.dataTransfer.files]);
  };
  window.addEventListener("dragover", over);
  window.addEventListener("drop", drop);
  return () => {
    window.removeEventListener("dragover", over);
    window.removeEventListener("drop", drop);
  };
}

// One set of pictures is made at a time; a drop while one is being made is ignored.
let adding = false;
let errorTimer = 0;

/** Shows what went wrong for a few seconds; a newer message replaces it and keeps its own time. */
function showError(set: (adding: Adding) => void, error: unknown): void {
  window.clearTimeout(errorTimer);
  set({ done: 0, total: 0, error: error instanceof Error ? error.message : String(error) });
  errorTimer = window.setTimeout(() => set(null), 6000);
}

/**
 * A raster picture, by its type. An SVG is a document, not a picture, and is never drawn here,
 * whatever its name or parameters say. Some browsers give no type for HEIC, HEIF or AVIF, so a
 * file with no type at all is taken by those names alone.
 */
function isPicture(file: File): boolean {
  const type = file.type.split(";")[0].trim().toLowerCase();
  if (type === "") return /\.(heic|heif|avif)$/i.test(file.name);
  return type.startsWith("image/") && type !== "image/svg+xml";
}

/** Make the visitor's pictures into the art, keep it in this browser, and start again with it. */
async function addArt(files: File[], set: (adding: Adding) => void): Promise<void> {
  if (adding) return;
  const pictures = files.filter(isPicture);
  if (!pictures.length) return showError(set, "none of those are pictures this page can use");
  // Every picture is used or none is, as with a folder that is built: a set is not cut short.
  if (pictures.length > MAX_YOURS) return showError(set, `${pictures.length} pictures: at most ${MAX_YOURS} at once, so choose fewer`);
  adding = true;
  window.clearTimeout(errorTimer);
  set({ done: 0, total: pictures.length });
  try {
    const made = await make(pictures, [], (done, total) => set({ done, total }));
    await keepYours(made);
    // Still adding until the page has gone: a drop now would race the reload.
    window.location.reload();
  } catch (error) {
    adding = false;
    showError(set, error);
  }
}

/** The credit's link, when it is a web address; anything else (a `javascript:` URL) is dropped. */
function webLink(url: string | undefined): string | undefined {
  try {
    const parsed = new URL(url ?? "");
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}

/** Whose art this is, as far as the page knows. */
function Credit() {
  if (ART_FROM === "generated") {
    return <span title="No art has been built for this site yet: these pictures are made up here">art: made up</span>;
  }
  if (ART_FROM === "yours") return <span title="Your pictures, kept in this browser">art: yours</span>;
  const credit = ART.credit;
  if (!credit) return null;
  const href = webLink(credit.url);
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" title={`The art is by ${credit.text}`}>
      art: {credit.text}
    </a>
  ) : (
    <span>art: {credit.text}</span>
  );
}

/** The same art in the site's other mode, where the site has built both (VITE_SITE_OTHER). */
function OtherMode() {
  if (!SITE.other) return null;
  return SITE.mode === "clear" ? (
    <a href={SITE.other} title="The same art, wild: the worlds as strange as they get">
      wild
    </a>
  ) : (
    <a href={SITE.other} title="The same art, clear: one piece at a time, seen whole">
      clear
    </a>
  );
}

export function Hud() {
  const { ready, failed, progress, world, mic, tilt, sound } = useUi();
  const [number, setNumber] = useState("");
  const [hint, setHint] = useState(0);
  const [read, setRead] = useState({ text: "", at: 0 });
  const [said, setSaid] = useState({ text: "", x: 0.5, y: 0.5, at: 0 });
  const [sheet, setSheet] = useState(false);
  const [adding, setAdding] = useState<Adding>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => takeDrops((files) => void addArt(files, setAdding)), []);
  // The autopilot does not begin behind an open sheet (autopilot.ts).
  useEffect(() => {
    S.reading = sheet;
  }, [sheet]);

  // The number changes with every input; reading it twice a second is plenty.
  useEffect(() => {
    const timer = window.setInterval(() => setNumber(godel.label()), 500);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const timer = window.setInterval(() => setHint((h) => (h + 1) % HINTS.length), 9000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    // The colour is read back from the picture just after the tap, so ask a moment later.
    let tapTimer = 0;
    const offTap = on("tap", () => {
      window.clearTimeout(tapTimer);
      tapTimer = window.setTimeout(() => setRead({ text: reading(S.touch.color, S.touch.element), at: performance.now() }), 60);
    });
    const offSay = on("say", (text, x, y) => setSaid({ text, x, y, at: performance.now() }));
    const offWord = on("word", (word) => {
      if (word === "help") setSheet(true);
    });
    const offKey = on("key", (key) => {
      if (key === "?") setSheet((open) => !open);
    });
    return () => {
      window.clearTimeout(tapTimer);
      offTap();
      offSay();
      offWord();
      offKey();
    };
  }, []);
  // What was read and what was said fade on their own.
  useEffect(() => {
    if (!read.text) return;
    const timer = window.setTimeout(() => setRead({ text: "", at: 0 }), 3800);
    return () => window.clearTimeout(timer);
  }, [read]);
  useEffect(() => {
    if (!said.text) return;
    const timer = window.setTimeout(() => setSaid((s) => ({ ...s, text: "" })), 6500);
    return () => window.clearTimeout(timer);
  }, [said]);

  if (failed) {
    return (
      <div className="veil">
        <p className="mark">{SITE.name}</p>
        <p>The art did not load ({failed}). Reload to try again.</p>
      </div>
    );
  }
  if (!ready) {
    return (
      <div className="veil" role="status">
        <p className="mark">{SITE.name}</p>
        <p>{LOADING[Math.min(LOADING.length - 1, Math.floor(progress * LOADING.length))]}</p>
        <div className="bar" aria-hidden="true">
          <i style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      </div>
    );
  }

  return (
    <div className="hud">
      <header>
        <h1 className="mark">{SITE.name}</h1>
        <p className="sub">{SITE.tagline}</p>
      </header>
      {adding ? (
        <p className="hint reading" role="status">
          {adding.error ?? `making your art: ${adding.done} of ${adding.total}`}
        </p>
      ) : read.text ? (
        <p className="hint reading" key={read.at} role="status">
          {read.text}
        </p>
      ) : (
        <p className="hint" key={hint}>
          {HINTS[hint]}
        </p>
      )}
      {said.text && (
        <p className="said" key={said.at} style={{ left: `${said.x * 100}%`, top: `${(1 - said.y) * 100}%` }} role="status">
          {said.text}
        </p>
      )}
      {sheet && (
        <section className="sheet" aria-label="What everything does">
          <h2>what everything does</h2>
          <dl>
            {SENSES.map(([sense, does]) => (
              <div key={sense}>
                <dt>{sense}</dt>
                <dd>{does}</dd>
              </div>
            ))}
          </dl>
          <button type="button" onClick={() => setSheet(false)}>
            close
          </button>
        </section>
      )}
      <footer>
        <p className="godel" title="Every tap, key, scroll and shout multiplies your number. It stays on this device.">
          <span>G =</span> {number}
          <small>
            {" "}
            · epoch {godel.epoch} · visit {godel.visits} · {WORLD_NAMES[world]}
          </small>
        </p>
        <nav>
          <button type="button" onClick={() => emit("next")} title="Another world (enter)">
            elsewhere
          </button>
          <button type="button" onClick={() => askShift("button")} title="Shift dimension here (space)">
            shift
          </button>
          <button type="button" aria-pressed={mic} onClick={() => void toggleMic().then((on) => !mic && on === false && showError(setAdding, "the microphone did not start; if you allowed it, press listen again"))} title="Let it hear the room. Sound is measured here and sent nowhere.">
            {mic ? "listening" : "listen"}
          </button>
          {canTilt() && (
            <button type="button" aria-pressed={tilt} onClick={() => void startTilt().then((on) => !on && showError(setAdding, "the motion sensors were not allowed"))} title="Let it feel the phone tilt and shake">
              {tilt ? "tilting" : "tilt"}
            </button>
          )}
          <button type="button" aria-pressed={sound} onClick={() => toggleSound()} title="Sound on or off">
            {sound ? "loud" : "quiet"}
          </button>
          <button type="button" aria-pressed={sheet} onClick={() => setSheet((open) => !open)} title="What everything does (?)">
            ?
          </button>
          {SITE.yourArt && (
            <>
              <button type="button" disabled={!!adding && !adding.error} onClick={() => picker.current?.click()} title="Use your own pictures. They are made into art here and kept in this browser; nothing is sent anywhere.">
                your art
              </button>
              <input
                ref={picker}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(e) => {
                  const files = [...(e.currentTarget.files ?? [])];
                  e.currentTarget.value = "";
                  void addArt(files, setAdding);
                }}
              />
            </>
          )}
          {ART_FROM === "yours" && (
            <button type="button" onClick={() => void forgetYours().then(() => window.location.reload(), (error) => showError(setAdding, error))} title="Forget your pictures and show the site's own art again">
              forget yours
            </button>
          )}
          <Credit />
          <OtherMode />
        </nav>
      </footer>
    </div>
  );
}
