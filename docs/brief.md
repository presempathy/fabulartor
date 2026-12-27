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
  drawing of itself. A folder with no pictures is refused ("no pictures here"), and so is one
  with only line drawings ("only line drawings (ink/): a set needs at least one colour picture
  outside ink/"). Crops are made before the pictures go in.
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

### Whose identities (2026-12-11)

"make sure the identities are tied to pawthentik profiles" (Andrew, quoted as typed, of the
artist and admin accounts that would add a site's art and decide what stays).

So when step 4 is built, a person who signs in to add art, or to accept or remove it, is a
person pawthentik knows, and what that person may do is what pawthentik answers for them: the
server asks on each request and refuses when it gets no answer. fabulartor keeps no accounts,
roles or passwords of its own, and no broker principal stands for a person: the two in step 2
stay the server's and the build's.

Two things this leaves to settle before step 4 is built, neither decided here:

- Which of pawthentik's rights make an artist and which an admin.
- Whether step 4's stand-in, the Authentik `fabulartor-writers` group, may still be used until
  pawthentik's `web` system is built. As written, it lets people in by a group pawthentik does
  not hold.

## Ask 3: a site of its own (2026-12-09)

1. "ok ya make sure fabulator has all the stuff we would want cause gonna change this" (quoted
   as typed). The single-artist site this engine was copied from is to be rebuilt on it, so
   fabulartor has to be able to be that site.

That site's code at the commit it runs was compared with this repository, file by file.
Everything it does is here, hardened by the reviews, except what made it that site, which this
repository had written in as fabulartor's: its name and the words about it, the name a
visitor's number is kept under (moving the site would have started every returning visitor's
number over), and the word that writes its name on the glass. It also had no way for a visitor
to bring their own pictures.

| Question | Decision | What it means here |
|---|---|---|
| Visitors' own pictures on a single-artist site | **A setting, on unless turned off** (Andrew, 2026-12-09) | `VITE_SITE_YOUR_ART=off` takes away the drop (a dropped file is refused, so the browser does not leave the page to open it), the button, their hint and their line in the sheet, and `src/art.ts` skips a set a browser kept before. |
| How a site says who it is | **Variables read when it is built** | `VITE_SITE_*`, read by `src/site.ts`: Vite already takes them from the environment and from `.env` files, so there is no new file format and no new dependency. `vite.config.ts` checks them, so a bad one stops the build, and fills `index.html` from them, escaped. `.env`, `.env.*` and `*.local` files are ignored, so a site keeps its own settings out of this repository. |
| Where a visitor's things are kept | **Under the site's key** | `KEY.godel` and an IndexedDB database `KEY`; a site that moves here keeps its old key and its visitors keep their numbers. Unset, both names are what they were. |
| The link preview's description | **The page's description** | `og:description` was a shorter line of its own; it now takes `VITE_SITE_DESCRIPTION`, so a site writes one description, not two. |
| A site's choice of pictures | **Still no manifest** | Which pictures, how each photograph is cropped to the work, and which are left out are settled before `just art`, by the site, as "No manifest" above says. |

## Ask 4: a clear mode (2026-12-09)

Andrew's idea, for the single-artist site built on this engine (paraphrased here, since this
repository names no artist): keep the wild version as it is, and give the artist a second one
that traces and zooms into the art so it is recognizable, in surroundings just as psychedelic
but less confusing, where the art can be seen; stop the whiteouts, and in their place have a
smart autopilot that goes for the most interesting interactions.

A review note Andrew passed on the same day added one more: a site moved onto this engine
shows made-up paintings, labelled "art: made up", when its own art is missing or slow to
answer, where the site it came from said the paintings did not load.

| Question | Decision | What it means here |
|---|---|---|
| Where the clearer abilities go | **fabulartor, as a mode** (Andrew, 2026-12-09) | `VITE_SITE_MODE=clear`; unset or `wild` keeps everything as it is today but the whiteouts (below). |
| When the autopilot drives | **When the visitor is idle** (Andrew, 2026-12-09) | It stages the most interesting things itself once the visitor stops, and gives way at their first move. |
| Whiteouts | **Off by default, in both modes** (Andrew, 2026-12-09) | No frame washes out to white. A site turns them back on in a local file, `~/.config/fabulartor/<project>/config.toml`, `<project>` being the site's key (`VITE_SITE_KEY`); both the key and the folder's spelling, like the engine's rather than `fabulator` as he first typed it, were Andrew's picks on 2026-12-10. This row first said "capped in clear mode" and credited Andrew, though the option he had picked said "capped everywhere"; asked, he said "dont whitout by default in either" and "setting for the project locally in a toml file in ~/.config/fabulator/<project>/config.toml configures whiteouts" (quoted as typed). |
| Made-up art on a site with its own | **A setting, on unless turned off** (Andrew, 2026-12-09) | `VITE_SITE_MADE_UP=off`: a site whose own art is missing shows that it did not load, not invented paintings. |

`docs/plan-clear-mode.md` is the plan for building these, written before any of it was.

Taken while clear mode was built (2026-12-11), where Andrew's words left a choice: readings by
the agent that built it. Andrew settled them on 2026-12-13: the first seven confirmed as
written, the last two changed (marked), so each row is now his decision:

| Question | Decision | Where it is |
|---|---|---|
| Where a clear visit begins | **Confirmed.** The look, every visit: the art seen as it is comes first, not a world picked by the hour. | `homes` in `src/manner.ts` |
| Whether a clear site grows stranger when left alone | **Confirmed.** No. The autopilot takes the place of boredom: no kaleidoscope, hue swing or added feedback from idleness. | `bores` in `src/manner.ts` |
| What "gives way at their first move" leaves behind | **Confirmed.** What shows stays as it stands: a piece gone into stays gone into, and the pointer moves it again. | `letGo` in `src/autopilot.ts` |
| Where `zoom back camera` and Escape go on a clear site | **Confirmed.** Still the gallery, where the picture of the world left hangs. | `src/Director.tsx` |
| How much less the ghost hands paint on a clear site | **Confirmed.** About a third as much; a loud room stirs them as before. | `ghosts` in `src/manner.ts` |
| Which place is "the most colourful" | **Confirmed.** The one with the most chroma (its strongest channel less its weakest), where the plan said the most saturated: a nearly black pure hue is wholly saturated and hardly a colour on a screen. | `mostColourful` in `src/autopilot.ts` |
| What the autopilot touches where the glass cannot say what colour is where | **Confirmed.** The first place it tried, with the colour last read, as a visitor's own touch takes it in such a browser: the touch still shows. | `choose` in `src/autopilot.ts` |
| Whether reading the sheet is the visitor doing something | No. A move, a press (on the page's own buttons too), a key and the wheel are. **Changed:** but an open sheet holds the autopilot: it does not begin behind the sheet, and the sheet opening gives everything back as a move does. Asked, Andrew picked "Sheet holds autopilot" over keeping it as built. | `touch` in `src/inputs.ts`; `reading` in `src/autopilot.ts` |
| Whether the eye opens over the hung piece | Yes, as it does in the gallery: where the pointer rests an eye opens and shows the piece's edges as ink. (The curved, fold and fourth worlds fill the eye themselves, with another way of seeing; the look does not.) **Changed:** it was at full strength; the calmer glass now keeps a third of the eye too, its ink, its lid and its ring, with its paint, drift, bleed and touch; like the rest of that glass the eye is whole while worlds melt and four fifths at a jolt's height (`eyeKeep` in `src/look.ts`). Asked, Andrew picked "Calm it to a third" over full strength or no eye. | `SEES_ITSELF` and the eye in `src/Post.tsx` |

## Ask 5: a finished site for each artist (2026-12-22)

1. "give a auto output to individual artists too to use this with just their art easily" (quoted
   as typed)
2. "should behave same etc" (quoted as typed), read as: the same as the single-artist site
   already live on this engine.
3. "no ports grr" (2026-12-23, quoted as typed), on being given a port address to look at a site,
   and "yes" (2026-12-24), answering the agent's question whether to make `just site` give a page
   that opens with a double-click instead. Built: the whole site in one page, `KEY.html`
   (`scripts/one-file.mjs`), beside the folder to put online and in the zip. Each mode is built once
   more for it, with links that work inside one file, and the engine is not changed. Not taken:
   making `site/index.html` itself open that way, which would have every visitor's page carry its
   art as text, a third larger.

Readings by the agent that built it. Andrew confirmed the first on 2026-12-22 (asked whether
whoever has this repository runs the command and sends the artist the zip: "yes"); the others
are not yet confirmed:

| Question | Reading | Where it is |
|---|---|---|
| What the "auto output" is | **Confirmed.** One command, run by whoever has this repository, `just site DIR --name "Artist"`, that writes a finished site and a zip of it to send. Not taken: a button in the page that saves a visitor's pictures as a site, which would need no tools at all but needs the site's settings, now fixed when it is built, to be read when the page loads. | `scripts/site.mjs` |
| What "just their art" means | Visitors' pictures off, made-up pictures off, the artist credited. | `scripts/site-plan.mjs` |
| What "behave same" means | Both modes, clear at the root and wild in `wild/`, each linking to the other, from the same engine with nothing changed in it. | `scripts/site.mjs` |
| Where the site goes online | Left to the artist: the output is plain files for any static host. | the output's `READ ME.txt` |

## Ask 6: bringing an artist on (2026-12-23)

1. "ok so like what next for this to make generally good onboarding forms etc?" (quoted as typed),
   read as: what an artist goes through to get a site from this engine.
2. "make plansfor all that in markdown durable and do a pr" (quoted as typed), of the four steps
   the agent then proposed.

`docs/onboarding/` holds the plans, written before any of it was built: a packet `just site` takes,
a form that makes one in the browser, cropping in the form, and upload by signed-in artists.
Andrew asked for the plans, not yet for the building.

3. "merge #16" (2026-12-24, quoted as typed), answering the agent's question whether to merge the
   plans and start building the packet.
4. "yes" (2026-12-24, quoted as typed), answering the agent's question whether to make `just site`
   open with a double-click (Ask 5, item 3) and then start on the form. So the first two steps are
   built. Putting the form online, cropping and upload are not asked for yet.
5. "yes" (2026-12-24, quoted as typed), having been given the built form to look at, answering the
   agent's question whether the words an artist ticks are right as they stand and whether to add
   `fflate`.
6. "ok do all those" (2026-12-26, quoted as typed), on being given what could come next, in order:
   the licences of the libraries inside the form and the built sites, more time for a kept draft to
   load on a slow phone, the form online, and cropping then upload. The agent had asked only about
   the first two, and those are what this settles. That it means the others too is the agent's
   reading, said to Andrew: the form's address was still his to decide (item 7), and what
   `docs/onboarding/4-upload.md` leaves to Andrew still is.
7. "yes" (2026-12-26, quoted as typed), answering the agent's question whether to put the form online
   at `fabulartor.telpher.stream`, open to anybody, once cropping was merged. It is there since that
   day. Upload is not started: what it waits for does not exist yet.

Readings by the agent that wrote them, none confirmed yet. What Andrew has to decide is listed in
`docs/onboarding/README.md`:

| Question | Reading | Not taken |
|---|---|---|
| Whose onboarding | An artist's, onto a site of their own from this engine. | A form kit for every project: the common parts come out when a second project needs them. |
| What the form gives back | A file the artist sends, which `just site` takes as it is. No server until step 4. | Starting with the server: it waits on pawthentik's `web` system, which is designed and not built. |
| What it asks | Pictures, a name, a link, and one tick for permission. The rest comes from the name, as `just site` already does. | A question for each setting. |
| Where choices and crops are kept | In the packet, applied before `just art`, which still takes no manifest. | A manifest `just art` reads. |
