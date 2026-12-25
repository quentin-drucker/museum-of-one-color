# Museum of One Color

https://github.com/user-attachments/assets/9e11a091-213e-43ee-a8e2-05c8581a0b22

[![A red gallery is repainted in teal by a sweep of wet paint, and the pictures on its walls change to match](docs/repaint.webp)](https://quentin-drucker.github.io/museum-of-one-color/)

Pick a color and walk a gallery hung only with public-domain art that matches it. The whole museum is painted in that one color, and only the pictures are not.

**[Walk in](https://quentin-drucker.github.io/museum-of-one-color/)** · [Watch the trailer in full quality](https://quentin-drucker.github.io/museum-of-one-color/trailer.mp4)

## What you can do

- **Pick a paint.** Each dab in the paint field is a color, and its size shows how many works match it. Press one and wet paint sweeps through the rooms. The pictures it reaches are painted over, and matching ones are uncovered in their place.
- **Take a color from a picture.** Step up to a picture and click any spot on it, or one of its main colors. The museum is repainted in that color, and the picture stays where it is.
- **Read the label.** It hangs beside the picture you stepped up to: who made it, when, where, from what and how large, with a short text about the work, the artist or how such a piece is made.
- **Walk through the color map.** Every doorway leads to a neighboring color, named over the door. In the direction you start out facing, rooms get lighter; behind you they get darker; sideways the hue turns, and twelve rooms bring you back to where you began.
- **Hang other works** in the room, or let **Surprise me** pick the paint.
- **After hours** turns the lights off and makes your pointer a flashlight.
- **Settings** has how closely the art must match, line weight, walking speed, sound, and a mixer for one exact color. **Start over** resets everything and can be undone.
- **Share a room.** The address holds the color, so a link opens the same paint.

Your cursor is a brush loaded with the paint of the room you are in, or with whatever color it is over. Some of the furniture does things too.

| Control | Action |
|---|---|
| Click a picture | Step up to it |
| Click the floor, or W A S D and the arrow keys | Walk and turn |
| Drag | Look around (flick to glide) |
| Scroll | Walk forward or back |
| E | Look at the nearest picture |
| Left and right arrows at a picture | Next picture |
| Escape | Step back |

## How it works

1. **The collection.** `tools/harvest.py` lists every public-domain painting, print, drawing, textile and photograph at the Art Institute of Chicago, about 44,000 works. The museum's records include a tiny blurred preview of each one, so `tools/curate.py` can find the best works for 366 colors without downloading them all. It then downloads only the chosen ones (635 made it in), one at a time, and measures the colors each is made of.
2. **Matching.** Colors are compared in OKLab, where equal distances look equal. A work's score is how much of its surface is close to the paint, and it counts as a match at about a quarter. If a color is rare in art, the nearest works fill the walls and the label says so.
3. **The look.** It comes from Matisse's *The Red Studio* (1911): flat pigment, furniture drawn in bare lines, and pictures as the only things in full color. The brushwork, the ragged edge of the paint and the dry gaps in the lines are all shaders. There are no texture or model files.
4. **Sound** is made in the browser from sine waves and filtered noise. Each hue has its own chord.

It is built with Three.js, Vite and plain JavaScript. The pictures are served with the site, so nothing else is contacted while you visit.

## Run it

```
npm install
npm run dev
npm test
```

To rebuild the collection (Python with Pillow and NumPy, about half an hour): `python tools/harvest.py`, then `python tools/curate.py --pick`, then `python tools/curate.py`, then `python tools/details.py` for the labels.

## Credits

All pictures and their details come from the [Art Institute of Chicago](https://www.artic.edu/open-access/open-access-images), which offers them as public domain (CC0). Each label links to the work's page there. Texts about a work are excerpts from the museum ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Where it has none, the artist is introduced with an excerpt from Wikipedia ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)), linked on the label. This is not an official museum project. Fonts: Shantell Sans and Bricolage Grotesque (SIL Open Font License).
