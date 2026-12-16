// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// What the page's few labels and buttons show. Everything per-frame is in state.ts.
import { create } from "zustand";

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
