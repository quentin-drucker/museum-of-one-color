import * as THREE from 'three';
import '@fontsource-variable/shantell-sans';
import '@fontsource-variable/bricolage-grotesque';
import './style.css';
import { hexToLch, rgbToHex, roomColor, inkFor, patchFor, wetShade, colorName } from './color.js';
import { prepare, rank, choose, chooseFound, countMatches } from './match.js';
import { HALF, PITCH, SLOTS, WALLS, roomAt, roomCenter, keepInside, route, hang } from './plan.js';
import { shared, setPaint, settlePaint } from './paint.js';
import { buildRoom, setSharpness } from './room.js';
import { Paintbox } from './paintbox.js';
import { makeIndex } from './search.js';
import { Finder } from './finder.js';
import * as sound from './sound.js';

const $ = id => document.getElementById(id);
const stage = $('museum'), root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const START = '#a8322a'; // Matisse's studio
const DEFAULTS = { closeness: 0.6, line: 1.4, speed: 1, volume: 0.6 };
const store = { get() { try { return JSON.parse(localStorage.getItem('museum-of-one-color')) || {}; } catch { return {}; } }, set(v) { try { localStorage.setItem('museum-of-one-color', JSON.stringify(v)); } catch { /* private window */ } } };
const settings = { ...DEFAULTS, ...store.get() };
if (settings.closeness === 0.35) settings.closeness = DEFAULTS.closeness; // the default before the collection grew

const [works] = await Promise.all([
  fetch('./art/works.json').then(r => r.json()).then(prepare),
  document.fonts.load('600 76px "Shantell Sans Variable"'),
]).catch(() => { $('hint').textContent = 'The collection did not load. Check your connection and reload the page.'; throw new Error('collection missing'); });

const renderer = new THREE.WebGLRenderer({ canvas: stage, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // colors are already sRGB numbers
setSharpness(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.05, 80);
camera.rotation.order = 'YXZ';
const EYE = 1.62;
const lens = { right: 0, up: 0 }; // moves the view across the screen without moving the visitor
const eye = { x: 0, z: 4.6, y: EYE, yaw: 0, pitch: 0 };

// --- The rooms ---------------------------------------------------------------------------------------------------

let base = /^#[0-9a-f]{6}$/i.test(location.hash) ? location.hash.toLowerCase() : START;
let baseAt = [0, 0], here = [0, 0];
const rooms = new Map(), plans = new Map(), turns = new Map();
const key = (r, a) => r + ',' + a;
const hexFor = (r, a) => roomColor(base, r - baseAt[0], a - baseAt[1]);
const open = (r, a) => hexFor(r, a) !== null;
const hereHex = () => hexFor(...here);
let dirty = 2;
const stir = (frames = 2) => { dirty = Math.max(dirty, frames); };

let pool = works; // what a search found; it hangs in the visitor's room only, like a passing exhibition
const searching = () => pool !== works;
const ranked = new Map();
function rankFor(hex) {
  const k = hex + settings.closeness;
  if (!ranked.has(k)) { if (ranked.size > 60) ranked.clear(); ranked.set(k, rank(works, hex, settings.closeness)); }
  return ranked.get(k);
}
const wanted = () => {
  const out = [];
  for (let r = -2; r <= 2; r++) for (let a = -2; a <= 2; a++) if (Math.abs(r) + Math.abs(a) <= 2 && open(here[0] + r, here[1] + a)) out.push([here[0] + r, here[1] + a]);
  return out.sort((p, q) => Math.hypot(p[0] - here[0], p[1] - here[1]) - Math.hypot(q[0] - here[0], q[1] - here[1]));
};
const isHere = room => room.right === here[0] && room.ahead === here[1];

let guest = null; // a work asked for by name: it gets a place whatever the color
function planFor(r, a, except) {
  const k = key(r, a);
  if (!plans.has(k)) {
    const taken = new Set(except ? [except.id] : []);
    for (const plan of plans.values()) for (const item of plan) if (item) taken.add(item.work.id);
    const turn = turns.get(k) || 0, found = searching() && r === here[0] && a === here[1];
    const list = (found ? rank(pool, hexFor(r, a), settings.closeness) : rankFor(hexFor(r, a))).filter(x => x.work !== except);
    const asked = guest && r === here[0] && a === here[1] ? guest : null;
    let picked = found ? chooseFound(list, SLOTS.length, turn) : choose(list, SLOTS.length, turn, taken, asked);
    if (found && asked) picked = [asked, ...picked.filter(w => w !== asked)].slice(0, SLOTS.length);
    plans.set(k, hang(picked));
  }
  return plans.get(k);
}
function signs(room) {
  WALLS.forEach(({ next }, i) => {
    const hex = hexFor(room.right + next[0], room.ahead + next[1]);
    room.sign(i, hex && colorName(hex));
    room.shuts[i].visible = !hex;
  });
}
// Builds the rooms around the visitor, nearest first, and takes down those left behind.
// Only one is built per call, so crossing a doorway never drops frames; the next frame carries on.
let unbuilt = false;
function sync() {
  const list = wanted(), keep = new Set(list.map(p => key(...p)));
  for (const [k, room] of rooms) if (!keep.has(k) && !flood) { room.dispose(); rooms.delete(k); }
  let built = false;
  unbuilt = false;
  for (const [r, a] of list) {
    let room = rooms.get(key(r, a));
    if (!room) {
      if (built) { unbuilt = true; continue; }
      built = true;
      const hex = hexFor(r, a);
      room = buildRoom(r, a, hex, inkFor(hex), WALLS.map(({ next }) => open(r + next[0], a + next[1])));
      rooms.set(key(r, a), room);
      scene.add(room.group);
      for (const p of room.pictures) { p.onload = () => stir(); p.onhang = q => hungNow(room, q); }
      signs(room);
      planFor(r, a).forEach((item, i) => { if (item) room.pictures[i].change(item, isHere(room) ? 'l' : 't'); });
    }
    room.pictures.forEach(p => p.resize(isHere(room) ? 'l' : 't'));
  }
  for (const room of rooms.values()) WALLS.forEach(({ next }, i) => {
    const r = room.right + next[0], a = room.ahead + next[1], hex = hexFor(r, a), veil = room.veils[i];
    // A doorway about to close keeps its view until the paint gets there
    veil.mesh.visible = !rooms.has(key(r, a)) && (!!hex || (!!flood && veil.mesh.visible));
    if (hex && !flood) { setPaint(veil.paint, hex, hex); settlePaint(veil.paint); }
  });
  stir();
}
function hungNow(room, picture) {
  if (!isHere(room)) return;
  sound.hangUp(); if (picture.size !== 'l') picture.resize('l');
  if (picture.hung.work === guest) { guest = null; lookAt(picture); }
}

// --- Repainting ---------------------------------------------------------------------------------------------------

let flood = null; // { t }: seconds since the brush touched down
const settle = room => [room, ...room.veils].forEach(x => settlePaint(x.paint));
const SPREAD = 11, reachTime = d => (d / SPREAD) ** 0.8;
const spot = new THREE.Vector3();

function startFlood(hex, from, search = false) {
  if (!search) endSearch('New paint, so the whole collection is back.');
  rooms.forEach(settle);
  // ponytail: one sweep at a time; starting another finishes the first at once
  shared.uFrom.value.copy(from); shared.uSpread.value = 0;
  flood = { t: 0 };
  recolor(hex);
  sound.wake(); sound.sweep(hexToLch(hex));
}
function recolor(hex) {
  base = hex; baseAt = [...here]; plans.clear(); turns.clear();
  for (const room of rooms.values()) {
    const c = hexFor(room.right, room.ahead);
    if (c) { setPaint(room.paint, c, inkFor(c)); room.hex = c; }
    WALLS.forEach(({ next }, i) => { const v = hexFor(room.right + next[0], room.ahead + next[1]); if (v) setPaint(room.veils[i].paint, v, v); });
  }
  dress(); stir();
}
// Rehangs every room for the current color. Each picture waits until the paint reaches it.
function rehang(keep = null) {
  const elapsed = flood ? flood.t : 0;
  sync();
  for (const [r, a] of wanted()) {
    const room = rooms.get(key(r, a));
    if (!room) continue; // it hangs its own pictures once built
    planFor(r, a, keep?.hung.work).forEach((item, i) => {
      const p = room.pictures[i];
      if (p === keep || (!p.next && p.hung?.work === item?.work)) return;
      const d = p.holder.getWorldPosition(spot).distanceTo(shared.uFrom.value);
      p.change(item, isHere(room) ? 'l' : 't', calm.matches ? 0 : Math.max(0, reachTime(d) - elapsed) + (i % 5) * 0.06);
    });
  }
  location.replace('#' + base.slice(1));
}
function repaint(hex, from, keep, search) { startFlood(hex, from, search); rehang(keep); }
const inFront = () => {
  aimCamera();
  return caster.ray.at(Math.min(5.5, cast(0, 0.1).hit?.distance ?? 5.5), new THREE.Vector3());
};
function moreWorks() {
  const k = key(...here), room = rooms.get(k), n = turns.get(k) || 0;
  plans.delete(k); turns.set(k, n + 1);
  planFor(...here).forEach((item, i) => { if (room.pictures[i].hung?.work !== item?.work) room.pictures[i].change(item, 'l', calm.matches ? 0 : i * 0.09); });
  sound.wake(); stir();
}

// --- Interface ----------------------------------------------------------------------------------------------------

const say = (() => {
  let timer;
  return (text, seconds = 7) => { $('hint').textContent = text; clearTimeout(timer); timer = setTimeout(() => { $('hint').textContent = ''; }, seconds * 1000); };
})();
const matches = hex => { const n = countMatches(works, hex, settings.closeness); return n ? `${n} work${n === 1 ? '' : 's'} in this color` : 'No match: the nearest works'; };
function label(hex) {
  $('name').textContent = colorName(hex);
  $('count').textContent = searching() && hex === hereHex() ? pool.length > SLOTS.length ? `${SLOTS.length} of the ${pool.length.toLocaleString('en-US')} found hang here` : `${pool.length} found, hanging here` : matches(hex);
  $('rehang').textContent = searching() ? 'Hang more of these' : 'Hang other works';
  $('rehang').disabled = searching() && pool.length <= SLOTS.length;
}
function dress() {
  const hex = hereHex(), ink = inkFor(hex);
  root.style.setProperty('--wall', hex); root.style.setProperty('--ink', ink); root.style.setProperty('--patch', patchFor(hex));
  document.querySelector('meta[name=theme-color]').content = hex;
  label(hex); $('exact').value = hex; loadBrush();
  box?.show(hex, ink);
}
// The cursor is a drawn brush, loaded with the paint of the room you stand in, or the color it is over.
// It is a native cursor image, so it never lags behind the hand.
let loaded = '';
function loadBrush(tip = wetShade(hereHex())) {
  const wall = hereHex(), ink = inkFor(wall);
  if (loaded === tip + wall) return;
  loaded = tip + wall;
  const bristles = 'M2 2C8 1.5 17 4 18.5 10.5L10.5 18.5C4 17 1.5 8 2 2Z', ferrule = 'M18.5 10.5L21.5 14.5 14.5 21.5 10.5 18.5Z', handle = 'M21.5 14.5L29.5 25.5Q31 30.5 25.5 29.5L14.5 21.5Z';
  const draw = splash => `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="${bristles}${ferrule}${handle}${splash}" stroke="${wall}" stroke-width="4.5"/><path d="${handle}" fill="${ink}" stroke="${ink}"/><path d="${ferrule}" fill="${wall}" stroke="${ink}" stroke-width="1.6"/><path d="${bristles}" fill="${tip}" stroke="${ink}" stroke-width="1.6"/><path d="${splash}" stroke="${ink}" stroke-width="2"/></svg>`;
  const cursor = (splash, plain) => `url("data:image/svg+xml,${encodeURIComponent(draw(splash))}") 2 2, ${plain}`;
  root.style.setProperty('--brush', cursor('', 'default'));
  root.style.setProperty('--brush-on', cursor('M22 4.5L26 3M23.5 9L28 9.5M4.5 22L3 26M9 23.5L9.5 28', 'pointer')); // little splashes: this can be clicked
}
let box = null, finder = null;
box = new Paintbox($('paints'), {
  count: hex => countMatches(works, hex, settings.closeness),
  hover: hex => { label(hex || hereHex()); loadBrush(hex || undefined); if (hex && matchMedia('(hover: hover)').matches) sound.dab(hexToLch(hex)); },
  start: hex => startFlood(hex, inFront()),
  drag: recolor,
  commit: hex => { if (hex !== base) recolor(hex); rehang(); },
});

// --- Searching ----------------------------------------------------------------------------------------------------

// The liveliest color that still fills a room with these works
function commonColor(list) {
  let best = null, most = -1;
  for (const w of list.slice(0, 24)) for (const [c, share] of w.colors.slice(0, 3)) {
    const n = Math.min(SLOTS.length, countMatches(list, '#' + c, settings.closeness)) * (0.15 + Math.min(0.13, hexToLch('#' + c).C) * 14) + share;
    if (n > most) { most = n; best = '#' + c; }
  }
  return best;
}
function hangFound(list) {
  leave(); pool = list.length ? list : works; guest = null;
  if (!list.length) { label(hereHex()); return; }
  const enough = countMatches(list, hereHex(), settings.closeness) >= Math.min(SLOTS.length, list.length * 0.4);
  repaint(enough ? hereHex() : commonColor(list), inFront(), null, searching());
}
// Moving on ends a search: what was found stays on the walls it was hung on, everywhere else has the whole collection
function endSearch(why) {
  if (!searching() && !finder?.picks.length) return false;
  finder.put([]); pool = works; label(hereHex()); say(why);
  return true;
}
function visit(work) {
  leave(); halt(); path = []; target = null;
  const up = rooms.get(key(...here)).pictures.find(p => p.hung?.work === work && !p.next);
  if (up) { lookAt(up); return; }
  guest = work;
  const vivid = ([c, share]) => share * (0.25 + hexToLch('#' + c).C * 6);
  repaint('#' + work.colors.reduce((a, b) => (vivid(b) > vivid(a) ? b : a))[0], inFront(), null, searching() && pool.includes(work));
}
finder = new Finder(makeIndex(works), {
  change: hangFound, visit, open: () => { leave(); panel(false); sound.wake(); },
  close: () => { if (searching()) say('Your search hangs in this room. Walk through a doorway or pick a paint, and the whole collection is back.', 10); },
});

const KNOBS = ['closeness', 'line', 'speed', 'volume'];
let rematch;
function apply(id) {
  if (id === 'line') shared.uLine.value = settings.line;
  if (id === 'volume') sound.setVolume(settings.volume);
  if (id === 'closeness') { label(hereHex()); clearTimeout(rematch); rematch = setTimeout(() => { box.recount(); plans.clear(); turns.clear(); shared.uFrom.value.set(eye.x, 1.6, eye.z); rehang(viewing); }, 180); }
  stir();
}
const showKnobs = () => KNOBS.forEach(id => { $(id).value = settings[id]; });
KNOBS.forEach(id => $(id).addEventListener('input', () => { settings[id] = +$(id).value; store.set(settings); sound.wake(); apply(id); }));
$('exact').addEventListener('change', () => repaint($('exact').value, inFront(), viewing));
$('panel').addEventListener('submit', e => e.preventDefault());
const panel = on => { $('panel').hidden = !on; $('settings').setAttribute('aria-expanded', on); };
$('settings').onclick = () => panel($('panel').hidden);
$('rehang').onclick = moreWorks;
$('surprise').onclick = () => surprise(inFront());
function surprise(from) {
  let hex;
  do {
    const c = works[Math.floor(Math.random() * works.length)].colors;
    hex = '#' + c[Math.floor(Math.random() * Math.min(4, c.length))][0];
  } while (hexToLch(hex).C < 0.05 || Math.abs(hexToLch(hex).h - hexToLch(base).h) < 25);
  repaint(hex, from);
}
let night = false;
function afterHours(on) {
  night = on; $('night').setAttribute('aria-pressed', on); sound.wake(); sound.chime(); stir();
  if (on) say(matchMedia('(hover: hover)').matches ? 'The lights are off. Your pointer is the flashlight.' : 'The lights are off. Touch to aim the flashlight.');
}
$('night').onclick = () => afterHours(!night);

let undo = null, undoTimer;
const forget = () => { undo = null; $('reset').textContent = 'Start over'; };
$('reset').onclick = () => {
  clearTimeout(undoTimer);
  const go = s => {
    leave(); halt(); path = []; night = s.night; $('night').setAttribute('aria-pressed', night);
    finder.toggle(false); guest = null;
    Object.assign(settings, s.settings); store.set(settings); showKnobs();
    shared.uLine.value = settings.line; sound.setVolume(settings.volume);
    Object.assign(eye, s.eye); arrive(); box.recount();
    finder.put(s.picks); pool = s.picks.length && finder.works.length ? finder.works : works;
    repaint(s.hex, new THREE.Vector3(eye.x, 0, eye.z - 1), null, true);
  };
  if (undo) { go(undo); forget(); return; }
  const was = { picks: finder.picks, night, settings: { ...settings }, eye: { ...eye, y: EYE }, hex: hereHex() }, [cx, cz] = roomCenter(...here);
  go({ picks: [], night: false, settings: DEFAULTS, eye: { x: cx, z: cz + 4.6, y: EYE, yaw: 0, pitch: 0 }, hex: START });
  undo = was; $('reset').textContent = 'Undo';
  undoTimer = setTimeout(forget, 12000);
};

// --- Looking at a picture -----------------------------------------------------------------------------------------

let viewing = null, target = null, path = [], dip = null, pixels = null;
const TOLD = { work: 'About this work', artist: 'About the artist', wiki: 'About the artist', made: 'How it was made' };
function tag(text, content) { const e = document.createElement(text); e.textContent = content; return e; }
// The longer texts arrive after the museum has opened
const texts = fetch('./art/texts.json').then(r => r.json()).catch(() => ({}));
const seek = (type, label) => Object.assign(tag('button', label), { type: 'button', title: `Show everything here: ${label}`, onclick: () => finder.set([{ type, label }]) });
async function fillStory(work) {
  const { about = '', source, link: href, photo } = (await texts)[work.id] || {}, card = $('card'), from = $('source');
  if (viewing?.hung.work !== work) return;
  card.querySelector('h3').textContent = TOLD[source] || '';
  $('about').replaceChildren(...about.split('\n').filter(Boolean).map(p => tag('p', p)));
  const link = (text, href) => Object.assign(tag('a', text), { href, target: '_blank', rel: 'noopener' });
  if (href) from.replaceChildren('Excerpt from ', link('Wikipedia', href), ', ', link('CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/'));
  else if (source === 'work' && work.museum.startsWith('Cleveland')) from.replaceChildren('Excerpt from the Cleveland Museum of Art');
  else if (source === 'work' || source === 'artist') from.replaceChildren('Excerpt from the Art Institute of Chicago, ', link('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'));
  else from.replaceChildren();
  if (photo) from.append(tag('span', from.childNodes.length ? '. ' : ''), 'Image: ', link('Wikimedia Commons', photo.page), ` (${photo.name}), `, link(photo.license, photo.terms), ', resized');
  if (viewing.hung.work === work) hangCard();
}
function fillCard(work, at, picture) {
  const card = $('card');
  card.querySelector('h2').textContent = work.title;
  $('by').replaceChildren(work.by === work.artist && work.artist !== 'Unknown artist' ? seek('artist', work.artist) : work.by); $('by').className = work.by.length > 70 ? 'many' : ''; $('life').textContent = work.life;
  $('facts').replaceChildren(...[['Date', work.date], ['Place', work.place], ['Made of', work.medium], ['Size', work.size], ['Hangs in', work.museum]]
    .filter(([, value]) => value).flatMap(([name, value]) => {
      const dd = tag('dd', value);
      if (name === 'Hangs in') dd.replaceChildren(seek('museum', value), work.city ? tag('span', work.city) : '');
      return [tag('dt', name), dd];
    }));
  card.querySelector('h3').textContent = ''; $('about').replaceChildren(); $('source').replaceChildren();
  card.querySelector('.foot a').href = work.url;
  $('palette').replaceChildren(...work.colors.slice(0, 6).map(([hex]) => {
    const b = document.createElement('button');
    b.style.background = '#' + hex; b.setAttribute('aria-label', 'Repaint in ' + colorName('#' + hex)); b.title = colorName('#' + hex);
    b.onclick = () => repaint('#' + hex, at, picture);
    return b;
  }));
  $('story').scrollTop = 0;
}
const GAP = 46; // between the frame and its label, in pixels: the drawn cord spans it
function lookAt(picture) {
  halt();
  const at = picture.holder.getWorldPosition(new THREE.Vector3()), { work } = picture.hung, card = $('card');
  if (viewing !== picture || card.dataset.work !== String(work.id)) { fillCard(work, at, picture); card.dataset.work = work.id; card.classList.remove('hung'); viewing = picture; fillStory(work); }
  card.hidden = false;
  document.body.classList.add('looking');
  hangCard();
  path = route(eye.x, eye.z, target.x, target.z);
  panel(false); say('');
  pixels = null;
}
// The picture and its label are framed as one group, and the lens shifts to put each in its place
function hangCard() {
  const { out } = WALLS[viewing.slot.wall], { w, h, y } = viewing.hung, at = viewing.holder.getWorldPosition(new THREE.Vector3()), card = $('card');
  const narrow = innerWidth <= 860 && innerHeight > innerWidth;
  const tan = Math.tan(camera.fov * Math.PI / 360), below = narrow ? 0.5 : 0, room = narrow ? innerWidth : innerWidth - card.offsetWidth - GAP - 40;
  const far = Math.min(HALF * 1.6, Math.max(1.1, h * 1.24 / (2 * tan * (1 - below)), w * (narrow ? 1.2 : 1.06) / (2 * tan * camera.aspect * room / innerWidth)));
  const px = innerHeight / (2 * tan * far), wide = w * px, tall = h * px;
  let side = 0;
  if (narrow) card.style.left = card.style.top = '';
  else {
    const left = (innerWidth - wide - GAP - card.offsetWidth) / 2, top = Math.max(8, Math.min(innerHeight - card.offsetHeight - 16, (innerHeight - Math.max(tall, card.offsetHeight)) / 2));
    side = 1 - (2 * left + wide) / innerWidth;
    card.style.left = left + wide + GAP + 'px'; card.style.top = top + 'px';
    // The cord is tied inside the frame's height, however small the picture
    card.style.setProperty('--tie', Math.max(26, (innerHeight - tall) / 2 + Math.min(40, tall / 2) - top) + 'px');
  }
  target = { x: at.x - out[0] * far, z: at.z - out[1] * far, y, yaw: Math.atan2(-out[0], -out[1]), pitch: 0, right: side, up: below };
  stir();
}
function leave() {
  if (!viewing) return;
  viewing = null; target = null; path = []; dip = null;
  $('card').hidden = true; $('brush').hidden = true;
  document.body.classList.remove('looking');
  stir();
}
$('back').onclick = () => { leave(); stage.focus({ preventScroll: true }); };
// Reads the picture's color under the brush, averaged over a small spot. The image is stored upside down.
function sample(uv) {
  const img = viewing.uniforms.uMap.value.image;
  if (pixels?.img !== img) {
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    pixels = { img, g };
  }
  const n = 5, x = Math.max(0, Math.min(img.width - n, Math.round(uv.x * img.width - n / 2))), y = Math.max(0, Math.min(img.height - n, Math.round(uv.y * img.height - n / 2)));
  const d = pixels.g.getImageData(x, y, n, n).data, sum = [0, 0, 0];
  for (let i = 0; i < d.length; i++) if (i % 4 < 3) sum[i % 4] += d[i] / (n * n * 255);
  return rgbToHex(sum);
}
// From picture to picture around the room, in the order they hang
function neighbor(step) {
  const list = rooms.get(key(...here)).pictures.filter((p, i, all) => p.hung || all[i] === viewing);
  list.sort((a, b) => a.slot.wall - b.slot.wall || a.slot.at - b.slot.at);
  lookAt(list[(list.indexOf(viewing) + step + list.length) % list.length]);
}
function nearest() {
  let best = null, least = Infinity;
  for (const p of rooms.get(key(...here)).pictures) {
    if (!p.hung) continue;
    p.holder.getWorldPosition(spot);
    const turn = Math.atan2(eye.x - spot.x, eye.z - spot.z) - eye.yaw, off = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
    const cost = off * 4 + Math.hypot(spot.x - eye.x, spot.z - eye.z);
    if (cost < least) { least = cost; best = p; }
  }
  if (best) lookAt(best);
}

// --- Pointer and keys ---------------------------------------------------------------------------------------------

const caster = new THREE.Raycaster();
function cast(x, y) {
  caster.setFromCamera({ x, y }, camera);
  const list = [];
  for (const room of rooms.values()) {
    if (Math.abs(room.right - here[0]) + Math.abs(room.ahead - here[1]) > 1) continue;
    list.push(room.solid, ...room.things, ...room.shuts.filter(s => s.visible).map(s => s.children[0]), ...room.pictures.filter(p => p.hung).map(p => p.face));
  }
  const hit = caster.intersectObjects(list, false)[0];
  return { hit, picture: hit?.object.userData.picture, name: hit?.object.name };
}
const castAt = e => cast(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
const torch = (x, y) => { const s = renderer.getPixelRatio(); shared.uTorch.value.set(x * s, (innerHeight - y) * s); if (night) stir(); };

// Dragging steers the gaze: a mouse turns the view the way it moves, a finger pulls the scene along.
// The turn is spread over the next few frames, and a flick glides on after release.
const turning = { yaw: 0, pitch: 0, glide: false };
const halt = () => { turning.yaw = turning.pitch = 0; turning.glide = false; };
let press = null, hover = null;
stage.addEventListener('pointerdown', e => {
  if (e.button || press) return;
  sound.wake(); torch(e.clientX, e.clientY);
  finder.toggle(false); $('query').blur();
  stage.setPointerCapture(e.pointerId);
  halt();
  press = { id: e.pointerId, at: e.timeStamp, vx: 0, vy: 0, x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false };
});
stage.addEventListener('pointermove', e => {
  torch(e.clientX, e.clientY);
  if (!press) { if (e.pointerType === 'mouse') hover = e; stir(1); return; }
  if (e.pointerId !== press.id) return;
  if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 7) return;
  if (!press.moved) { press.moved = true; leave(); path = []; target = null; }
  const mouse = e.pointerType === 'mouse', turn = 2 * Math.tan(camera.fov * Math.PI / 360) / innerHeight * (mouse ? -1.5 : 1);
  const dx = (e.clientX - press.lastX) * turn, dy = (e.clientY - press.lastY) * turn, dt = Math.max(1, e.timeStamp - press.at) / 1000;
  turning.yaw += dx; turning.pitch += dy;
  press.vx += (dx / dt - press.vx) * 0.4; press.vy += (dy / dt - press.vy) * 0.4;
  press.lastX = e.clientX; press.lastY = e.clientY; press.at = e.timeStamp;
  stir();
});
stage.addEventListener('pointerup', e => {
  if (e.pointerId !== press?.id) return;
  const { moved, vx, vy, at } = press; press = null;
  if (!moved) { click(castAt(e)); return; }
  hover = e.pointerType === 'mouse' ? e : null;
  if (!calm.matches && e.timeStamp - at < 60) {
    const cap = v => Math.max(-0.5, Math.min(0.5, v * 0.14));
    turning.yaw += cap(vx); turning.pitch += cap(vy); turning.glide = true;
  }
  stir();
});
stage.addEventListener('pointercancel', () => { press = null; });
stage.addEventListener('pointerleave', () => { hover = null; dip = null; loadBrush(); $('brush').hidden = true; });

function click({ hit, picture, name }) {
  if (!hit) return;
  if (picture) {
    if (picture === viewing) { if (picture.bare === 1) repaint(sample(hit.uv), hit.point, picture); return; }
    lookAt(picture);
    return;
  }
  if (viewing) { leave(); return; }
  if (name === 'clock') afterHours(!night);
  else if (name === 'ladder') surprise(hit.point);
  else if (name === 'vase') sound.ting();
  else if (name === 'shut') { sound.knock(); say(`Painted shut. There is no ${hit.object.userData.lighter ? 'lighter' : 'darker'} room than this.`); }
  else if (name === 'bench' || name === 'chair') {
    const p = hit.object.getWorldPosition(new THREE.Vector3()), [cx, cz] = roomCenter(...roomAt(p.x, p.z));
    const [x, z] = keepInside(p.x, p.z, open);
    target = { x, z, y: 1.12, yaw: Math.atan2(p.x - cx, p.z - cz), pitch: 0.04 }; // sit down, facing the room
    path = route(eye.x, eye.z, x, z);
  } else if (hit.point.y < 0.05) { path = route(eye.x, eye.z, hit.point.x, hit.point.z); target = null; }
  stir();
}
stage.addEventListener('wheel', e => {
  e.preventDefault(); leave(); path = []; target = null;
  push -= Math.sign(e.deltaY) * Math.min(1.2, Math.abs(e.deltaY) / 90); push = Math.max(-3, Math.min(3, push)); stir();
}, { passive: false });
let push = 0;

const held = new Set();
const WALK = { KeyW: 1, KeyS: 1, KeyA: 1, KeyD: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1 };
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape') { if (!$('panel').hidden) panel(false); else leave(); return; }
  if (e.key === '/' && !e.target.matches('input')) { e.preventDefault(); $('query').focus(); return; }
  if (e.target.matches('input') || (e.target.id === 'story' && /^(Arrow(Up|Down)|Page|Home|End)/.test(e.key))) return;
  if (viewing && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) { neighbor(e.code === 'ArrowLeft' ? -1 : 1); e.preventDefault(); return; }
  if (WALK[e.code]) { sound.wake(); held.add(e.code); leave(); path = []; target = null; e.preventDefault(); stir(); }
  else if (e.code === 'KeyE') nearest();
});
addEventListener('keyup', e => held.delete(e.code));
addEventListener('blur', () => held.clear());

// --- Every frame --------------------------------------------------------------------------------------------------

function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 0.8 ? 76 : 62;
  camera.updateProjectionMatrix();
  renderer.getDrawingBufferSize(shared.uScreen.value);
  if (viewing) lookAt(viewing);
  stir();
}
addEventListener('resize', resize);

let toured = false;
function arrive() {
  const [r, a] = roomAt(eye.x, eye.z);
  if (r === here[0] && a === here[1]) return;
  here = [r, a];
  const left = endSearch('You walked on from your search, so the whole collection is back.');
  sync(); dress();
  sound.chord(hexToLch(hereHex()));
  location.replace('#' + hereHex().slice(1));
  if (!toured && !left) { toured = true; say('Every doorway leads to a neighboring color. The first room looks ahead to lighter paint, back to darker, and sideways to new hues.', 9); }
}
let walked = 0, stuck = 0;
function move(dt) {
  const pace = 3.1 * settings.speed;
  let dx = 0, dz = 0, busy = false;
  const on = (...codes) => codes.some(c => held.has(c));
  const turn = on('ArrowLeft') - on('ArrowRight'), ahead = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'), side = on('KeyD') - on('KeyA');
  if (turn || ahead || side) {
    busy = true;
    eye.yaw += turn * dt * 1.9;
    const n = pace * dt / Math.max(1, Math.hypot(ahead, side)), s = Math.sin(eye.yaw), c = Math.cos(eye.yaw);
    dx = (-s * ahead + c * side) * n; dz = (-c * ahead - s * side) * n;
  }
  if (Math.abs(turning.yaw) + Math.abs(turning.pitch) > 0.0003) {
    const n = calm.matches ? 1 : 1 - Math.exp(-dt * (turning.glide ? 7 : 24));
    eye.yaw += turning.yaw * n; eye.pitch = Math.max(-0.9, Math.min(0.9, eye.pitch + turning.pitch * n));
    turning.yaw *= 1 - n; turning.pitch *= 1 - n; busy = true;
  }
  if (Math.abs(push) > 0.01) {
    const n = push * (1 - Math.exp(-dt * 7)); push -= n; busy = true;
    dx -= Math.sin(eye.yaw) * n; dz -= Math.cos(eye.yaw) * n;
  }
  if (path.length) {
    busy = true;
    const [x, z] = path[0], gap = Math.hypot(x - eye.x, z - eye.z), last = path.length === 1;
    if (gap < (last ? 0.004 : 0.35)) path.shift();
    else {
      const n = calm.matches && last ? gap : Math.min(gap, dt * (last ? Math.min(pace * 1.35, gap * 4.2) : pace * 1.35));
      dx += (x - eye.x) / gap * n; dz += (z - eye.z) / gap * n;
    }
  }
  if (dx || dz) {
    const [x, z] = keepInside(eye.x + dx, eye.z + dz, open), got = Math.hypot(x - eye.x, z - eye.z);
    stuck = got < Math.hypot(dx, dz) * 0.2 ? stuck + dt : 0;
    if (stuck > 0.4) { path = []; stuck = 0; }
    eye.x = x; eye.z = z; walked += got;
    if (walked > 0.78) { walked = 0; sound.step(0.8 + Math.random() * 0.3); }
    arrive();
  }
  const y = target ? target.y : EYE, ease = calm.matches ? 1 : 1 - Math.exp(-dt * 4);
  if (Math.abs(y - eye.y) > 0.0005) { eye.y += (y - eye.y) * ease; busy = true; }
  if (target) {
    const turnBy = Math.atan2(Math.sin(target.yaw - eye.yaw), Math.cos(target.yaw - eye.yaw)), tip = target.pitch - eye.pitch;
    if (Math.abs(turnBy) + Math.abs(tip) > 0.0005) { eye.yaw += turnBy * ease; eye.pitch += tip * ease; busy = true; }
  }
  for (const k of ['right', 'up']) {
    const gap = (target?.[k] || 0) - lens[k];
    if (Math.abs(gap) > 0.0005) { lens[k] += gap * ease; busy = true; }
  }
  return busy;
}
function aimCamera() {
  camera.position.set(eye.x, eye.y, eye.z); camera.rotation.set(eye.pitch, eye.yaw, 0);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  camera.projectionMatrix.elements[8] = lens.right; camera.projectionMatrix.elements[9] = -lens.up;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
function pointAt() {
  const e = hover;
  if (!e || press) return;
  const { hit, picture, name } = castAt(e);
  const on = viewing && picture === viewing && viewing.bare === 1;
  if (!on) loadBrush();
  stage.className = on ? 'point' : picture || (name && !viewing) ? 'point' : '';
  $('brush').hidden = !on;
  if (!on) { dip = null; return; }
  const hex = sample(hit.uv);
  $('brush').style.transform = `translate(${Math.min(e.clientX, innerWidth - 230)}px, ${Math.min(e.clientY, innerHeight - 80)}px)`;
  if (hex !== dip) {
    dip = hex; loadBrush(hex); $('brush').style.setProperty('--dip', hex);
    $('brush').querySelector('b').textContent = colorName(hex); $('brush').querySelector('span').textContent = matches(hex);
  }
}
let before = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - before) / 1000); before = now;
  if (unbuilt) sync();
  let busy = move(dt);
  if (flood) {
    busy = true; flood.t += dt;
    shared.uSpread.value = calm.matches ? 1e3 : SPREAD * flood.t ** 1.25;
    // Signs and doors change as the paint passes over them
    for (const room of rooms.values()) if (!room.group.userData.signed || room.group.userData.signed !== flood) {
      if (shared.uSpread.value > room.group.position.distanceTo(shared.uFrom.value)) { room.group.userData.signed = flood; if (open(room.right, room.ahead)) signs(room); }
    }
    if (shared.uSpread.value > 46 && !box.held) { shared.uSpread.value = 1e3; rooms.forEach(settle); flood = null; rooms.forEach(r => { if (open(r.right, r.ahead)) signs(r); }); sync(); }
  }
  for (const room of rooms.values()) for (const p of room.pictures) if (p.update(dt, calm.matches)) busy = true;
  const dark = night ? 1 : 0;
  if (shared.uNight.value !== dark) { busy = true; const s = calm.matches ? 1 : dt * 1.6; shared.uNight.value = dark ? Math.min(1, shared.uNight.value + s) : Math.max(0, shared.uNight.value - s); }
  // The label goes up once the visitor stands before the picture
  if (viewing && !path.length && Math.abs(lens.right - target.right) + Math.abs(lens.up - target.up) < 0.03) $('card').classList.add('hung');
  if (busy) stir();
  if (dirty > 0) { // an empty gallery costs nothing: draw only when something changed
    dirty--;
    aimCamera();
    pointAt();
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
}

resize(); showKnobs(); shared.uLine.value = settings.line; sound.setVolume(settings.volume);
shared.uTorch.value.copy(shared.uScreen.value).multiplyScalar(0.5);
dress(); sync();
say(matchMedia('(hover: hover)').matches ? 'Click a picture to step up to it. Click the floor to walk, drag to look around.' : 'Tap a picture to step up to it. Tap the floor to walk, drag to look around.', 12);
if (import.meta.env.DEV) window.museum = { eye, camera, rooms, renderer, works, get here() { return here; }, get base() { return base; }, get viewing() { return viewing; }, get flood() { return flood; }, lookAt, repaint };
requestAnimationFrame(frame);
