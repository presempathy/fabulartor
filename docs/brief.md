# Brief

What Andrew asked for, in Andrew's words, and the decisions taken from it. This is the
design record for the repository; later changes to the design add to it.

## The asks (2026-12-05)

1. "ok can we make a repo that is basically a copy of the current verion but takes in arbitrary
   art input and make it a repo called fabulartor telpher standards"
2. "it will use pawthentik, hesellseashells over lake over sea on pres" (quoted as typed; the
   lake broker's repository is `hesellsheshells`)

"The current version" is a single-artist art site built earlier with the same engine, in a
private repository (its code at commit `2a5411c`; a later lockfile pin there, moving
`cross-spawn` to 7.1.2, has nothing to pin here once drei is gone, below). fabulartor starts
as a copy of that code with the artist taken out: no pictures, no names, no links, no private
paths or hosts.

## Decisions (Andrew, 2026-12-05, from four questions)

| Question | Decision | What it means here |
|---|---|---|
| Where the repository lives | **Public, under `telpher`**, with the licensing kit's `dual` class (MIT OR Apache-2.0) | Nothing in the tree may belong to an artist or name a private place. The art is never committed (`public/art/` is ignored). |
| How it takes art | **A folder at build time, and pictures dropped into the page** | `scripts/art.mjs DIR` builds from any folder; `src/ingest.ts` does the same in the browser for a visitor's own pictures, which stay in their browser. |
| Where it is filed | **`make`** | The main checkout is `~/code/pres/make/fabulartor`; the category line goes into dot-agents' `config/pres-categories.toml`. |
| The GitHub mirror | **Set it up now** | `presempathy/fabulartor` on GitHub, synced from Gitea by the two-hourly mirror, through a registry row in catalogine. |

## Decisions taken in the build

- **The art is settled before any world loads.** The worlds write the number of pieces into
  their shaders when their modules load, so `src/art.ts` picks the art with a top-level
  `await`, and a visitor's new pictures take effect with a reload rather than a live swap. No
  world had to change.
- **A page with no art still works.** It makes its own (`src/generate.ts`) and says so, rather
  than failing or shipping someone's paintings as a default.
- **No manifest.** Every picture in the folder is used, so a folder of more than 256 colour or
  256 ink pictures (the layers WebGL 2 promises an array texture) is refused, not cut short.
  Names that start with `.` (hidden files and folders) are not pictures and are skipped. A
  top-level `ink/` folder holds line drawings, and without one every piece also gives a line
  drawing of itself. Crops are made before the pictures go in.
- **No file name reaches the site.** Built pieces are named by a hash of their path; a
  visitor's by their order.
- **The deploy script was not carried over.** It named one private host and folder. How
  fabulartor is hosted follows ask 2.
- **drei was dropped.** Only its `PerformanceMonitor` was used, and it brought about thirty
  packages with it, among them one with no licence field (`webgl-constants`, by way of
  `detect-gpu`), which the licensing kit's audit fails, and the `cross-env` → `cross-spawn`
  chain the earlier lockfile pin had to patch. `frameWatch` in `src/framewatch.ts` does the
  same job in about twenty lines, and `FrameWatch` in `src/App.tsx` only acts on it: when at
  least eight of the last ten quarter-second samples are under 40 frames a second, the
  resolution steps down one notch.
- **The licensing kit's scripts are copies.** `scripts/license-audit.sh`,
  `scripts/license_gaps.py`, `scripts/dco-check.sh`, `.trivy-license.yaml`,
  `.gitea/workflows/dco.yml` and `MAINTAINERS` are the kit's files from legal-index, byte for
  byte, and are changed only by the kit's own update (`oss_setup.py update`, which reports a
  copy edited here as `edited`). Their full tests live with the kit. Here,
  `test/license-kit.test.ts` runs this tree's copies on small installed projects (a licence
  missing, `UNLICENSED`, a forbidden licence, nothing installed). The `license_gaps.py` cases
  always run; the whole-audit cases need Trivy and, without it, are skipped with a message, so
  `just test` fails closed on the audit only where Trivy is installed (CI's test job installs
  it). `just security-check` always runs the whole audit, over this repository's own
  dependencies, in CI and before a pull request. Under Telpher's merge policy a pull
  request that touches these files merges only on a PASS from a reviewer of another vendor.

## Carried over from the engine it was copied from

- No borrowed imagery: the worlds are built from mathematics (Escher's conformal map,
  hyperbolic and spherical honeycombs, a reflection-and-inversion fractal, quaternion Julia
  sets in slices), and the only pictures are the art given to it.
- Every world has a dimension shift the visitor triggers; flying into a wall does it too.
- Each sense has its own effect (moved, touched, keyed, scrolled, heard, tilted, rested, left
  alone). A touch is read by the colour it lands on.
- Paintings are laid on forms the way a hydro-dip film lands, or used as a real 3D texture of
  up to 64 paintings.

## Ask 2: the lake, pawthentik and Telpher's server (planned, not built)

The first version ships the engine alone. A read-only survey of hesellsheshells, pawthentik and
Telpher (2026-12-05) found what the plan has to fit:

- hesellsheshells, the lake broker, takes no upload from a browser, has no anonymous read and
  no presigned URLs; carrying a person's identity through to the broker is its roadmap M-05,
  not yet designed. Projects that keep media in the lake write it from their own server with a
  machine principal, and serve the public from their own server or a built snapshot.
- Creating a lakeFS repository needs the lakeFS admin key. A new broker principal means an
  edit to the broker's policy, a token in hid-in, and a rebuild and recreate of the broker on
  Telpher's server, whose runtime Telpher keeps frozen outside Andrew's upgrade ceremony.
- pawthentik's rules are rows its operator writes; its `web` system (resource: the app's
  slug) is designed but not built.

The plan, in the order it can be done:

1. **The art's home.** A lakeFS repository `fabulartor-assets`
   (`s3://lake/curated/fabulartor-assets`, retention stated when it is made), created once
   with the admin key. *Andrew.*
2. **Two principals** in hesellsheshells' `lake-broker.toml`: `fabulartor` (lake-writers,
   writing only `upload-*` branches) for the server below, and `fabulartor-ci` (lake-readers)
   for builds; tokens in hid-in; the broker rebuilt and recreated. *A hesellsheshells pull
   request; the recreate is Andrew's.*
3. **The public site is a snapshot.** A `just art-pull REF` recipe fetches a pinned lakeFS
   commit through `fabulartor-ci` into a folder, `just art` builds it, and the static `dist/`
   is served on Telpher's server by a loopback caddy unit routed with Telpher's
   `just domain-add`. Nothing in the browser ever talks to the lake.
4. **Adding art for the site.** A small fabulartor server behind Authentik forward-auth
   (`just new-com … --authentik`) takes pictures from signed-in people and writes them through
   the `fabulartor` principal to an `upload-*` branch, merged after review. Who may add art is
   pawthentik's `web` row for `fabulartor` once that system is built; until then the
   Authentik `fabulartor-writers` group.
5. **A visitor's own pictures stay in their browser**, as now. The lake holds only the site's
   art.
