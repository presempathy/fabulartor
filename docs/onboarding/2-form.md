# Step 2: the form

Branch `feat/artist-form`. Tier: medium. Needs [step 1](1-packet.md), whose rules it uses.
[The overview](README.md) has the order and the shared rules.

**When it is done:** an artist opens a page, adds pictures, sees them move, types a name, and saves
a packet that `just site` takes as it is.

**Built 2026-12-24,** and [put online](#putting-it-online) on 2026-12-26. The README's "The form an
artist fills in" says what it does now. What came out differently from the plan below, which is
left as it was written:

- **It is one file, and opens by double-clicking.** Andrew wants no port addresses ("no ports grr"),
  so the engine is inside the form's page rather than beside it, and there is no `form/` folder.
  `dist-form/index.html` is all there is to put online.
- **The preview is handed the pictures, and keeps nothing.** The engine runs in a frame whose page the
  form writes, with the art as addresses in memory. It does not go through what a visitor's own
  pictures are kept in, so it works in a private window, and there is no page for a server to allow
  in a frame. The credit in it is the artist's name if they had typed one by the time the pictures were mixed, since
  typing one does not mix them again; the title still says fabulartor, and the page says so.
- **A picture that cannot be shown is told apart by its kind.** Only HEIC and TIFF are said to need
  Safari. Any other may be damaged or very large, and the artist is told to look at it.
- **A picture's ending comes from what it holds,** not from what it was called, so one with no ending
  or the wrong one is taken and named rightly.
- **The caps for the preview are guesses** until it is run on a real phone: 24 pictures, a third of
  them drawings.

Not done, of what is below: the look on a real iPhone, and with a screen reader.

## The page

One page that reads from top to bottom. It is not a wizard: nothing is hidden behind a "next", and
anything can be changed at any time. The later parts are there from the start, quiet until there
are pictures.

1. **Your pictures.** A large button, and dropping anywhere on the page. Each picture becomes a
   thumbnail with two controls: **line drawing** (on or off) and **leave out**. A count says how
   many of each there are, and the cap when it is near.
2. **See it move.** The engine in clear mode, showing their own pictures.
3. **Your name,** and **your link** (may be empty).
4. **The small print,** closed: tagline, description, the word, each filled in from the name. The
   web key is shown only when the name has no letter a to z or digit to make one from, since then
   `settings()` needs one.
5. **Permission,** one tick, and **Save my packet.**

After saving, the page says what the file is called, how big it is, and what to do with it: send it
to whoever gave them the address.

### The words

A draft, for Andrew to edit. The rest of the page's words follow its tone.

| Where | Words |
|---|---|
| Top | Your art, alive. Add your pictures and your name, and get back one file to send. |
| Under the button | Photos of paintings and drawings are fine. Pictures stay on this device until you send the file. |
| Leaving out | Leave out anything with people in it who have not said yes. |
| Location | Photos go in as they are. If your phone notes where a photo was taken, that is in the file you send. It is not in the site. |
| Permission | This is my own work, and I am happy for a website made from these pictures to show it. |
| The file, where the browser can share one | Your file is ready: some-artist.zip (5 MB). Send it from here to the person who sent you, or save it and send it yourself. |
| The file, where it cannot | Your file is ready: some-artist.zip (5 MB). If your browser asks to download it, say yes. Then send it to the person who sent you here. |

The page never says the file is saved. Safari on an iPhone asks first, and a page is not told when the
answer is no.

### When something is wrong

| What | What the page says, beside it |
|---|---|
| Not a picture | That is not a picture this can use: JPG, PNG, HEIC, WebP, AVIF, GIF, TIFF or BMP. |
| A picture this browser cannot show | This browser cannot show this one. It will still be used. To see it here, open this page in Safari. |
| Over 256 of a kind | 260 pictures: a site holds 256. Leave out 4. |
| Only line drawings | Add at least one picture that is not a line drawing. |
| The link | A link starts with https:// (typing `example.com` puts it there for them). |
| The name | At most 60 characters. |

A picture the browser cannot show is **not** an error. ImageMagick reads HEIC and TIFF where Chrome
does not, and 34 of the first artist's 36 phone files were HEIC. Refusing them would refuse most
phones' photos.

**Save** can always be pressed. When something is missing it goes to the first such place and says
so, rather than sitting grey with no reason.

### For everybody

- Every control works from the keyboard and has a real label. Messages are tied to their field and
  read out when they appear.
- Nothing is said by colour alone. Controls are at least 44 pixels across.
- With reduced motion asked for, **See it move** waits for a press.
- With no WebGL, that part says so and everything else works.

## How it is built

- **`form/index.html` and `src/form/`** (new), a second page beside the engine's `index.html`. React
  is already here. The form imports `src/ingest.ts` and `src/packet.ts`, and never `src/art.ts`,
  which settles the art and loads textures as it is imported.
- **`just form`** (new) builds both pages into `dist-form/`: the engine at the root, the form in
  `form/`. `just build` and `just site` build the engine alone, as now, so no artist's site carries
  the form.
- **Its settings:** clear mode, visitors' pictures on, and a key of its own, `fabulartor-form`.
- **The checks** are `settings()` (`scripts/site-plan.mjs:26`), which imports only `src/site.ts` and
  so runs in a browser. It throws with the option's name first (`--name: …`); that name picks the
  field, and the words shown are the form's own, from the table above.

### Seeing it move

The engine already does this for a visitor: `make()` (`src/ingest.ts:285`) turns pictures into art
in the browser, `keepYours()` (`:445`) keeps it, and the page shows it when it next loads. The form
calls both, then loads the engine in a frame. They share a key and an origin, so they share the
kept art. The engine does not change.

- It uses a **sample** of the pictures, starting with the first 24 this browser can show, and says
  so. `make()` takes at most 128 pictures and 512 MiB (`:41`, `:46`), and a phone has less room than
  that. Measure on a real phone before raising 24.
- The frame loads again when the pictures change, once they have been still for a few seconds. The
  worlds write the number of pieces into their shaders as they load, so they cannot be swapped live.
- The frame's title says fabulartor and its credit says "art: yours" (`src/Hud.tsx:157`), not the
  artist's name. The name is a build setting. Changing that is not part of this step.

### The draft

The files, their order and marks, and the answers are kept in an IndexedDB database of the form's
own as they change. Opening the page again brings them back, with a **start again** button.

Safari removes what a page has stored after seven days of use without a visit to that site
([WebKit's tracking prevention](https://webkit.org/tracking-prevention/)), and a private window
keeps nothing. So the page says "kept on this device for now", not "saved".

### The packet

- Written with `fflate`, each picture stored as it is and not compressed again, since pictures
  hardly shrink. (Tried on 2026-12-23 with the 0.8.3 already in `bun.lock`: 40 files, 83 MiB, in
  about 0.2 s on a Mac under Bun; `unzip` tested the result with no errors.)
- Pictures are numbered in the order shown (`001.heic`, `ink/014.png`), so no name off the artist's
  device is in it and no two clash.
- Left-out pictures are not in it.
- Where the browser can share a file (`navigator.canShare`), the page offers the phone's own share
  sheet, which reaches AirDrop and the file apps. Everywhere, it offers a download.
- At most 2 GiB. A plain zip holds 4 GiB.

## Tests

`just test` has no browser, so the parts that decide things are functions with no page in them:

- the packet the form writes is read back by step 1's reader with the same answers and pictures;
- marks and leaving out give the right folders and numbers;
- each row of "When something is wrong" gives its message, at its field;
- `settings()` and the form agree on a list of awkward names: `Zoë O'Hara`, `北斎`, one of 61
  characters, one holding a word the page answers to;
- a draft written and read back is the same, and one from a later version is left alone, not lost;
- `just build` and `just site` put nothing of the form in what they write.

Then by hand, in Chrome and in Safari, on made-up pictures with a HEIC among them: add, mark, leave
out, see it move, close and reopen, save, and build a site from the file. Then the same with the
keyboard alone, and with a screen reader.

**To find out on a real iPhone,** because nothing here has been run on one: how large a zip its memory
lets it save, and how many pictures the preview can take. Lower the caps to what is found. That its
picker turns HEIC into JPEG is known from a simulated one (below).

## Putting it online

Step 2b, and a change in Telpher, not here. `dist-form/index.html` is one file that
needs no other. It goes
on Telpher's server the way `docs/brief.md` plans for the public site (Ask 2, step 3): a small file
server on loopback, routed with Telpher's `just domain-add`. It takes no uploads and has nothing to
sign in to. It asks nothing of the server about frames: the form writes the preview's page itself.

The address is Andrew's to name, and putting it up is an outward step that waits for his yes.

**Done 2026-12-26,** at <https://fabulartor.telpher.stream>, open to anybody, with Andrew's yes
(`docs/brief.md`, Ask 6). Tried there in Chrome on a Mac, in a window as wide as a desktop's and in
one as narrow as a phone's, where Chrome played the finger: four pictures added, one cropped, the
preview seen, the packet saved, the page opened again with the draft still in it, and a site built
from each packet. The page asked for nothing but itself. **It has still not been opened on a phone.**

Tried there again on 2026-12-27 in WebKit, Safari's engine, on the same Mac, in a window the size of
an iPhone's: 36 HEIC pictures, each 4032 pixels on its longer side, were all shown, 24 of them moved,
and the packet of 37 MB was saved. The draft was there after the browser was closed and opened. In a
private window nothing is kept, and the page says so.

And the same day in Safari itself, on an iPhone 17 with iOS 26.5 as Xcode simulates one, by touch and
through the phone's own photo picker. The picker handed over JPEG, not HEIC, still 4032 pixels on the
longer side. The 36 pictures were on the page in 9 seconds and made a packet of 69 MB, and Safari's
page held about 450 MB at the most. Five of them, one cropped, made a site. The draft was there after
Safari was quit. When Safari's question about the download was closed, nothing was saved and the page
still said "Saved as", which is why it no longer does. What a real phone's memory allows, a simulated
one does not say.

## Done when

- `just form` builds; the packet it saves goes through `just site` with nothing else typed.
- `just check` and `just security-check` pass.
- After 2b, one artist does it alone ([how to tell it is good](README.md#how-to-tell-it-is-good)).
- The README has a section on the form, and its "Not done" list is current.

## Known limits

- **Getting the file to Andrew is the artist's job until step 4.** By size it will often be too big
  for email. A shared drive or AirDrop works.
- A picture the browser cannot show is sent unseen, so its mark is a guess from its name and place.
