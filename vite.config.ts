// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  plugins: [react()],
  server: { host: "127.0.0.1", port: 3329, strictPort: true },
  preview: { host: "127.0.0.1", port: 3330, strictPort: true },
  build: { target: "es2022", chunkSizeWarningLimit: 2000 },
});
