# Step 3: cropping

Branch `feat/form-cropping`. Tier: medium. Needs [step 1](1-packet.md) and [step 2](2-form.md).
[The overview](README.md) has the order and the shared rules.

**When it is done:** an artist who photographed a painting on a wall, at an angle, sends the
painting and not the wall.

**Built 2026-12-26.** The README's "An artist's packet" says what `corners` is. What came out
differently from the plan below, which is left as it was written:

- **A corner stops where nothing could be cut,** rather than being let go there and refused: corners
  that cross, fold in or leave under 64 pixels cannot be made in the form. `scripts/packet.mjs`
  refuses them from anywhere else.
- **What is kept is kept at once,** each time a corner is let go. There is no cancel; **Whole picture**
  undoes it all.
- **A cropped picture keeps its name in the folder `just art` is given,** though it is then a PNG, so
  a piece is the same piece before and after. At most 2800 pixels on its longer side, twice what a
  site holds.
- **The moving preview waits** while a picture is being cropped, and shows the crop once that is done.
- **The page now says that what is cropped away is in the file they send,** beside what it says of
  where a photo was taken.

Not done, of what is below: a real photo, on a real phone. It was tried on a made-up photo, in Chrome
by mouse, by a finger as Chrome plays one, and by the keyboard alone, and in Firefox.

On a screen as low as an iPhone's in Safari, the window's buttons were below what shows, with nothing
to say so. Since 2026-12-27 they stay at its foot, and the picture is as tall as leaves its four
corners above them. On a phone held sideways the lower two still have to be scrolled to.

## Why

Of the 34 phone photos used on the single-artist site already live, 22 had to be cropped, by hand.
Its crops were boxes, which cannot straighten a photo taken from one side. Clear mode hangs a piece
whole, so a strip of wall or a leaning edge is plain to see.

## What the artist does

Pressing a thumbnail opens that picture large, with a handle on each corner. They drag the four
corners onto the corners of the painting. Beside it is the result, flat and square on.

- **Turn** gives a quarter turn. **Whole picture** puts the corners back.
- Handles are at least 44 pixels across, and a magnified spot shows what is under the finger.
- A handle that has the focus moves with the arrow keys, faster with Shift.
- **Next** goes to the next picture, since there may be many.
- Cropping is never asked for. A picture nobody touches goes in whole.

## What is stored

The picture itself is never changed. Its corners go in `artist.json`:

```json
"corners": {
  "004.jpg": [[0.12, 0.08], [0.91, 0.11], [0.89, 0.94], [0.10, 0.90]]
}
```

Each is a fraction of the width and height of the picture **the right way up**, that is, after its
own orientation mark is followed. The order is top left, top right, bottom right, bottom left, as
the finished piece should have them, so a quarter turn is the same four corners starting one place
along, and needs no key of its own.

So a bad crop can be put right by whoever runs `just site`, without asking the artist for the
picture again.

Refused, naming the picture: corners for a picture that is not there; not four pairs of numbers from
0 to 1; four corners that cross or fold inwards; a result under 64 pixels on a side.

## What changes

- **`scripts/packet.mjs`** lays out the folder `just art` is given: a picture with no corners goes
  as it is, and one with corners is flattened by ImageMagick into a lossless PNG. `just art` does
  not change and still takes no manifest.
- **`src/flatten.ts`** (new): the same thing in the browser, for the result beside the handles and
  for **See it move**. It is one function from pixels and corners to pixels, with nothing of the
  page in it. The form needs it because a canvas cannot draw in perspective.
- **The size of the result:** as wide as the longer of the top and bottom edges, as tall as the
  longer of the two sides. For a photo taken from far to one side the shape is slightly off.

The ImageMagick call was tried on 2026-12-23. An 800 by 600 test card with a different colour in
each corner was skewed into a 1600 by 1200 picture and brought back with

```
magick skew.png -set option:distort:viewport 800x600+0+0 \
  -distort Perspective '392,297 0,0  1070,281 800,0  1100,849 800,600  369,847 0,600' +repage flat.png
```

Each colour came back in its own corner, about 1% off the original overall.

## Pictures the browser cannot show

Chrome and Firefox cannot show a HEIC, so there is nothing to put handles on. The page says: "To
crop this one, open this page in Safari." It is still sent, whole.

Not taken: decoding HEIC in the page with a library. The usual one is built on libheif, which is
LGPL, and it would be a large download for every visitor. Look again if artists get stuck here.

## Tests

- `flatten` on the coloured card, skewed by known corners, gives each colour in its own corner; with
  the corners at the edges it gives the picture back; started one place along, it turns it.
- ImageMagick and `flatten` agree on the same card and corners, within a few levels a channel.
- A JPEG with an orientation mark and corners comes out the right way up in both.
- Each refusal above, and that a picture with no corners reaches `just art` byte for byte.

By hand: a real photo of a flat thing on a wall, from one side, on a phone and with a mouse and with
the keyboard alone.

## Done when

- A packet with corners makes a site whose pieces are the works alone.
- What the form showed and what the site hangs look the same, side by side.
- `just check` and `just security-check` pass, and the README says what `corners` is.

## Not in this step

- **Finding the corners automatically.** Try it only if dragging proves slow for artists with many
  photos. It would only set where the handles start.
- **Fixing colour or light.** Two people will not agree on what the painting looked like.
