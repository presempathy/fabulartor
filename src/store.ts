// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// What the page's few labels and buttons show. Everything per-frame is in state.ts.
import { create } from "zustand";
import { on } from "./state";

type Ui = {
  /** How much of the art has loaded (0..1), and whether it is all there. */
  progress: number;
  ready: boolean;
  /** The text shown when loading cannot finish. */
  failed: string;
  world: number;
  mic: boolean;
  tilt: boolean;
  sound: boolean;
  /** The help sheet is open. The autopilot reads it here too, and does not begin behind it. */
  sheet: boolean;
  set: (patch: Partial<Ui>) => void;
};

export const useUi = create<Ui>((set) => ({
  progress: 0,
  ready: false,
  failed: "",
  world: 0,
  mic: false,
  tilt: false,
  sound: false,
  sheet: false,
  set: (patch) => set(patch),
}));

// The help sheet's controls, the Hud's and the keyboard's alike: the ? button and the ? key
// toggle it, the word help opens it, its close button shuts it.
export const openSheet = () => useUi.setState({ sheet: true });
export const closeSheet = () => useUi.setState({ sheet: false });
export const toggleSheet = () => useUi.setState((ui) => ({ sheet: !ui.sheet }));

/** Opens the sheet on the typed word help and toggles it on the ? key (inputs.ts hears both); returns the way to stop. */
export function hearSheet(): () => void {
  const offWord = on("word", (word) => {
    if (word === "help") openSheet();
  });
  const offKey = on("key", (key) => {
    if (key === "?") toggleSheet();
  });
  return () => {
    offWord();
    offKey();
  };
}
