import { hexToRgb, rgbToLab } from './color.js';

// Turns each work's palette into OKLab once, so matching thousands of times stays cheap.
export function prepare(works) {
  for (const w of works) { w.labs = w.colors.map(([hex, share]) => [...rgbToLab(hexToRgb(hex)), share]); w.kin = kin(w); }
  return works;
}
// How much of the picture is this color, from 0 to about 2. Hue counts most, then lightness, then how vivid the color is.
// A vivid color catches the eye from a smaller patch (a red cloak makes a red picture), so its share counts for more.
// `reach` is how far a color may be from the paint and still count.
export function likeness(work, [L, a, b], reach) {
  const vivid = Math.hypot(a, b), eye = 1 + Math.min(1.2, vivid / 0.1);
  let sum = 0;
  for (const [l, x, y, share] of work.labs) {
    const strong = Math.hypot(x, y), paler = strong - vivid;
    const turned = Math.max(0, (x - a) ** 2 + (y - b) ** 2 - paler ** 2); // what is left of the difference is hue
    const colored = vivid < 0.03 ? 1 : Math.min(1, Math.max(0, (strong / vivid - 0.3) / 0.4)); // gray is no kind of blue
    sum += share * colored * Math.exp(-(0.8 * (l - L) ** 2 + (paler < 0 ? 1 : 0.5) * paler ** 2 + 5 * turned) / (reach * reach));
  }
  return sum * eye;
}
export const ENOUGH = 0.15; // from here on a work "matches"
export const reachFor = closeness => 0.17 - closeness * 0.12; // closeness 0 (loose) to 1 (strict)

export function rank(works, hex, closeness) {
  const lab = rgbToLab(hexToRgb(hex)), reach = reachFor(closeness);
  return works.map(work => ({ work, score: likeness(work, lab, reach) })).sort((p, q) => q.score - p.score);
}
export function countMatches(works, hex, closeness) {
  const lab = rgbToLab(hexToRgb(hex)), reach = reachFor(closeness);
  return works.reduce((n, w) => n + (likeness(w, lab, reach) >= ENOUGH), 0);
}
// Works that would look alike side by side share one of these: the artist, the title, the subject, or an unusual kind of work.
const SUBJECTS = [/madonna|virgin|holy family|holy conversation|our lady|maest/, /annunciation/, /crucifi|\bcross\b|calvary|golgotha/, /lamentation|piet|entombment|deposition|descent from|dead christ/, /adoration|nativity|\bmagi\b/,
  /supper|emmaus/, /resurrection|ascension|transfiguration|assumption|coronation/, /\b(saint|saints|st)\b/, /judith|salome|holofernes|baptist/, /\bvenus\b/, /self.?portrait/, /flower|iris|roses|bouquet|poppies|blossom|vase/, /still life|apples|fruit/,
  /water lil/, /haystack|stacks|harvest|wheat/, /bather|bathing/, /susanna/, /dana[eë]/, /lucretia/, /last judg|apocalypse/, /composition|suprematis|square/, /\bmount |fuji|mountain/, /\bsea\b|ships?\b|boat|harbou?r/, /dancer|ballet/, /\bhorse/];
const plain = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function kin(w) {
  const title = plain(w.title), kind = w.kind || '';
  const place = w.artist === 'Unknown artist' ? plain(`${w.place || ''} ${w.by || ''} ${w.life || ''}`).match(/teotihuac|india|iran|tibet|egypt|china|chinese|japan|korea|peru|turkey|nepal/)?.[0] : '';
  return [
    ...(/fragment|mural/.test(title) ? ['fragment'] : []), ...(place ? ['from ' + place] : []),
    ...(w.artist && w.artist !== 'Unknown artist' ? ['by ' + w.artist] : []), 'title ' + title.replace(/[^a-z0-9]+/g, ' ').trim(),
    ...SUBJECTS.flatMap((s, i) => (s.test(title) ? ['subject ' + i] : [])),
    ...(kind && !/^(Oil painting|Painting|Tempera)$/.test(kind) ? ['kind ' + (/Print|Drawing|Ink|Watercolor/.test(kind) ? 'paper' : kind)] : []),
  ];
}
// Takes from `queue` into `out` until there are `n`, leaving out whatever is like something already there
function pickVaried(queue, out, n, { artists = true, genres = Infinity } = {}) {
  const seen = new Set(out.flatMap(w => w.kin)), count = new Map(), clash = k => seen.has(k) && (artists || !k.startsWith('by '));
  for (const w of out) for (const g of w.genres || []) count.set(g, (count.get(g) || 0) + 1);
  for (const w of queue) {
    if (out.length >= n) break;
    if (out.includes(w) || w.kin.some(clash) || (w.genres || []).some(g => (count.get(g) || 0) >= genres)) continue;
    out.push(w); w.kin.forEach(k => seen.add(k)); (w.genres || []).forEach(g => count.set(g, (count.get(g) || 0) + 1));
  }
  return out;
}
// Picks `n` works that differ from each other: the matches first, starting `turn` hangings down the list and coming round again.
// If a color is rare, the nearest works fill the walls. `taken` holds ids already on show next door, `first` a work that must hang.
export function choose(ranked, n, turn = 0, taken = new Set(), first = null) {
  const matching = ranked.filter(r => r.score >= ENOUGH).length;
  const pool = ranked.slice(0, Math.max(matching, n * 2)).map(r => r.work);
  const start = (turn * n) % pool.length;
  const fresh = [...pool.slice(start), ...pool.slice(0, start)].filter(w => !taken.has(w.id)), out = first ? [first] : [];
  pickVaried(fresh, out, n, { genres: 2 });
  pickVaried(fresh, out, n);
  if (out.length < n) pickVaried(ranked.map(r => r.work).filter(w => !taken.has(w.id)), out, n);
  return out;
}
// What a search found, `n` at a time and each once. As varied as it can be: a search for one artist has only that artist.
export function chooseFound(ranked, n, turn = 0) {
  let left = ranked.map(r => r.work), page = [];
  for (let t = turn % Math.ceil(left.length / n); t >= 0; t--) {
    page = pickVaried(left, [], n, { genres: 2 });
    pickVaried(left, page, n); pickVaried(left, page, n, { artists: false });
    for (const w of left) if (page.length < n && !page.includes(w)) page.push(w);
    left = left.filter(w => !page.includes(w));
  }
  return page;
}
