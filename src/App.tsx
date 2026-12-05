// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useState } from "react";
import { bank } from "./art";
import { Director } from "./Director";
import { frameWatch } from "./framewatch";
import { godel } from "./godel";
import { Hud } from "./Hud";
import { attachInputs } from "./inputs";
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
    let timer = 0;
    try {
      godel.load();
      // The hour tints everything a little, and picks where a visit begins.
      const now = new Date();
      S.hue = 0.035 * Math.sin(((now.getHours() * 60 + now.getMinutes()) / 1440) * Math.PI * 2);
      // A first visit begins in the gallery, where every painting is a door; later ones by the hour.
      const first = godel.visits <= 1 ? 0 : (now.getHours() + godel.visits) % WORLD_NAMES.length;
      S.world = first;
      useUi.getState().set({ world: first });
      detach = attachInputs();
      // Each file the load reads gives up after thirty seconds; two minutes bounds the whole.
      const late = new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error("the art took too long to load")), 120_000);
      });
      Promise.race([bank.load((progress) => useUi.getState().set({ progress })), late])
        .then(() => useUi.getState().set({ ready: true }))
        .catch(fail)
        .finally(() => window.clearTimeout(timer));
    } catch (error) {
      fail(error);
    }
    return () => {
      window.clearTimeout(timer);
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
