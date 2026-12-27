# Step 4: upload

Branch `feat/artist-upload`. Tier: high (identity, files from outside, a public server).
Needs [step 2](2-form.md), and what is listed under "What it waits for".
[The overview](README.md) has the order and the shared rules.

**When it is done:** a signed-in artist presses **Send** in the form, and Andrew sees the art,
moving, and accepts or declines it.

This is step 4 of Ask 2 in `docs/brief.md` ("Adding art for the site"), taken further: there it was
for art on one public site, and here each artist's packet becomes a site of their own. What the
brief already settles still holds. A small server here takes the pictures and nothing in the browser
talks to the lake. A person who signs in is one pawthentik knows, the server asks it on each
request, and no answer is a refusal. fabulartor keeps no accounts, roles or passwords.

It is a sketch until what it waits for exists. Write it again, against what was really built, before
starting.

## What it waits for

| What | Where | As of 2026-12-23 |
|---|---|---|
| pawthentik's `web` system, which says who may use an application | pawthentik | designed, not built |
| The two broker principals, and the lake repository | hesellsheshells, and Andrew's admin key | planned in Ask 2, not made |
| The form online, and one artist having used it alone | [step 2b](2-form.md#putting-it-online) | online since 2026-12-26; no artist has used it yet |
| The decisions at the end of this plan | Andrew | open |

If artists are few, stopping after step 3 is a real choice: a shared drive does what this step does.
**Build it when passing files by hand has become the slow part.**

## How it goes

1. The artist signs in and opens the form. It is the same form; it finds it can send, and shows
   **Send** beside **Save my packet**. Saving still works.
2. The form asks for a new submission, then sends each picture in a request of its own, then
   `artist.json` last. **The arrival of `artist.json` is what makes it complete.** Until then it is a
   draft nobody is shown.
3. If the connection drops, the form asks which pictures arrived and sends only the others.
4. The server checks everything as `just site` does, with the same code (`src/packet.ts` and
   `scripts/packet.mjs`), and says at once if something is refused.
5. Andrew opens the review page: the name, the link, the words of the permission, the pictures, and
   the site itself, built and private.
6. **Accept** merges it in the lake, and that is the site's art. **Decline** takes a sentence saying
   why. The artist sees either on the form's page when they next sign in.

One picture to a request, because a proxy in front of the server may cap a request's size
([Cloudflare's cap is 100 MB on its Free and Pro plans](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/4xx-client-error/error-413/)).
A whole packet can be far over that, and one picture is held to 64 MiB, the most the engine reads
from one in the browser (`src/ingest.ts:43`). It also makes carrying on after a dropped connection
need nothing cleverer than a list.

## What the server is

- A Bun server in this repository, listening on loopback, behind Telpher's sign-in. It has no
  database. A submission is a folder laid out as a packet, plus one file saying whose it is and
  where it has got to.
- It trusts the name in the sign-in header only from the proxy, and refuses a request that did not
  come through it.
- Its folder is only a waiting room. A complete submission goes to an `upload-*` branch in the lake
  through the `fabulartor` principal, and then the folder is emptied.

## What could go wrong

| Risk | What is done |
|---|---|
| A file made to attack the picture reader | Contents checked before opening, as in step 1. ImageMagick and the build run in a container with no network, a memory limit and a time limit, able to write only the folder they make. |
| Somebody fills the disk | A cap for each picture, each submission and each person, and none taken when the disk is below a set reserve. All counted as bytes arrive, not from what the request claims. |
| One artist reads or changes another's | Every request names a submission, and the server checks it is that person's before anything else. The tests try it for every route. |
| pawthentik does not answer | Refused, saying to try again. Never let through. |
| Access is taken away in the middle | The next request is refused, since each one asks. What had arrived waits for Andrew. |
| Another site makes a signed-in browser send | Requests that change anything must come from the form's own origin. |
| A photo says where the artist lives | Location is never in the built site. The originals keep it, so only the artist and an admin can open them. |
| A name or a sentence with markup in it | Shown as text, as `src/site.ts` already does for the built page. |

## For Andrew to decide

| Question | Recommended |
|---|---|
| **What makes an artist, and what an admin.** As designed, `web` says one thing, whether a person may use an application, so one entry cannot tell the two apart. (`docs/brief.md` left this open.) | Two applications: one to send from, one to review in. Each is then a plain yes or no, and pawthentik needs nothing new. |
| **Whether the stand-in may be used** (the sign-in group `fabulartor-writers`) before `web` is built. (Also left open there.) | No. It lets people in by a list pawthentik does not hold, against what Andrew asked for. Steps 1 to 3 work meanwhile. |
| **How a new artist gets an account.** Without one they cannot send, and making one is the first thing they would meet. | Andrew invites each one. A sign-up open to anybody would be a different and larger project. |
| **Who puts an accepted site online, and at what address.** | The artist still can, from the zip. Hosting here is a further step, once somebody wants it. |
| **How long things are kept:** drafts never finished, declined submissions, and an artist's art after they ask for it to go. | Drafts 30 days, declined 30 days, and removed on request from the site and the lake. Whether the lake's history can really drop it has to be checked first. |

## Tests

- For every route: nobody signed in, the wrong person, an artist on an admin route, pawthentik
  silent. Each is refused, and each test fails when its check is taken out.
- An upload cut off after any picture carries on, and ends the same as one that was not cut.
- `artist.json` before the pictures are all there is refused, naming what is missing.
- Each cap, with a request that lies about its size.
- The submission's folder, taken as a packet, gives the same site as the zip saved from the same
  form.
- Accept and decline pressed twice, or by two people at once, give one result.

## Done when

- One artist, invited, sends a packet from a phone; Andrew sees it move, accepts it, and the site is
  built from it with nothing typed.
- With pawthentik stopped, nobody can send or review.
- An independent review of another vendor passes the exact head, as a high-tier change needs.
- There is a runbook: start, stop, empty the waiting room, take an artist's work down.
