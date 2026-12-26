import { hexToRgb, rgbToLab } from './color.js';

// Turns each work's palette into OKLab once, so matching thousands of times stays cheap.
export function prepare(works) {
  for (const w of works) w.labs = w.colors.map(([hex, share]) => [...rgbToLab(hexToRgb(hex)), share]);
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
// Picks `n` works: the matches first, starting `turn` hangings down the list and coming round again.
// If a color is rare, the nearest works fill the walls. `taken` holds ids already on show next door.
export function choose(ranked, n, turn = 0, taken = new Set()) {
  const matching = ranked.filter(r => r.score >= ENOUGH).length;
  const pool = ranked.slice(0, Math.max(matching, n * 2)).map(r => r.work);
  const start = (turn * n) % pool.length;
  const queue = [...pool.slice(start), ...pool.slice(0, start)];
  const fresh = queue.filter(w => !taken.has(w.id));
  return [...fresh, ...queue.filter(w => taken.has(w.id))].slice(0, n);
}
