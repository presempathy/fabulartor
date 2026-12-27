// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// One picture, large, with a handle on each corner of the work in it, and beside it what those
// corners cut out, flat. The picture is never changed: only where its corners are is kept.
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { deadline } from "../deadline";
import { type Corners, flatSize, flatten, LEAST, turned, WHOLE } from "../flatten";
import { opened } from "../ingest";
import { cropTo, type Picture } from "./plan";

const NAMES = ["Top left", "Top right", "Bottom right", "Bottom left"];
const WAYS: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const same = (one: Corners, other: Corners) => one.join() === other.join();

type Props = {
  picture: Picture;
  number: number;
  /** Given the corners each time a move is over, by hand or by key, and at Turn and Whole picture; none when they are the picture's own. */
  onCorners: (corners: Corners | undefined) => void;
  /** Goes to the next picture that can be cropped; not there when this is the last. */
  onNext?: () => void;
  onClose: () => void;
};

/** The window it is done in. Made anew for each picture (`key`). */
export function Crop({ picture, number, onCorners, onNext, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [photo, setPhoto] = useState<{ canvas: HTMLCanvasElement; pixels: ImageData; width: number; height: number } | "none" | null>(null);
  const [corners, setCorners] = useState<Corners>(picture.corners ?? WHOLE);
  /** The corner being moved, which is shown larger. */
  const [held, setHeld] = useState<number | null>(null);
  const [says, setSays] = useState("");
  /** As `corners`, for a move that comes before the page has drawn the last one. */
  const now = useRef(corners);
  const settled = useRef(corners);
  /** How far from the middle of the handle it was taken hold of. */
  const grip = useRef([0, 0]);
  const stage = useRef<HTMLDivElement>(null);
  const result = useRef<HTMLCanvasElement>(null);
  const spot = useRef<HTMLCanvasElement>(null);

  useEffect(() => dialog.current?.showModal(), []);
  useEffect(() => {
    const opening = deadline(opened(picture.file, 1600), 60_000, "the picture did not open");
    let gone = false;
    opening.done
      .then((open) => {
        const pixels = open?.canvas.getContext("2d")?.getImageData(0, 0, open.canvas.width, open.canvas.height);
        return open && pixels ? { ...open, pixels } : "none";
      })
      .catch(() => "none" as const)
      .then((made) => !gone && setPhoto(made));
    return () => {
      gone = true;
      opening.cancel();
    };
  }, []);

  const ready = photo && photo !== "none" ? photo : null;
  // Where the work starts, once there is something to work on.
  useEffect(() => stage.current?.querySelector("button")?.focus({ preventScroll: true }), [ready]);
  useEffect(() => {
    if (!ready || !result.current) return;
    const [wide, tall] = flatSize(corners, ready.width, ready.height);
    const k = Math.min(1, 720 / Math.max(wide, tall));
    const made = flatten(ready.pixels, corners, [Math.max(1, Math.round(wide * k)), Math.max(1, Math.round(tall * k))]);
    Object.assign(result.current, { width: made.width, height: made.height });
    result.current.getContext("2d")?.putImageData(new ImageData(made.data as Uint8ClampedArray<ArrayBuffer>, made.width, made.height), 0, 0);
  }, [ready, corners]);

  // What is under the finger, three times as large as it is shown, with a cross where the corner is.
  useEffect(() => {
    const on = spot.current?.getContext("2d");
    if (!on || !ready || held === null || !stage.current) return;
    const { width: side } = on.canvas;
    const { canvas } = ready;
    const seen = (side / 12) * (canvas.width / stage.current.clientWidth);
    const [x, y] = [corners[held][0] * canvas.width, corners[held][1] * canvas.height];
    on.clearRect(0, 0, side, side);
    on.drawImage(canvas, x - seen, y - seen, 2 * seen, 2 * seen, 0, 0, side, side);
  }, [ready, corners, held]);

  /** Puts `next` where the corners were, and says so to the form when a move is over. */
  function put(next: Corners, over: boolean) {
    now.current = next;
    setCorners(next);
    if (!over || same(next, settled.current)) return;
    settled.current = next;
    onCorners(same(next, WHOLE) ? undefined : next);
  }

  const place = (which: number) => `${NAMES[which]} corner: ${Math.round(100 * now.current[which][0])}% across, ${Math.round(100 * now.current[which][1])}% down.`;

  const handle = (which: number) => ({
    onPointerDown(event: PointerEvent<HTMLButtonElement>) {
      if (event.button) return;
      const box = event.currentTarget.getBoundingClientRect();
      grip.current = [event.clientX - (box.left + box.width / 2), event.clientY - (box.top + box.height / 2)];
      event.currentTarget.setPointerCapture(event.pointerId);
      setHeld(which);
    },
    onPointerMove(event: PointerEvent<HTMLButtonElement>) {
      if (!ready || !stage.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
      const box = stage.current.getBoundingClientRect();
      put(cropTo(now.current, which, [(event.clientX - grip.current[0] - box.left) / box.width, (event.clientY - grip.current[1] - box.top) / box.height], ready), false);
    },
    // However it ends: let go, or taken away by the browser.
    onLostPointerCapture() {
      setHeld(null);
      put(now.current, true);
    },
    onKeyDown(event: KeyboardEvent) {
      const way = WAYS[event.key];
      if (!way || !ready) return;
      event.preventDefault();
      setHeld(which);
      const step = (Math.max(ready.width, ready.height) / 500) * (event.shiftKey ? 10 : 1);
      const [x, y] = now.current[which];
      put(cropTo(now.current, which, [x + (way[0] * step) / ready.width, y + (way[1] * step) / ready.height], ready), false);
    },
    onKeyUp(event: KeyboardEvent) {
      if (!WAYS[event.key]) return;
      put(now.current, true);
      setSays(place(which));
    },
    onBlur() {
      setHeld(null);
      put(now.current, true);
    },
  });

  const line = corners.map((at) => at.join(" ")).join("L");
  const small = ready && Math.min(ready.width, ready.height) < LEAST;
  return (
    <dialog ref={dialog} className="crop" aria-labelledby="crop" onClose={onClose}>
      <h2 id="crop">Crop picture {number}</h2>
      <p id="crop-how">
        Drag each corner onto the same corner of the work. <span className="keys">With a keyboard, use the arrow keys, and Shift to go faster.</span>
      </p>
      {!photo && <p role="status">Opening the picture…</p>}
      {photo === "none" && <p role="status">This picture could not be opened here. It will still be used, {picture.corners ? "cropped as it was" : "whole"}.</p>}
      {small && <p role="status">This picture is too small to crop.</p>}
      {ready && !small && (
        <div className="bench">
          <div className="stage" ref={stage}>
            <canvas
              width={ready.canvas.width}
              height={ready.canvas.height}
              role="img"
              aria-label={`Picture ${number}, ${picture.name}, whole`}
              ref={(canvas) => {
                canvas?.getContext("2d")?.drawImage(ready.canvas, 0, 0);
              }}
            />
            <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
              <path className="around" fillRule="evenodd" d={`M0 0H1V1H0ZM${line}Z`} />
              <path className="edge" d={`M${line}Z`} />
            </svg>
            {held !== null && (
              <div className={corners[held][0] < 0.5 ? "spot right" : "spot"} aria-hidden="true">
                <canvas ref={spot} width={264} height={264} />
              </div>
            )}
            {NAMES.map((name, which) => (
              <button key={name} type="button" className="corner" style={{ left: `${100 * corners[which][0]}%`, top: `${100 * corners[which][1]}%` }} aria-label={`${name} corner`} aria-describedby="crop-how" {...handle(which)} />
            ))}
          </div>
          <figure>
            <canvas ref={result} role="img" aria-label="The work alone, as it will hang" />
            <figcaption>As it will hang</figcaption>
          </figure>
        </div>
      )}
      <p role="status" className="heard">
        {says}
      </p>
      <p className="row">
        {ready && !small && (
          <>
            <button type="button" onClick={() => put(turned(now.current), true)}>
              Turn
            </button>
            <button type="button" onClick={() => put(WHOLE, true)}>
              Whole picture
            </button>
          </>
        )}
        {onNext && (
          <button type="button" onClick={onNext}>
            Next picture
          </button>
        )}
        <button type="button" className="main" onClick={() => dialog.current?.close()}>
          Done
        </button>
      </p>
    </dialog>
  );
}
