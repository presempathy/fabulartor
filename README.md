# fabulartor

Any art, alive. A page that takes pictures, any pictures, and makes them into six worlds to
wander through, with no goal. Vite, React and react-three-fiber. The paintings become rooms,
films, fluids and solid blocks; a layer of drip paint sits on the glass in front of them; and
every way of touching the page does its own thing.

Bring your own: drop pictures anywhere on the page, or press **your art**. They are made into
the art right there in the browser, kept in that browser, and sent nowhere. A site built from
this engine for one artist can turn that off, and give itself its own name
([below](#making-it-a-site-of-its-own)).

## Run it

Tools come from mise (`.mise.toml`, pinned in `mise.lock`); recipes from `just`.

```bash
mise install
just install     # bun install --frozen-lockfile
just dev         # http://127.0.0.1:3329/
just check       # typecheck, tests and production build
just security-check  # gitleaks, ast-grep, Trivy and the licence audit
```

CI runs both on every pull request, so the licence audit (`scripts/license-audit.sh`) runs
there as well as before a pull request. CONTRIBUTING.md is the licensing kit's shared text: where
it says the audit stays local until a workflow invokes it, here one does. The kit's own files
(listed in `docs/brief.md`, "The licensing kit's scripts are copies", `.trivy-license.yaml`
among them) change only through the kit's update, and a pull request that touches them merges
only on a PASS from a reviewer of another vendor.

`just build` writes the static site to `dist/`. It is built with relative paths, so it can be
served from any folder of any static server.

## Where the art comes from

The page settles which art to show before anything else loads (`src/art.ts`), taking the first
of these that has some:

1. **Pictures this visitor added** in the page: kept in the browser's IndexedDB until they
   press **forget yours**.
2. **The set built for the site** with `just art`, in `public/art/`.
3. **Pictures made up on the spot** (`src/generate.ts`): poured cells, drips, blooms, bands
   and a few ink drawings, so the page works before anyone has given it art. A site that
   turns `VITE_SITE_MADE_UP` off (below) skips this: with no art of its own, it says the art
   did not load.

The page footer says which it is: `art: yours`, the credit the set was built with, or
`art: made up`.

### Building the site's art

```bash
just art ~/pictures/some-artist --credit "Some Artist" --credit-url https://example.com/
```

Every picture under the folder is a colour piece, except those in a top-level `ink/` folder,
which are line drawings (the guides, the ink in the fluid, the lines way of seeing). With no
`ink/` folder, every colour piece also gives a line drawing of itself. What is see-through in
a picture counts as paper when its lines are taken. The build needs
ImageMagick 7 (`magick`) and is incremental: a full picture already made is used again when it
is as new as its source and was made the way one is made now (`--force` makes every one
again). It writes:

| Output | What it is |
|---|---|
| `public/art/set-*/full/` | One full picture per piece, at most 1400 pixels on its longest side, with metadata stripped. |
| `public/art/set-*/color-*.webp`, `ink-*.webp` | 256-pixel square tiles, eight to a row and up to eight rows to a file (a file has only the rows its tiles fill); the page stacks them into array textures. |
| `public/art/set-*/volume.webp` | Up to 64 of the most colourful pieces in order of hue: the slices of a 3D texture. |
| `public/art/index.json` | The index the page reads: each piece's aspect, five colours and mean colour, the credit, which `set-*` folder holds the files, and the recipe its full pictures were made by. |

Pieces are named by a hash of their path in the folder, so no file name reaches the site. A
set holds at most 256 colour and 256 ink pieces (the least a WebGL 2 array texture is promised
to hold), and a bigger folder is refused rather than cut short. Each run makes a new
`set-*` folder and switches to it by replacing `index.json` in one rename, so until the switch
a page sees the last set whole, and a run that fails leaves it as it was. Older sets are
deleted straight after the switch: a page that read the previous index and is still fetching
its files then can miss some, and gets the new set on a reload. One build at a time works on
`public/art/` (it holds `public/art/.lock`, with its process number, while it runs); a second
says so and stops. A lock left by a build that was killed is taken over once no process has
its number; if that number has gone to some other running process, builds stop until that
process ends or the lock is deleted by hand. A lock that is there and cannot be read stops the
build too, and stays until it is deleted by hand. A build whose lock is gone or another's when it comes to publish publishes nothing.
`public/art/` is not committed: the art belongs to whoever made it, not to this repository.

### Pictures a visitor adds

`src/ingest.ts` does in the browser what `scripts/art.mjs` does with ImageMagick: the same
full pictures, tiles, colours, line drawings and volume, made with a canvas and kept in
IndexedDB. Up to 128 pictures at a time; ones the browser cannot read (HEIC outside Safari,
for example) are skipped. Then the page reloads with them, because the worlds write the number
of pieces into their shaders when they load.

## Making it a site of its own

A site built from this engine says who it is when it is built. Each setting is a `VITE_SITE_*`
variable, taken from the environment or from a `.env` file beside this README, such as
`.env.production.local` (git ignores `.env` and every `.env.*` and `*.local` file, so one
site's settings never enter this repository); one
left unset or blank is fabulartor's own. `src/site.ts` reads them, and the build stops, naming
the variable, on a value the page cannot use.

| Variable | Unset | What it sets |
|---|---|---|
| `VITE_SITE_NAME` | `fabulartor` | The page's title, its name on the page and while it loads, and the link preview's title. At most 60 characters. |
| `VITE_SITE_TAGLINE` | `any art, alive` | The line under the name. At most 80 characters. |
| `VITE_SITE_DESCRIPTION` | `Any art, alive: pictures made into six worlds…` | The description search engines and link previews show. At most 300 characters. |
| `VITE_SITE_KEY` | `fabulartor` | What the site keeps in a visitor's browser is named by it: their number (`KEY.godel` in localStorage) and their own pictures (an IndexedDB database called `KEY`). 1 to 40 characters: lower-case letters a to z, digits, dots and dashes, starting with a letter or digit. A site that moves onto this engine keeps the key it had, so returning visitors keep their number. |
| `VITE_SITE_WORD` | `fabulous` | The word that, typed, writes the site's letters on the glass. 2 to 24 letters a to z, neither holding nor part of a word the page already knows (`zoom back camera`, `love`, `pollock`, `help`, `godel`), since typing one would set off the other. |
| `VITE_SITE_LETTERS` | `FAB` | What that word writes. At most 12 characters. |
| `VITE_SITE_YOUR_ART` | `on` | `off` takes away dropping pictures (a dropped file is refused, and the browser does not leave the page to open it), the **your art** button, the hint about dropping and the sheet's line about it, and shows the site's own art even in a browser that kept a visitor's pictures before. |
| `VITE_SITE_MADE_UP` | `on` | `off` never shows made-up pictures. When the request for the site's index (`public/art/index.json`) fails (any answer but a success, or no connection) or gets no answer within ten seconds, or the index is not JSON or lacks a colour piece or a drawing, the page says "The art did not load (this site's art is missing). Reload to try again." instead. When the index loads but a file it names does not, the page gives that load's own reason, as it does with the setting on (each file's download gives up after thirty seconds; the whole load, decoding included, after two minutes, with "the art took too long to load"). A visitor's own pictures, where `VITE_SITE_YOUR_ART` takes them, still come first. |

```bash
VITE_SITE_NAME="Harbour Prints" VITE_SITE_KEY=harbour-prints VITE_SITE_YOUR_ART=off \
  VITE_SITE_DESCRIPTION="Prints from the harbour, alive." just build
```

Unset, the description invites visitors to bring their own pictures, so a site that turns
`VITE_SITE_YOUR_ART` off gives its own.

The art itself is built as above, with `just art DIR --credit … --credit-url …` saying whose
it is.

### What the machine building a site adds

By default no frame washes out to white: nothing turns the frame to its negative when a visitor
has been idle a while, the bloom is capped, the pale's and the dark's light from a touch and
the eye's ring are softened, highlights roll off before they reach white, and the site's word
sets fire, earth, water and air rather than every element. The machine that builds a site can
put back the brighter page this engine had before, in a file of its own outside every
repository, named by the site's key (`VITE_SITE_KEY`, `fabulartor` unset):

```toml
# ~/.config/fabulartor/harbour-prints/config.toml
whiteouts = true   # unset or false: no frame washes out to white
```

`local.ts` reads it whenever Vite starts (under Bun, `bun --bun vite`): `just build` and
`just dev` do, and so does `bun run preview`, which serves what was built and changes nothing
in it. On a machine without the file all three get the default. A file that is not TOML, a key
other than `whiteouts`, or a value that is not `true` or `false` stops all three, naming the
file.

## The worlds

| Name | What it is | File |
|---|---|---|
| gallery | The hub. Escher's Print Gallery map run on the paintings: each holds the next, wound into one spiral. Now and then one of its pictures is the page itself. Touch a painting to dive into it. | `src/worlds/Gallery.tsx` |
| curved | A honeycomb of twelve-sided rooms in hyperbolic space, or on the 3-sphere, seen from inside along the space's own straight lines. A painting on every wall. | `src/worlds/Curved.tsx` |
| fold | Space folded by mirrors and turned inside out through a sphere, over and over: bubbles in bubbles, with no outside and no smallest scale. | `src/worlds/Fold.tsx` |
| fourth | Bodies with four directions (quaternion Julia sets), each shown as the slice that crosses our space. Turn the slice and they change. | `src/worlds/Fourth.tsx` |
| dip | A painting floats as a film; forms go down through it and come up wearing it, laid on the way a hydro dip lays. A knife shows their insides: the solid block. | `src/worlds/Dip.tsx` |
| pour | The painting as wet paint in a fluid simulation. Stir it; it finds its way back, into the next painting. | `src/worlds/Pour.tsx` |

Each file starts with what the world is and what each input does in it.

## What every sense does

| Sense | Effect |
|---|---|
| Move the pointer | Steers. Paints on the glass with the colour it is over. |
| Wheel, a pinch on a touch screen, arrow keys | Fly forward and back; shift is faster. In the fractal worlds speed is measured against the room there is, so you can fall into detail without end. A pinch on a trackpad, like Ctrl or Cmd with the wheel, zooms the page as it does any page, and over the buttons or the open sheet the wheel scrolls those and does not fly. |
| Tap | The colour touched is read back from the picture and taken as an element (fire, earth, water, air, the dark, the pale). Each spreads from the touch in its own way, on the glass and in the world, and sounds its own note. |
| Rest the pointer | An eye opens there and shows the place another way. |
| Press and hold on one spot | The eye opens all the way and you fall through it to another world. |
| Circle the pointer | Twists, rolls or winds whatever can turn. |
| Shake the pointer or the phone | Kaleidoscope, and a shift. |
| Letters | Each turns one of eight dials; every world wires the dials to different things. `y` stills them, `z` scrambles them. |
| Space, Enter | Shift dimension inside this world; go to another world. |
| Tab | Another way of seeing: painted, lines, heat. Shift+Tab reaches the buttons, and Tab then moves between them. |
| 1 to 6 | The six worlds. |
| Escape, or typing `zoom back camera` | Out to the gallery, where a picture of the world you left now hangs. |
| Microphone (the "listen" button) | Bass swells things, a held note tints the picture and lifts the guides, a sudden sound kicks. Sound is measured on the device and sent nowhere. |
| Tilt (phones) | Paint runs downhill; the view rolls. |
| The ink figures | Guides. Touch one: it says something, then opens a way. |
| Typing the site's word (`fabulous` unless it sets its own), `love`, `pollock`, `godel`, `help` | Things happen. |
| Dropping pictures on the page, or **your art** (unless the site turns them off) | They become the art. |
| Doing nothing | The ghost hands paint, the site steers itself, and after a minute it moves on. |

The number in the corner is the visitor's own: every input is a symbol, and the symbols are
folded into one integer the way Gödel numbered formulas (`src/godel.ts`). It seeds what is
shown, is kept in the browser's storage, and is never sent anywhere.

## Where things are

| File | What it holds |
|---|---|
| `src/art.ts`, `src/slots.ts` | Which art is shown, its textures, and the full pictures a world is showing. |
| `src/ingest.ts` | Pictures made into an art set in the browser, and the visitor's own set in IndexedDB. |
| `src/generate.ts` | The made-up pictures. |
| `src/state.ts` | Every per-frame number: the inputs as they stand, the clocks, the events. |
| `src/inputs.ts` | Turns pointer, keys, wheel, microphone and tilt into those numbers. |
| `src/Post.tsx` | The glass: paint, touch effects, the eye, the guides, feedback, bloom. |
| `src/light.ts` | How bright a frame may get, with whiteouts or without. |
| `src/paint.ts` | The drip painting. |
| `src/guides.ts` | The ink figures and what they say. |
| `src/fly.ts`, `src/probe.ts` | Flying, and asking a raymarched world how far things are. |
| `src/Director.tsx` | Which world is on, and the melt between them. |
| `src/Hud.tsx`, `src/sound.ts`, `src/godel.ts` | The words on the page, the sound, the number. |
| `src/site.ts` | The site's own settings (`VITE_SITE_*`), and filling them into `index.html`. |
| `local.ts` | What the machine building a site adds (`~/.config/fabulartor/KEY/config.toml`). |
| `scripts/art.mjs` | The art build. |
| `docs/brief.md` | What was asked for, and the decisions taken. |

## Not done

- The site's art in Telpher's lake (through hesellsheshells), uploads by signed-in people
  decided by pawthentik, and hosting on Telpher's server: planned in `docs/brief.md` (ask 2),
  not built.
- Not yet run on a real phone; the raymarched worlds are the ones to watch there. Checked
  against stand-ins, and not against a real device: asking for the tilt sensors and listening
  to those allowed, what counts as a tap, what the wheel and the Tab, Space and Enter keys do,
  the microphone's start and stop, and the sound's drone. What a tilt or a shake then does is
  not checked at all.
- `just test` covers the frame-rate watch, the site's settings (checked, and reaching what the
  page keeps, the word it knows, the art it falls back to and the built page), how bright a frame
  may get with whiteouts and without, the machine's own file, and the folder build (which
  pictures become which pieces, the cap, and a whole build, which needs ImageMagick 7 and says when it was skipped
  for want of it). The worlds themselves are one visual
  program with no automated check: they are looked at by hand in a browser, outside
  `just test`, with each of the three art sources (made up, built, a visitor's own). A pull
  request says which head was looked at and what was seen.

## License

Licensed under either of

- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE))
- MIT License ([LICENSE-MIT](LICENSE-MIT))

at your option. Contributions are accepted under both; see
[CONTRIBUTING.md](CONTRIBUTING.md). The fabulartor name and logo are not
licensed; see [TRADEMARKS.md](TRADEMARKS.md).
