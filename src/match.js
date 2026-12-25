import { hexToRgb, rgbToLab } from './color.js';

// Turns each work's palette into OKLab once, so matching thousands of times stays cheap.
export function prepare(works) {
  for (const w of works) w.labs = w.colors.map(([hex, share]) => [...rgbToLab(hexToRgb(hex)), share]);
  return works;
}
// How much of the picture is this color, from 0 to 1. Hue counts more than lightness, as it does to the eye.
// `reach` is how far a color may be from the paint and still count.
export function likeness(work, [L, a, b], reach) {
  let sum = 0;
  for (const [l, x, y, share] of work.labs) {
    sum += share * Math.exp(-((l - L) ** 2 + 3.2 * ((x - a) ** 2 + (y - b) ** 2)) / (reach * reach));
  }
  return sum;
}
export const ENOUGH = 0.22; // a work "matches" when about a quarter of it is this color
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
