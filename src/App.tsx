// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useState } from "react";
import { bank } from "./art";
import { deadline } from "./deadline";
import { Director } from "./Director";
import { frameWatch } from "./framewatch";
import { godel } from "./godel";
import { Hud } from "./Hud";
import { attachInputs } from "./inputs";
import { beginsIn } from "./manner";
import { Post } from "./Post";
import { S, WORLD_NAMES } from "./state";
import { useUi } from "./store";

/** Calls `onDecline` each time `frameWatch` finds the frames coming too slowly. */
function FrameWatch({ onDecline }: { onDecline: () => void }) {
  const [tick] = useState(frameWatch);
  useFrame((_, dt) => {
    if (tick(dt)) onDecline();
  });
  return null;
}

export function App() {
  const ready = useUi((s) => s.ready);
  const [dpr, setDpr] = useState(() => Math.min(window.devicePixelRatio, window.innerWidth < 760 ? 1.5 : 1.75));

  useEffect(() => {
    // Anything that stops the start says so on the veil rather than leaving it loading forever.
    const fail = (error: unknown) => useUi.getState().set({ failed: error instanceof Error ? error.message : String(error) });
    let detach: (() => void) | undefined;
    let cancel: (() => void) | undefined;
    try {
      godel.load();
      // The hour tints everything a little, and picks where a visit begins.
      const now = new Date();
      S.hue = 0.035 * Math.sin(((now.getHours() * 60 + now.getMinutes()) / 1440) * Math.PI * 2);
      // A first visit begins at the hub: the gallery, where every painting is a door, or in clear
      // mode the look. Later ones begin by the hour, unless the site begins them all at its hub.
      const first = beginsIn(godel.visits, now.getHours(), WORLD_NAMES.length);
      S.world = first;
      useUi.getState().set({ world: first });
      detach = attachInputs();
      // Each file's download gives up after thirty seconds; two minutes bounds the whole, decoding included.
      const load = deadline(bank.load((progress) => useUi.getState().set({ progress })), 120_000, "the art took too long to load");
      cancel = load.cancel;
      load.done.then(() => useUi.getState().set({ ready: true })).catch(fail);
    } catch (error) {
      fail(error);
    }
    return () => {
      cancel?.();
      detach?.();
    };
  }, []);

  return (
    <>
      <Canvas
        flat
        dpr={dpr}
        gl={{ antialias: false, alpha: false, stencil: false, powerPreference: "high-performance" }}
        camera={{ fov: 60, near: 0.1, far: 3000, position: [0, 0, 5] }}
      >
        <FrameWatch onDecline={() => setDpr((d) => Math.max(0.75, d - 0.35))} />
        {ready && (
          <>
            <Director />
            <Post />
          </>
        )}
      </Canvas>
      <Hud />
    </>
  );
}
