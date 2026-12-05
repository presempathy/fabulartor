// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

import { createRoot } from "react-dom/client";
import { App } from "./App";
import { S } from "./state";
import "./styles.css";

// Before anything renders: the worlds size their shaders and meshes by it when they mount.
S.mobile = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 760;

createRoot(document.getElementById("root") as HTMLElement).render(<App />);
