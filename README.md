# Museum of One Color

https://github.com/user-attachments/assets/9e11a091-213e-43ee-a8e2-05c8581a0b22

[![A red gallery is repainted in teal, then ochre, by sweeps of wet paint, and the pictures on its walls change to match](docs/repaint.webp)](https://quentin-drucker.github.io/museum-of-one-color/)

Pick a color and walk a gallery hung only with famous art that matches it, from 476 museums around the world. The whole museum is painted in that one color, and only the pictures are not.

**[Walk in](https://quentin-drucker.github.io/museum-of-one-color/)** · [Watch the trailer in full quality](https://quentin-drucker.github.io/museum-of-one-color/trailer.mp4)

## Search it

![Typing "van goh" finds Vincent van Gogh, and the room is rehung with his paintings and repainted to suit them](docs/search.webp)

Ask for an artist, a museum, a period, a genre, a medium or a style, spelled roughly right. What you find hangs in the room you are in. Walk through a doorway or pick a paint, and the whole collection is back.

| Browse 476 museums | Walk through one artist |
|---|---|
| [![The search panel open on its list of museums, above rows of famous works](docs/museums.webp)](docs/museums.webp) | [![A moss green room hung only with paintings by Claude Monet](docs/monet.webp)](docs/monet.webp) |

Ask for one work and you are walked up to it, with its label beside it:

![Typing "starry nigt" floods the museum with indigo and leads to The Starry Night and its label](docs/visit.webp)

## What you can do

- **Pick a paint.** Each dab in the paint field is a color, and its size shows how many works match it. Press one and wet paint sweeps through the rooms. The pictures it reaches are painted over, and matching ones are uncovered in their place.
- **Take a color from a picture.** Step up to a picture and click any spot on it, or one of its main colors. The museum is repainted in that color, and the picture stays where it is.
- **Search.** The bar above the paints finds artists, museums, periods, genres, mediums, styles and titles, and forgives spelling ("van goh", "monay"). Open it to browse them all and combine them: Louvre, 1600s, portraits. What you found hangs in the room you are in, twelve at a time, until you walk on or pick a paint. Artist and museum names on a label are searches too.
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
| / | Search |
| Escape | Step back |

## How it works

1. **The collection.** 2,968 paintings, frescoes, drawings, prints and photographs. Fame is measured by how many language editions of Wikipedia have an article about the work itself: at least five, or a place among the highlights of the museums in Chicago and Cleveland. The best known are always in, and the rest are chosen paint by paint, the most famous match first. For the rarest colors, 148 more come from Chicago by world-famous artists, such as Hiroshige and Toulouse-Lautrec. Museums and dates come from Wikidata.
2. **Matching.** Colors are compared in OKLab, where equal distances look equal. A work's score is how much of its surface is close to the paint. Hue has to be right, how vivid it is may differ a little, and vivid colors count from a smaller patch, because a red cloak makes a red picture. Bright green and violet are rare in famous art, so there the nearest works fill the walls and the label says so. Outside a search, no room repeats an artist or a subject, so lookalikes do not hang side by side.
3. **Search** runs in the page. A typed word is compared with every name by its letters, allowing for slips, and by how it sounds.
4. **The look.** It comes from Matisse's *The Red Studio* (1911): flat pigment, furniture drawn in bare lines, and pictures as the only things in full color. The brushwork, the ragged edge of the paint and the dry gaps in the lines are all shaders. There are no texture or model files.
5. **Sound** is made in the browser from sine waves and filtered noise. Each hue has its own chord.

It is built with Three.js, Vite and plain JavaScript. The pictures are served with the site, so nothing else is contacted while you visit.

## Run it

```
npm install
npm run dev
npm test
```

To rebuild the collection (Python with Pillow and NumPy, a few hours because the servers ask for patience; every step resumes where it stopped): `harvest.py` (Chicago), `world.py` (Wikidata), `choose.py --look` (candidate pictures), `choose.py --pick`, `choose.py`, then `details.py` for the labels, all in `tools/`. To run it yourself, put your own contact address in `tools/net.py`.

## Credits

The works are in the public domain. Pictures are public domain or CC0, or Creative Commons photos credited on their labels, from [Wikimedia Commons](https://commons.wikimedia.org/), the [Art Institute of Chicago](https://www.artic.edu/open-access/open-access-images) and the [Cleveland Museum of Art](https://www.clevelandart.org/open-access). Facts come from [Wikidata](https://www.wikidata.org/) (CC0) and those two museums. Texts are excerpts from Wikipedia ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)), linked on each label, from the Art Institute of Chicago ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)) and from the Cleveland Museum of Art (CC0). This is not an official project of any museum. Fonts: Shantell Sans and Bricolage Grotesque (SIL Open Font License).
