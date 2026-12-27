# Plan: bringing an artist on

Written 2026-12-23, before any of it was built. Steps 1 and 2 were built on 2026-12-24, and steps 2b
and 3 on 2026-12-26; their plans say what came out differently. The design record is `docs/brief.md`, Ask 6.
Line numbers are those of `main` at `9611bc95` (fabulartor #15, `feat/artist-site`, merged).

Today `just site DIR --name "Artist"` makes an artist's finished site, but somebody with this
repository has to run it, with a tidy folder of pictures and the right options. These plans are
for what comes before that command: an artist, on their own phone or computer, gives their
pictures and their name, and what they give is what the command takes.

## The steps

| Step | Plan | Branch | Tier | What exists when it is done |
|---|---|---|---|---|
| 1 | [The packet](1-packet.md) | `feat/artist-packet` | medium | `just site` takes a packet: the folder it takes now, or a zip of it, with the artist's answers in an `artist.json`. |
| 2 | [The form](2-form.md) | `feat/artist-form` | medium | A page where an artist adds pictures, sees them move, gives a name, and saves a packet. No server. |
| 2b | [Putting the form online](2-form.md#putting-it-online) | in Telpher | medium | The form has an address an artist can be sent. |
| 3 | [Cropping](3-cropping.md) | `feat/form-cropping` | medium | A photo of a painting taken at an angle becomes the painting alone, in the form. |
| 4 | [Upload](4-upload.md) | `feat/artist-upload` | high | A signed-in artist sends the packet from the form, and Andrew accepts or declines it. |

Each step works without the ones after it. Step 1 is useful with no form (an `artist.json` can be
written by hand), and steps 2 and 3 with no server. Step 4 waits on work outside this repository,
which its plan lists.

Each step goes: failing tests first; the code; the mutation check (undo each new rule and watch a
test fail); `just check` and `just security-check`; a look in a browser; the review its tier
needs. The README and `docs/brief.md` change with the code, not before it.

## What the first artist's site taught

The single-artist site already live on this engine was set up by hand. The command was the small
part of it. The work was in the pictures:

- 34 of its 36 original phone files were HEIC, which Safari shows and Chrome and Firefox do not.
- 34 phone photos were used, and 22 of those had to be cropped to the work.
- Somebody had to choose which pictures to leave out, and to say which were ink drawings.

So the form is mostly about pictures, and has few questions.

## Rules every step keeps

1. **Ask for three things:** pictures, a name, a link. The link may be left empty. Everything else
   `settings()` (`scripts/site-plan.mjs:26`) already works out from the name, so it is shown filled
   in, to be changed only by someone who wants to.
2. **Pictures first.** Seeing their own art move is what makes an artist want to finish.
3. **One set of rules.** The form checks a name or a link with the same code the build uses, so
   nothing the form accepts is refused later.
4. **Say what is wrong beside the thing that is wrong,** as soon as it is known, in words that say
   what to do.
5. **Nothing leaves the browser until the artist sends it,** and the page says so.
6. **Nothing is lost.** Closing the page keeps the draft, within what the browser allows.
7. **`just art` still takes no manifest** (`docs/brief.md`, "Decisions taken in the build"). It uses
   every picture in a plain folder. Choices and crops are applied before it runs.
8. **What an artist sends is data.** It names no file outside itself, and no picture is opened
   before its contents are known to be a picture.
9. **No artist is named in this repository,** and no packet is ever committed to it.

## How to tell it is good

After step 2b, and again after step 3: one artist who has not seen it before is sent only the
address, and gets from there to a saved packet on their own phone without asking anybody anything.
Note where they stop or ask; each such place is a fault in the form, and is fixed before the next
step begins. `just site` then makes their site from that packet with no option given by hand.

## For Andrew to decide

Each has a recommendation, and none stops step 1. Andrew decided the first two on 2026-12-24, both
as recommended ("yes", quoted as typed): the words as drafted, and `fflate` as a dependency. The
third was decided on 2026-12-26, with another "yes": `fabulartor.telpher.stream`, open to anybody.

| # | Question | Recommended | Needed by |
|---|---|---|---|
| 1 | The words an artist ticks to say the work is theirs and may be shown. | The draft in [the form's plan](2-form.md#the-words), which Andrew edits. It is not legal advice. | step 2 |
| 2 | Whether `fflate` becomes a direct dependency, to write the zip. | Yes: MIT, and already in `bun.lock` through three's packages. The other way is about thirty lines of our own, and AUTHORSHIP.md says to depend on a known library rather than write one again. | step 2 |
| 3 | The form's address, and whether it is open to anybody. | Open. It holds nothing secret, and pictures stay in the browser until the artist sends them. The address is Andrew's to name. | step 2b |
| 4 | Who puts a finished site online. Ask 5 reads this as the artist, and that is not confirmed. | Leave it with the artist until step 4. | step 4 |
| 5 | How an artist who has no account gets one, and what tells an artist from an admin. | See [the upload plan](4-upload.md#for-andrew-to-decide). | step 4 |

## Not in these plans

- **A form kit shared between projects.** Take the common parts out (the draft, the picture picker,
  the messages beside a field) when a second project needs them, not before.
- **Accounts, roles or passwords kept here.** `docs/brief.md`, "Whose identities", rules them out.
- **Carrying on from a saved packet on another device.** The draft is in one browser. Add it if an
  artist asks for it.
- **Emails or messages to the artist.** Whoever sent them the address answers them.
