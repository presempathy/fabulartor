// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The licences of the libraries a page is built with. Each asks to go wherever its library goes,
// and minifying takes them out, so every build writes them to a file beside its page.

/** Licences that packages came without, as their makers publish them, each for the version it was read for. */
const LEFT_OUT = {
  // github.com/pmndrs/react-three-fiber, LICENSE, at v9.8.2
  "@react-three/fiber 9.8.2": `MIT License

Copyright (c) 2019-2025 Poimandres

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`,
};

/** What a person reads of `libraries`, as Vite lists them (`build.license`). Throws on one with no licence to show. */
export function listed(libraries) {
  if (!libraries.length) throw new Error("the list of the libraries in the page is empty, and it is made of some");
  const each = libraries.map(({ name, version, identifier, text = LEFT_OUT[`${name} ${version}`] }) => {
    if (!text) throw new Error(`${name} ${version} came without the text of its licence: find it, and add it to scripts/notices.mjs`);
    return `${name} ${version}${identifier ? ` (${identifier})` : ""}\n\n${text}\n`;
  });
  return `The libraries in this page, each with its licence.\n\n${each.join(`\n${"-".repeat(72)}\n\n`)}`;
}

/** For Vite: writes them to licenses.txt, beside the page. */
export const notices = {
  name: "notices",
  config: () => ({ build: { license: { fileName: "licenses.json" } } }),
  generateBundle: {
    order: "post",
    handler(_, bundle) {
      const list = bundle["licenses.json"];
      if (!list) throw new Error("Vite wrote no licenses.json, its list of the libraries in the page (build.license)");
      this.emitFile({ type: "asset", fileName: "licenses.txt", source: listed(JSON.parse(list.source)) });
      delete bundle["licenses.json"];
    },
  },
};
