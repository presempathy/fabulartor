# Step 1: the packet

Branch `feat/artist-packet`. Tier: medium (it changes what a command takes, and takes files from
outside). Needs nothing else. [The overview](README.md) has the order and the shared rules.

**When it is done:** `just site some-artist.zip` makes the site, with nothing else typed.

**Built 2026-12-24.** The README's "An artist's packet" says what it does now. What came out
differently from the plan below, which is left as it was written:

- **The size is measured, not read from the zip's list.** A list can say anything: one that said ten
  bytes unpacked to 20 MB, and `unzip` called that a success. So the contents are read through once
  and counted before any are unpacked.
- **Links, passwords and names that lead out of the packet are refused from the list, before
  unpacking.** What `unzip` does with a link is not the same on a Mac and on Linux.
- **Two files of the same name are refused.** `unzip` keeps the last and says nothing, and a Mac
  takes `A.jpg` and `a.jpg` for the same name, so a picture would have been lost.
- **A Mac's `unzip` cannot write an accented name zipped on Windows or by a browser.** The message
  says to unpack it another way and give the folder. The form has to keep to names like `001.heic`.
- **An interrupted run now clears its scratch folder,** which it did not before.

## What a packet is

The folder `just site` takes today, with one more file in it. Or a zip of that folder.

```
artist.json      what the artist answered
001.heic         colour pictures, at the top
002.jpg
ink/003.png      line drawings, in ink/
```

There is no second layout to learn or convert: `pictures()` (`scripts/art-plan.mjs:15`) takes only
picture extensions, so `artist.json` is already passed over by the art build.

```json
{
  "fabulartor": 1,
  "name": "Some Artist",
  "link": "https://example.com/",
  "permission": { "words": "the sentence the artist ticked", "date": "2026-12-23" }
}
```

| Key | Needed | What it is |
|---|---|---|
| `fabulartor` | yes | The packet's version, `1`. Any other is refused, saying which this engine reads. |
| `name` | yes | As `--name`. |
| `link`, `tagline`, `description`, `word`, `key` | no | As the options of those names. Left out, each comes from the name, as now. |
| `permission` | yes | The exact words the artist agreed to, and the day. |

A key that is not in this table is refused by name, so a misspelt one is not silently dropped.
Step 3 adds one key, `corners`.

## What changes

- **`scripts/packet.mjs`** (new): given a folder or a `.zip`, returns the folder of pictures and the
  answers. `scripts/site.mjs` calls it before `settings()` (`scripts/site.mjs:40`).
- **An option on the command line beats the same answer in the packet,** so whoever runs it can
  correct a tagline without editing the artist's file.
- **A folder with no `artist.json` works exactly as it does today.** A zip with none is refused.
- **`src/packet.ts`** (new): the rules both sides need, with no `node:` import, so the form can use
  them: the table above, the picture extensions, and the cap of 256. `MAX` and `PICTURES` move
  there from `scripts/art-plan.mjs:11-12`, which imports them, since that file also imports
  `node:crypto` and `node:fs` and cannot be loaded in a browser.
- **The link rule moves to `src/packet.ts` too.** It is now a line of its own in
  `scripts/site.mjs`, and the form has to give the same answer.

## Reading a zip

`unzip` is asked for only when a `.zip` is given, as `magick` and `zip` are now
(`scripts/site.mjs:48`). It is unpacked into the run's own scratch folder, which is removed
however the run ends.

A zip may not be the one the form wrote. Safari can unpack a download by itself, and an artist may
then zip the folder again in Finder. So:

- one folder wrapped round everything is stepped into, when it is the only one and holds the
  `artist.json`;
- `__MACOSX/` and names starting with `.` are passed over (the second already are);
- a compressed zip is as good as a stored one.

## What is refused

A packet comes from outside, so before ImageMagick opens anything in one:

| Refused | Why |
|---|---|
| Anything that is not a plain file or a folder | Today a link named `001.jpg` is followed (`scripts/art-plan.mjs:20-21`), and could put a private picture of whoever runs the command on the artist's site. |
| A picture whose first bytes are not those of a picture kind in `PICTURES` | ImageMagick reads many more kinds than pictures. The name alone does not say what a file is. |
| More than 4 GiB unpacked, or more than 600 files | Well over a full set (256 and 256), and short of filling a disk. Read from the zip's own list before unpacking, then counted again after. |

Each message names the file by its place in the packet and says what to do. A refusal leaves the
last site for that key as it was, as a failed run does now.

A folder with no `artist.json` is not a packet. It belongs to whoever runs the command, links and
all, and none of this applies to it.

## Tests

In `test/packet.test.ts`, on small made-up pictures, with no build:

- the answers become the same settings as the same options given by hand;
- an option beats the packet's answer;
- no version, another version, an unknown key, no permission: each refused, naming the key;
- a zip as the form writes it, one wrapped in a folder with `__MACOSX/` beside it, and one that is
  compressed all give the same pictures;
- a link in a packet's folder and a link in a zip are refused, and what they point at is never
  read; the same link in a folder with no `artist.json` still works;
- a text file called `001.jpg` is refused; one real picture of each kind in `PICTURES` is taken;
- a zip whose list says more than the cap is refused before anything is unpacked.

In `test/artist-site.test.ts`: one whole build from a zip, beside the one from a folder. It needs
ImageMagick, `zip` and `unzip`, and says so when it is skipped.

## Done when

- `just site some-artist.zip` and `just site DIR --name … --link …` over the same pictures give the
  same site, but for the name each build gives its `set-*` folder.
- `just check` and `just security-check` pass.
- The README's "A finished site for one artist" says what a packet is.

## Known limits

- Two artists of the same name get the same key, and the second site replaces the first in `sites/`,
  as now. Give one of them `--key`.
- The packet is the only record of the permission. `sites/` is replaced on each run, so keep the
  packet.
