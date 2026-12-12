// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// Decides which world is showing and melts one into the next. A world stays until the visitor
// asks for another (Enter, a number key, the button, a held press); left alone a wild site moves
// on after about a minute, and a clear one does not wander: its autopilot shows the art
// (autopilot.ts) and asks for the worlds it wants.
import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { drive } from "./autopilot";
import { godel } from "./godel";
import { wordElements, WHITEOUTS } from "./light";
import { MANNER } from "./manner";
import { paint } from "./paint";
import { SITE } from "./site";
import { askShift, emit, on, S, WORLD_NAMES, worldForKey, type WorldName } from "./state";
import { useUi } from "./store";
import { Curved } from "./worlds/Curved";
import { Dip } from "./worlds/Dip";
import { Fold } from "./worlds/Fold";
import { Fourth } from "./worlds/Fourth";
import { Gallery } from "./worlds/Gallery";
import { Look } from "./worlds/Look";
import { Pour } from "./worlds/Pour";

const WORLDS: Record<WorldName, () => React.JSX.Element> = { look: Look, gallery: Gallery, curved: Curved, fold: Fold, fourth: Fourth, dip: Dip, pour: Pour };
const N = WORLD_NAMES.length;
const ease = (t: number) => t * t * (3 - 2 * t);

/** What a known word does once typed (src/inputs.ts hears them; the sheet answers `help` itself). */
export function answerWord(word: string): void {
  if (word === "zoom back camera") {
    // Out of whatever this is, to the gallery, where a picture of it now hangs.
    emit("next", WORLD_NAMES.indexOf("gallery"));
  } else if (word === SITE.word) {
    for (const letter of SITE.letters) paint.glyph(letter);
    for (const i of wordElements(WHITEOUTS)) S.el[i] = 1;
  } else if (word === "love") {
    paint.glyph("♥");
    S.el[0] = S.el[5] = 1;
  } else if (word === "pollock") {
    S.idle = 30; // the ghost hands take over at once
    for (let i = 0; i < 9; i++) paint.splat(Math.random() * 1.8 - 0.9, Math.random() * 1.6 - 0.8, 0.6 + Math.random());
  } else if (word === "godel") {
    S.el[4] = 1;
    askShift("word");
  }
}

export function Director() {
  const world = useUi((s) => s.world);
  const run = useRef({ phase: "in" as "idle" | "out" | "in", t: 0, target: world, since: 0, stay: 70, changes: 0, pending: -1 });

  useEffect(() => {
    S.melt = 1;
    const go = (target: number) => {
      const r = run.current;
      if (r.phase !== "idle") {
        // Asked for mid-melt: go there as soon as this one has finished.
        r.pending = target;
        return;
      }
      if (target === S.world) return;
      r.phase = "out";
      r.t = 0;
      r.target = target;
    };
    const offNext = on("next", (to) => go(to ?? (S.world + 1) % N));
    const offKey = on("key", (key) => {
      const target = worldForKey(key);
      if (target !== null) go(target);
    });
    const offWord = on("word", answerWord);
    // Keys and taps leave their mark on the glass as well as on the world.
    const offGlyph = on("key", (key) => {
      if (key.length === 1 && key !== " " && !(key >= "0" && key <= "9")) paint.glyph(key);
    });
    const offSplat = on("tap", (x, y) => paint.splat(x, y, 0.9));
    return () => {
      offNext();
      offKey();
      offWord();
      offGlyph();
      offSplat();
    };
  }, []);

  useFrame(() => {
    const r = run.current;
    const dt = S.dt;
    if (r.phase === "out") {
      r.t += dt / MANNER.meltOut;
      S.melt = ease(Math.min(1, r.t));
      if (r.t >= 1) {
        S.world = r.target;
        useUi.getState().set({ world: r.target });
        paint.wash(0.75);
        r.phase = "in";
        r.t = 0;
        r.since = 0;
        r.changes++;
        r.stay = 50 + godel.pick(100 + r.changes) * 40;
      }
    } else if (r.phase === "in") {
      r.t += dt / MANNER.meltIn;
      S.melt = 1 - ease(Math.min(1, r.t));
      if (r.t >= 1) {
        r.phase = "idle";
        S.melt = 0;
        if (r.pending >= 0 && r.pending !== S.world) {
          r.phase = "out";
          r.t = 0;
          r.target = r.pending;
        }
        r.pending = -1;
      }
    } else if (!MANNER.autopilot) {
      r.since += dt;
      if (r.since > r.stay) {
        // Left to itself the site wanders: the visitor's number says where to.
        const hop = 1 + Math.floor(godel.pick(200 + r.changes) * (N - 1));
        r.phase = "out";
        r.t = 0;
        r.target = (S.world + hop) % N;
      }
    }
    // Or, where that is the site's manner, it shows the art.
    if (MANNER.autopilot) drive(dt);
  });

  const World = WORLDS[WORLD_NAMES[world]];
  return <World key={WORLD_NAMES[world]} />;
}
