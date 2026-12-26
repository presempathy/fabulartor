// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

import react from "@vitejs/plugin-react";
import { homedir } from "node:os";
import { defineConfig, loadEnv } from "vite";
import { local } from "./local.ts";
import { notices } from "./scripts/notices.mjs";
import { page, site } from "./src/site.ts";

export default defineConfig(({ mode }) => {
  // The site's own settings (src/site.ts), checked here so a bad one stops the build.
  const own = site(loadEnv(mode, import.meta.dirname, "VITE_SITE_"));
  // What this machine adds for that site (local.ts), checked the same way.
  const mine = local(homedir(), own.key);
  return {
    define: { "import.meta.env.WHITEOUTS": JSON.stringify(mine.whiteouts ? "on" : "off") },
    root: import.meta.dirname,
    // Every setting with this start is written into the page, used or not, so no other is: what else
    // is set where a site is built may be private.
    envPrefix: "VITE_SITE_",
    base: "./",
    plugins: [react(), { name: "site", transformIndexHtml: { order: "pre", handler: (html: string) => page(html, own) } }, notices],
    server: { host: "127.0.0.1", port: 3329, strictPort: true },
    preview: { host: "127.0.0.1", port: 3330, strictPort: true },
    build: { target: "es2022", chunkSizeWarningLimit: 2000 },
  };
});
