# Plan: no made-up art where a site's own is missing, no whiteouts, and a clear mode

Written 2026-12-09, before any of it was built; the design record is `docs/brief.md`, Ask 4.
Line numbers are those of `main` at `dcf03c5c` (fabulartor #3, `feat/site-settings`, merged).

## What is asked

1. **`VITE_SITE_MADE_UP`** (`on` unless `off`). Off: a site whose own art is missing or slow
   shows that it did not load, never made-up paintings.
2. **No whiteouts by default, in either mode.** A site turns them back on with
   `whiteouts = true` in a local file, `~/.config/fabulartor/<project>/config.toml`.
3. **`VITE_SITE_MODE`** (`wild` unless `clear`). Clear: the art recognizable (traced, zoomed
   into, shown whole), surroundings as psychedelic but less confusing, and an autopilot that
   takes over when the visitor is idle. Wild is today's engine, less its whiteouts (step 2).

## Order of work

| Step | Branch | Tier | What |
|---|---|---|---|
| 1 | `feat/made-up-switch` | medium | `VITE_SITE_MADE_UP`. Small and separate, so it can land first. |
| 2 | `feat/whiteouts-off` | medium | No whiteouts by default in both modes, and the local file that turns them back on. Before clear mode, so a site loses its whiteouts without waiting for it. |
| 3 | `feat/clear-mode` (the lane `~/code/branch/fabulartor/clear-mode/main`) | medium, likely high | `VITE_SITE_MODE`, built in two commits: 3a seeing the art, 3b the autopilot. One pull request, or two if the diff passes about 1,500 lines. |

Each step: write the failing tests first; then the code; then the mutation check (revert each
use of the setting and watch a test fail); then `just check` and `just security-check`; then
look in a browser; then the review (below).

## Step 1: `VITE_SITE_MADE_UP`

- `src/site.ts`: `madeUp: boolean`, read like `YOUR_ART` (`on` or `off`, default `on`).
- `src/art.ts:58`: the set is `(yours) ?? built() ?? generated()`. With made-up off, the last
  link becomes a placeholder set instead of `generated()`: the worlds read the index when they
  load (`src/worlds/Dip.tsx:43` reads `ART.volume.depth`), so a one-piece blank index is still
  needed for them to load. `ArtFrom` (`src/ingest.ts:23`) gains `"missing"`.
- `src/App.tsx:31` already has `fail()`, which sets `failed`. It calls it at start when
  `ART_FROM === "missing"`, so the Hud shows its veil: "The art did not load (…). Reload to try
  again." (`src/Hud.tsx:221`). The "art: made up" label (`src/Hud.tsx:151`) is never shown then.
- Tests (`test/site.test.ts`, `test/site-uses.test.ts` and `test/site-child.ts`): the default is on, and
  a bad value throws naming the variable; in the child, a `fetch` that answers 404 gives
  `from: "missing"` with made-up off and `"generated"` with it on.
- README settings table row (the `docs/brief.md` decision row is already written).
- Seen in a browser: `VITE_SITE_MADE_UP=off` with no `public/art` shows the failure veil.

## Step 2: no whiteouts by default (both modes)

Where a frame washes out today (found 2026-12-09):

| Where | What |
|---|---|
| `src/Post.tsx:388` | **The bored invert.** Once a visitor has been idle long enough (`S.bored > 0.9`, which rises from about 14 s idle, `src/inputs.ts:411`), the whole frame pulses towards its negative; a dark frame turns white. This is the main whiteout; in clear mode the autopilot (3b) takes over long before it. |
| `src/Post.tsx:389` | Bloom: `0.5 + pulse·0.9 + bass·1.2 + melt·0.8 + el[5]·0.8`, up to about 4.2. |
| `src/Post.tsx:148` | The pale element floods light from the touch: `col += uEl[5]·exp(-tr·2.2)·0.4`. |
| `src/Post.tsx:146-147` | The dark element's negative around the touch. |
| `src/Post.tsx:108` | The eye's ring, ×1.6. |
| `src/Director.tsx:32` | `answerWord()`: the site's word sets every element at once (`S.el.fill(1)`), pale and dark together. |

What changes by default, in both modes (`whiteouts = true` puts back today's numbers exactly):

- No bored invert.
- Bloom capped (about 0.9), pale flood scaled to about a third, the negative and the eye ring
  softened, and the site's word lifts the palette, not every element at once.
- A shoulder in the trip pass, so no channel clips to flat white: above a knee of about 0.8,
  highlights roll off (`c / (1 + max(c - knee, 0))`).
- Put the numbers in one pure function (for example `light(state, whiteouts)` in a new
  `src/light.ts`) that `Post.tsx` calls, so they can be tested without WebGL.

The local file (Andrew, 2026-12-09):

```toml
# ~/.config/fabulartor/<project>/config.toml
whiteouts = true   # unset or false: no whiteouts
```

- `vite.config.ts` reads it when the site is built; no file means no whiteouts. It is local,
  so a build on a machine without the file gets the default.
- A malformed file, an unknown key or a value that is not `true` or `false` stops the build,
  naming the file, as a bad `VITE_SITE_*` setting does.
- Parsing: `Bun.TOML.parse`, with no new dependency. It exists only under Bun, and `bun run
  build` runs Vite under Node (its `#!/usr/bin/env node`), so `build` becomes `bun --bun vite
  build`; the tests already run Vite's JS API under Bun. If Vite fails under Bun, a small TOML
  package is the fallback, and it needs Andrew's yes.
- Settled with Andrew when this step started (2026-12-10): `<project>` is the site's key
  (`VITE_SITE_KEY`, `fabulartor` when unset), and the folder is spelled like the engine,
  `fabulartor`, not `fabulator` as first typed.
- Tests: in a child build with `HOME` set to a scratch folder, no file gives whiteouts off,
  `whiteouts = true` gives them on, and `whiteouts = "yes"` stops the build naming the file.

Measuring it: a scripted browser run (Chrome DevTools) of a build with no visitor input for 3
minutes, plus scripted taps on pale spots, takes a screenshot every 2 s. For each,
`magick shot.png -colorspace gray -threshold 92% -format '%[fx:mean]' info:` is the share of
near-white pixels; a frame over 0.5 is a whiteout. **Done when** a default build has none in
either mode, and a wild build with `whiteouts = true` still has its invert.

## Step 3a: seeing the art

- A new world, `look` (`src/worlds/Look.tsx`), is the hub in clear mode in place of the gallery
  (which stays reachable). It shows the current piece flat, whole and undistorted, from its full
  picture (`src/slots.ts` `Slot`), with the surroundings made psychedelic from the piece's own
  palette and the 3D texture, outside the piece's frame.
- **Contour trace:** in the shader, the edges of the piece (Sobel on its texture) glow in the
  palette's colours, revealed by a front that travels across the piece and leaves the lines
  drawn for a while, so the trace follows the art's own shapes.
- **Zoom:** a slow move from the whole piece into its salient spots and back (spots from 3b's
  sampler), never cropping the piece out of view.
- **Less confusing in clear mode:** the trip pass's warps stay outside the piece, or at about a
  third over it; fewer guides at once; the drip paint fainter over the piece; hops between
  worlds slower.
- Tests: the pure helpers (salient spots from a pixel array; a zoom path that keeps the piece in
  frame), and that the mode puts `look` first in `WORLDS` (`src/Director.tsx:21`,
  `src/state.ts:9`).

## Step 3b: the autopilot (clear mode only)

- `src/autopilot.ts`, ticked once per frame. Once the visitor has been idle for about 6 s
  (`S.idle`, reset by any input at `src/inputs.ts:39`), it runs beats of 4 to 8 s each:
  1. in `look`: zoom into a salient spot, then run a contour trace;
  2. **touch the most colourful spot**: move a virtual pointer over 6 to 10 candidate points,
     one per frame. The existing pixel read under the pointer (`src/Post.tsx:282`, which sets
     `S.hover`) reports each colour, so this works in every world without a map per world. Then
     tap the most saturated candidate the way `src/inputs.ts` emits a tap;
  3. **pick the world that suits the piece**: the element of its palette (`elementOf`,
     `src/state.ts:200`) chooses the world, then back to `look` after a dwell.
- In clear mode it replaces the random 70 s hop (`src/Director.tsx:114-116`) and calms the
  ghost hands (`src/paint.ts:274`). The flight's own steering (`src/fly.ts:28`) aims at the
  autopilot's target.
- The visitor's first move hands control back at once.
- Tests with a fake clock: nothing before 6 s idle; it stops on input; beats come in order; the
  most saturated candidate wins; the table from element to world.
  (Built as the candidate with the most chroma, its strongest channel less its weakest: the
  reading and its reason are in `docs/brief.md`, and the test says chroma.)
- **Done when** a recorded 2 minutes of idling in a clear build shows zooms, traces and taps
  with no whiteouts, and a wild build of the same commit idles as before (ghost hands, hops).

## Open, to ask when step 3 lands

- A site that publishes both modes (one at its root, one in a folder) may want a link from
  each to the other: a further `VITE_SITE_*` setting, not part of this plan until Andrew says.

## Documentation, with each step

The README's settings table (`VITE_SITE_MODE`, `VITE_SITE_MADE_UP`) and its senses table, saying
what differs in clear mode; `docs/brief.md`'s decision rows; the "Not done" list.

## Review and landing

- Queue the review: `python3 ~/.agents/skills/review-scout/scripts/request.py add --repo
  telpher/fabulartor --pr N --by claude --to cursor --kind review --priority 6 --note "…"`.
- Run it: `grok_review.py bundle --repo telpher/fabulartor --pr N --checkout LANE --base BASE
  --head HEAD --context .gitignore README.md package.json`, then `prompts --kind mixed` (after a
  HOLD: `--prior FILE --answers FILE`), then `run --parallel 2`, all in
  `~/.agents/skills/grok-review/scripts`, then wait with
  `python3 ~/.agents/skills/await/scripts/await.py wait 'review:telpher/fabulartor#N' --timeout 7200`.
- Lessons from #3:
  - `--prior` must be only the HOLD comment's "Cursor, concluding review" section; the whole
    comment numbers its header and `<details>` as findings.
  - Answer every finding on the PR, with the mutation run as evidence.
  - Run `grok_review.py` without `python3 -I`; it imports modules beside itself.
  - In a jj lane, run `jj new` after every push. Otherwise the next edit rewrites the pushed
    commit, and a reviewed commit must not be rewritten.
- Merge: a PASS on the current head and base, CI green, and Andrew's pick of "Merge fabulartor
  BRANCH (#N)". Squash, with the PR description as the message, from a file under
  `/tmp/claude-502/…/body.md`.
