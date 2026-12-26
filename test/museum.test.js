import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { hexToLch, lchToHex, roomColor, inkFor, patchFor, wetShade, contrast, colorName } from '../src/color.js';
import { prepare, rank, choose, chooseFound, countMatches, ENOUGH } from '../src/match.js';
import { keepInside, roomAt, hang, SLOTS, WALLS, HALF, DOOR, PITCH, BODY } from '../src/plan.js';

const url = new URL('../public/art/works.json', import.meta.url);
const works = prepare(JSON.parse(readFileSync(url)));
const sweep = [];
for (let h = 0; h < 360; h += 15) for (const L of [0.2, 0.35, 0.5, 0.65, 0.8, 0.92]) for (const C of [0, 0.06, 0.15]) sweep.push(lchToHex({ L, C, h }));

test('colors survive the round trip', () => {
  for (const hex of ['#000000', '#ffffff', '#b3261e', '#2f6f8f', '#808080']) assert.equal(lchToHex(hexToLch(hex)), hex);
});
test('every color has a name, and interface text stays readable on it', () => {
  for (const hex of sweep) {
    assert.ok(colorName(hex));
    assert.ok(contrast(inkFor(hex), patchFor(hex)) >= 4.5, `${hex} ${contrast(inkFor(hex), patchFor(hex))}`);
    assert.ok(Math.abs(hexToLch(wetShade(hex)).L - hexToLch(hex).L) > 0.12, `the cursor's paint shows against ${hex}`);
  }
});
test('twelve rooms sideways come back to the first color, and light and dark both end', () => {
  assert.equal(roomColor('#a33b2a', 0, 0), '#a33b2a');
  const a = hexToLch(roomColor('#a33b2a', 12, 0)), b = hexToLch('#a33b2a');
  assert.ok(Math.abs(a.L - b.L) < 0.01 && Math.abs(a.h - b.h) < 2);
  assert.equal(roomColor('#a33b2a', 0, 9), null);
  assert.equal(roomColor('#a33b2a', 0, -9), null);
});
test('every work has its pictures and details', () => {
  assert.ok(works.length > 700);
  assert.equal(new Set(works.map(w => w.id)).size, works.length);
  for (const w of works) {
    assert.ok(w.title && w.artist && w.ratio > 0 && w.colors.length, w.id);
    for (const size of ['l', 't']) assert.ok(existsSync(new URL(`../public/art/${size}/${w.id}.webp`, import.meta.url)), w.id);
  }
});
test('every work is known beyond its museum, and its label is complete', () => {
  const texts = JSON.parse(readFileSync(new URL('texts.json', url)));
  for (const w of works) {
    assert.ok(w.by && w.museum && w.kind && w.years.length === 2 && w.genres && w.styles && /^https?:/.test(w.url), `${w.id} ${w.title}`);
    assert.ok(w.fame >= 1, `${w.title} is not notable`);
    const text = texts[w.id];
    if (!text) continue;
    if (text.photo) assert.ok(text.photo.name && text.photo.license && /^https?:/.test(text.photo.terms) && /^https?:/.test(text.photo.page), w.id);
    if (text.about) assert.ok(['work', 'artist', 'wiki', 'made'].includes(text.source), w.id);
    assert.ok(!/<[a-z]|&[a-z]+;/i.test(text.about || ''), `${w.id} has markup`);
    if (text.source === 'wiki') assert.match(text.link, /^https:\/\/en\.wikipedia\.org\/wiki\//);
  }
  assert.ok(works.filter(w => texts[w.id]?.about).length > works.length * 0.97);
  assert.ok(new Set(works.map(w => w.museum)).size > 50);
});
test('a room is always filled, without repeats, best matches first', () => {
  for (const hex of sweep) for (const closeness of [0, 1]) {
    const ranked = rank(works, hex, closeness), picks = choose(ranked, SLOTS.length);
    assert.equal(new Set(picks.map(w => w.id)).size, SLOTS.length);
    assert.equal(picks[0], ranked[0].work);
    assert.equal(ranked.filter(r => r.score >= ENOUGH).length, countMatches(works, hex, closeness));
  }
  const ranked = rank(works, '#2f6f8f', 0.5);
  assert.notDeepEqual(choose(ranked, 12, 0), choose(ranked, 12, 1));
  assert.ok(!choose(ranked, 12, 0, new Set([ranked[0].work.id])).includes(ranked[0].work));
});
test('no two works in a room are alike', () => {
  let matching = 0, all = 0;
  for (const hex of sweep) {
    const ranked = rank(works, hex, 0.6), score = new Map(ranked.map(r => [r.work, r.score]));
    for (const turn of [0, 1, 5]) {
      const room = choose(ranked, SLOTS.length, turn), kin = room.flatMap(w => w.kin), artists = room.map(w => w.artist).filter(a => a !== 'Unknown artist');
      assert.equal(room.length, SLOTS.length);
      assert.equal(new Set(kin).size, kin.length, room.map(w => w.title).join(' | '));
      assert.equal(new Set(artists).size, artists.length);
    }
    const most = Math.min(SLOTS.length, countMatches(works, hex, 0.6));
    all += most; matching += Math.min(most, choose(ranked, SLOTS.length).filter(w => score.get(w) >= ENOUGH).length);
  }
  assert.ok(matching / all > 0.85, `rooms still match their color: ${matching} of ${all}`);
});
test('a search shows everything it found, once', () => {
  for (const found of [works.filter(w => w.artist === 'Claude Monet'), works.filter(w => w.museum === 'Louvre'), works.slice(0, 3)]) {
    const ranked = rank(found, '#2f6f8f', 0.6), pages = Math.ceil(found.length / SLOTS.length), seen = [];
    for (let t = 0; t < pages; t++) seen.push(...chooseFound(ranked, SLOTS.length, t));
    assert.equal(seen.length, found.length); assert.equal(new Set(seen).size, found.length);
  }
});
test('pictures stay in their space, clear of doorways, corners and each other', () => {
  for (let turn = 0; turn < 40; turn++) {
    const hung = hang(choose(rank(works, sweep[turn * 7], 0.5), SLOTS.length, turn));
    assert.equal(hung.filter(Boolean).length, SLOTS.length);
    SLOTS.forEach((slot, i) => {
      const { w, h, y } = hung[i];
      assert.ok(w <= slot.wide + 1e-6 && h <= slot.tall + 1e-6 && y - h / 2 > 0.3);
      assert.ok(Math.abs(slot.at) - w / 2 > DOOR + 0.3 && Math.abs(slot.at) + w / 2 < HALF - 0.6);
    });
  }
});
test('nobody walks through a wall, however they wander', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const open = (r, a) => Math.abs(a) <= 2;
  let x = 0, z = 0, dir = 0;
  const seen = new Set();
  for (let i = 0; i < 200000; i++) {
    if (i % 90 === 0) dir = random() * Math.PI * 2;
    const [nx, nz] = keepInside(x + Math.cos(dir) * 0.09, z + Math.sin(dir) * 0.09, open);
    assert.ok(Math.hypot(nx - x, nz - z) < 0.5, 'no jumps');
    [x, z] = [nx, nz];
    const [r, a] = roomAt(x, z), u = Math.abs(x - r * PITCH), v = Math.abs(z + a * PITCH), wall = HALF - BODY + 1e-6;
    seen.add(r + ',' + a);
    assert.ok(open(r, a) && !(u > wall && v > wall));
    if (u > wall) assert.ok(v <= DOOR - BODY + 1e-6);
    if (v > wall) assert.ok(u <= DOOR - BODY + 1e-6);
  }
  assert.ok(seen.size > 3, 'doorways can be used');
  assert.equal(WALLS.length, 4);
});
