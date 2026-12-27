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

## A finished site for one artist

```bash
just site ~/pictures/some-artist --name "Some Artist" --link https://example.com/
```

One folder of pictures and a name become a whole site that shows that artist's art and no
other: [clear mode](#two-modes) at its root, wild mode in `wild/`, each linking to the other.
It writes these under `sites/` (git ignores it; `--out DIR` puts them elsewhere):

| Output | What it is |
|---|---|
| `sites/some-artist/some-artist.html` | The whole site in one page, both modes and the art, to look at by double-clicking it: no server and no internet. |
| `sites/some-artist/` | That page, and `site/`, the folder to put on any static host, with a `READ ME.txt` for the artist that says how, and the engine's licence. The licences of [the libraries in it](#license) are inside `site/`. |
| `sites/some-artist.zip` | The same, to send to them. |

The folder is read as `just art` reads it ([above](#building-the-sites-art)), an `ink/` folder
included, and everything else comes from the name unless an option says otherwise:

| Option | Unset | The setting it gives ([below](#making-it-a-site-of-its-own)) |
|---|---|---|
| `--name` | (needed) | `VITE_SITE_NAME`, and the credit in the footer. |
| `--link` | no link | Where the credit goes: the artist's own page, an `http(s)` address. |
| `--tagline` | `art, alive` | `VITE_SITE_TAGLINE` |
| `--description` | `Some Artist: art, alive, with no goal at all.` | `VITE_SITE_DESCRIPTION` |
| `--key` | the name in lower case, with dashes: `some-artist` | `VITE_SITE_KEY`, and what the folder and the zip are called. A name with no letter a to z or digit in it needs one. |
| `--word` | the name's first 24 letters a to z, or `fabulous` where the page cannot take those | `VITE_SITE_WORD`. It writes the name on the glass, or its initials when the name is over 12 characters. |

Visitors' own pictures and made-up ones are both off. The build uses a scratch copy of the
engine, so it neither reads nor changes this checkout's `public/art/` or `.env` files. Running
it again for the same key makes the site anew and replaces the last one; a run that fails
leaves that one as it was. It needs ImageMagick 7 and `zip`.

### An artist's packet

An artist can answer for themselves. A packet is the same folder with an `artist.json` in it, or a
`.zip` of that folder (which needs `unzip`), and nothing else has to be typed:

```bash
just site ~/Downloads/some-artist.zip
```

```json
{
  "fabulartor": 1,
  "name": "Some Artist",
  "link": "https://example.com/",
  "permission": { "words": "The work is mine and may be shown.", "date": "2026-12-23" }
}
```

`fabulartor` (the packet's version), `name` and `permission` are needed; `link`, `tagline`,
`description`, `word` and `key` may be there too, each standing for the option of that name. An
option given on the command line beats the packet's answer.

A picture that shows more than the work, such as a photo of a painting on a wall, can say where the
work is in it:

```json
"corners": { "004.jpg": [[0.12, 0.08], [0.91, 0.11], [0.89, 0.94], [0.10, 0.90]] }
```

Those are the work's top left, top right, bottom right and bottom left, each as a fraction of the
picture's width and height the right way up, and the piece is that part alone, straightened.
Listing the last one first turns the piece a quarter clockwise. The picture itself is never changed,
so a bad crop is put right here, with no need of the artist. Corners that cross or fold in, name no
picture in the packet, or leave less than 64 pixels on a side are refused, naming the picture.

A packet comes from somebody else, so it is looked through before any of it is used. It is refused,
naming the file, when it holds a link, a file with a picture's name that is no picture, two files
of the same name, or a name that leads out of it; and refused when it needs a password or holds
more than 600 files or more than 4 GiB. Each refusal says what to do.
A folder with no `artist.json` is your own, and is used as it is. Keep the packet: it is the only
record of the artist's permission.

### The form an artist fills in

It is at <https://fabulartor.telpher.stream>, open to anybody. To make the page yourself:

```bash
just form
```

This writes `dist-form/index.html`: one page, which opens by double-clicking and is the one file to
put online. The artist adds pictures, marks the line drawings, crops a photo to the work in it by
dragging its four corners, leaves out what they like, sees them move, types a name and saves a packet, which `just site` takes with nothing else typed. The rules
are the build's own (`src/packet.ts`, `scripts/site-plan.mjs`), so nothing the form accepts is
refused later.

Nothing leaves the browser until the artist sends the file. The draft is kept in that browser
(IndexedDB), within what it allows: a private window keeps nothing, and Safari clears a site's
storage after a week without a visit. The pictures go in as they are, numbered in the order shown,
under no name of the artist's own; a photo keeps the place it was taken, if it holds one, and what
was cropped away. The
preview is the engine in clear mode, with at most 24 of the pictures. A picture the browser cannot
show, such as a HEIC outside Safari, is still in the packet, and cannot be cropped there.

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
| `VITE_SITE_MODE` | `wild` | `clear` builds the site for seeing its art as it is: a seventh world that hangs one piece whole, a calmer glass over it, and an autopilot that shows the art when the visitor stops ([two modes](#two-modes)). |
| `VITE_SITE_OTHER` | none | Where the same art is in the other mode, for a site that builds both: a path from this page (`wild/` from a clear build at the root, `../` back from a wild one under it) or an `http(s)` address, never one starting `//`. The page then shows a link named after that mode (**wild** or **clear**) at the end of its buttons. A value that is not such a link, or is over 200 characters, stops the build. |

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

### Two modes

`VITE_SITE_MODE` is `wild` unless a site says `clear`. Wild is the engine as the rest of this
README describes it. A clear site is the same engine made for seeing the art as it is:

| | Wild | Clear |
|---|---|---|
| Worlds | The six. | A seventh comes first and is the hub: **look**. The six are all there, on keys 2 to 7. |
| Where a visit begins | The gallery on a first visit; after that a world picked by the hour and the visit's number. | The look, every visit. |
| Left alone | The ghost hands paint, the site steers itself, grows stranger the longer it waits, and after a minute or so moves to another world. | An autopilot shows the art. The site does not grow stranger, and the ghost hands paint about a third as much. |
| Between worlds | One melts into the next in 2.8 seconds. | 4.6 seconds. |
| Guides out at once | Three, two on a phone. | Two, one on a phone. |

**The look** (`src/worlds/Look.tsx`) hangs one piece flat, whole and in its own shape, with
rings in the piece's colours round it. The wheel, a pinch on a touch screen or the up and down
arrows go into the piece and back out, up to four times closer, and the frame never shows
anything but the piece; while in, the pointer moves what shows. A touch on the piece lights its
own contours, spreading from the touch. A touch beside it hangs the next piece, and so does a
shift of dimension (Space, the shift button, a shake): at the look that is what a shift is. Over
the hung piece the glass bends nothing, and its paint, its drift of the colours apart, its bleed
of the frame before and what a touch leaves are a third as strong. That holds while the look is
at rest. As one world melts into the next the glass is its whole self over the piece too, and
for the moment a shift of dimension jolts it, its bending comes back to seven tenths there at
the jolt's height and the rest to four fifths, less as the jolt fades. The eye follows the same
glass: where the pointer rests on the piece it opens as it does in the gallery and shows the
piece's edges as ink, and the whole eye, ink, lid and ring, is a third as strong at rest, whole
while worlds melt and four fifths at a jolt's height, so the art stays readable through it. The
whole eye takes the strength of where it opened: one that opens beside the piece stays whole
where it overhangs it, with no seam.

**The autopilot** (`src/autopilot.ts`) begins once the visitor has done nothing for 6 seconds
and stops at their first move, leaving what shows as it stands: a piece gone into stays where it
is until the pointer moves. A move, a press (on the page's own buttons too), a key and a turn of
the wheel are the visitor doing something; reading the sheet is not, but while the sheet is open
the autopilot does not begin, and opening it stops the autopilot as a move does. Each thing the autopilot
does is given 4 to 8 seconds. At the look it goes into one of the piece's striking spots (the
most colourful and contrasting parts of its tile, kept apart from each other on the piece),
traces the contours from there, draws back, touches the most colourful of eight places it tries
on the piece, and goes to the world the piece's first colour leads to, by the gallery's doors:
fire the fold, earth the dip, water the pour, air the curved, the dark and the pale the fourth.
There it waits 6 seconds, touches twice, each time the most colourful of eight places on the
window, the flight turning toward the touch, and comes back to the look, which hangs another
piece each time it is come to; that piece is seen whole for 6 seconds before the autopilot goes
into it. The most colourful place is the one with the most chroma: its strongest channel less
its weakest. To find it the autopilot asks the glass about the eight places one after another,
which takes a few frames, or up to half a second a place where the glass is slow to answer; a
place never answered loses, and if none is, the first is touched. Its touches are not the
visitor's: they add nothing to the visitor's number, do not count as a sign of life, and beside
the piece do not hang another.

Whiteouts are off in both modes unless the machine building the site turns them on (above).

## The worlds

A clear site has the look first ([two modes](#two-modes)); these are the six every site has.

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
| Space, Enter | Shift dimension inside this world (at the look, a shift hangs the next piece); go to another world. |
| Tab | Another way of seeing: painted, lines, heat. Shift+Tab reaches the buttons, and Tab then moves between them. |
| 1 to 6, or 1 to 7 on a clear site | A world by its number. On a wild site 1 to 6 are the six worlds; on a clear site 1 is the look and 2 to 7 are the six. |
| Escape, or typing `zoom back camera` | Out to the gallery, where a picture of the world you left now hangs. |
| Microphone (the "listen" button) | Bass swells things, a held note tints the picture and lifts the guides, a sudden sound kicks. Sound is measured on the device and sent nowhere. |
| Tilt (phones) | Paint runs downhill; the view rolls. |
| The ink figures | Guides. Touch one: it says something, then opens a way. |
| Typing the site's word (`fabulous` unless it sets its own), `love`, `pollock`, `godel`, `help` | Things happen. |
| Dropping pictures on the page, or **your art** (unless the site turns them off) | They become the art. |
| Doing nothing | The ghost hands paint, the site steers itself, and after a minute it moves on. A clear site shows the art instead ([two modes](#two-modes)). |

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
| `src/manner.ts` | Where the two modes differ, in one table. |
| `src/autopilot.ts`, `src/look.ts` | A clear site's autopilot, and the look world's arithmetic: where a piece hangs, what shows at a zoom, a piece's striking spots. |
| `src/Hud.tsx`, `src/sound.ts`, `src/godel.ts` | The words on the page, the sound, the number. |
| `src/site.ts` | The site's own settings (`VITE_SITE_*`), and filling them into `index.html`. |
| `local.ts` | What the machine building a site adds (`~/.config/fabulartor/KEY/config.toml`). |
| `scripts/art.mjs` | The art build. |
| `scripts/site.mjs`, `scripts/site-plan.mjs` | One artist's finished site, and what their name alone settles about it. |
| `scripts/one-file.mjs` | That site as one page that opens by double-clicking. |
| `scripts/notices.mjs` | The licences of the libraries in a page, written beside it by every build. |
| `scripts/packet.mjs`, `src/packet.ts` | Reading an artist's packet, and the rules for what it may hold. |
| `scripts/form.mjs`, `src/form/` | The form an artist fills in, as one page: `plan.ts` decides what is wrong and what is in the packet, `zip.ts` writes it, `keep.ts` keeps the draft, `preview.ts` shows it moving, `Crop.tsx` is where a picture is cropped. |
| `src/flatten.ts` | Four corners in a photo to a flat piece: what the form shows, and the rules and the size `scripts/packet.mjs` goes by when it has ImageMagick do it. |
| `docs/brief.md` | What was asked for, and the decisions taken. |

## Not done

- The site's art in Telpher's lake (through hesellsheshells), uploads by signed-in people
  decided by pawthentik, and hosting on Telpher's server: planned in `docs/brief.md` (ask 2),
  not built.
- The form an artist fills in has been used on a Mac only, in Chrome, Firefox and WebKit (Safari's
  engine, on its own, in a window the size of an iPhone's): not in Safari itself, on a phone, or
  with a screen reader. Upload from it is planned in `docs/onboarding/`, not built. The copy online
  is put there by hand, so a change here is not in it until that is done again.
- The shape of a cropped piece comes from the lengths of its edges in the photo, so one taken from far
  to one side comes out a little too narrow.
- A clear site finds a piece's striking spots in its tile, the middle of the piece cut square:
  the far ends of a wide or a tall piece are never gone into by the autopilot (the visitor's
  pointer reaches them).
- Not yet run on a real phone; the raymarched worlds are the ones to watch there. Checked
  against stand-ins, and not against a real device: asking for the tilt sensors and listening
  to those allowed, what counts as a tap, what the wheel and the Tab, Space and Enter keys do,
  the microphone's start and stop, and the sound's drone. What a tilt or a shake then does is
  not checked at all.
- `just test` covers the frame-rate watch, the site's settings (checked, and reaching what the page
  keeps, the word it knows, the art it falls back to and the built page), how bright a frame may get
  with whiteouts and without, the machine's own file, and the folder build (which pictures become
  which pieces, the cap, and a whole build, which needs ImageMagick 7 and says when it was skipped
  for want of it), one artist's finished site (what a name gives, its one page as a browser reads
  it, and a whole build, which needs `zip` too), the artist's form (what it says is wrong, the
  packet it saves read back, the draft, that a crop it shows is the one the build makes, and the
  built page, but nothing of how it looks or is worked), and the mode: which worlds there are, how
  each mode carries itself, the look's arithmetic, and the autopilot run against a made-up clock and
  a made-up glass, with where the glass reads a colour and which answers it keeps. The look's
  picture, the calmer glass over its piece and the melt between worlds have no automated check
  either. The worlds themselves are one visual program with no automated check: they are looked at
  by hand in a browser, outside `just test`, with each of the three art sources (made up, built, a
  visitor's own). A pull request says which head was looked at and what was seen.

## License

Licensed under either of

- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE))
- MIT License ([LICENSE-MIT](LICENSE-MIT))

at your option. Contributions are accepted under both; see
[CONTRIBUTING.md](CONTRIBUTING.md). The fabulartor name and logo are not
licensed; see [TRADEMARKS.md](TRADEMARKS.md).

The libraries a page is built with ask for their licences to go with it. Every build writes them to
`licenses.txt` beside the page, to be put online with it, and a page that is one file (`just form`, and
`just site`'s `KEY.html`) has them in its source. A library on Vite's list of them with no licence text
stops the build, until `scripts/notices.mjs` has the text for that version of it.
