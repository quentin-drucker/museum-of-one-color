// The floor plan: square rooms on an endless grid, a doorway in the middle of every wall. Meters.
export const HALF = 6.5, TALL = 4.7, WALL = 0.5, PITCH = HALF * 2 + WALL;
export const DOOR = 1.3, DOOR_TALL = 3.15, BODY = 0.35, CORNER = 4.95;
// Each wall: outward direction, the direction that is "right" when you face it, and the room beyond (right, ahead).
export const WALLS = [
  { out: [0, -1], along: [1, 0], next: [0, 1] },
  { out: [1, 0], along: [0, 1], next: [1, 0] },
  { out: [0, 1], along: [-1, 0], next: [0, -1] },
  { out: [-1, 0], along: [0, -1], next: [-1, 0] },
];
export const roomAt = (x, z) => [Math.round(x / PITCH), Math.round(-z / PITCH)];
export const roomCenter = (right, ahead) => [right * PITCH, -ahead * PITCH];

// Keeps a walker inside the walls. `open(right, ahead)` says whether a room exists.
export function keepInside(x, z, open) {
  const [r, a] = roomAt(x, z), [cx, cz] = roomCenter(r, a);
  let u = x - cx, v = z - cz;
  const room = HALF - BODY, gap = DOOR - BODY;
  const inU = Math.abs(u) > room, inV = Math.abs(v) > room;
  if (inU && (Math.abs(v) > gap + (Math.abs(u) - room) || !open(r + Math.sign(u), a))) u = Math.sign(u) * room;
  if (inV && (Math.abs(u) > gap + (Math.abs(v) - room) || !open(r, a - Math.sign(v)))) v = Math.sign(v) * room;
  if (Math.abs(u) > CORNER && Math.abs(v) > CORNER) { // furniture stands in the corners
    if (Math.abs(u) < Math.abs(v)) u = Math.sign(u) * CORNER; else v = Math.sign(v) * CORNER;
  }
  if (Math.abs(u) > room) v = Math.max(-gap, Math.min(gap, v));
  if (Math.abs(v) > room) u = Math.max(-gap, Math.min(gap, u));
  return [cx + u, cz + v];
}

// The way from one spot to another: through the middle of each doorway in between, then to the spot itself.
export function route(fromX, fromZ, x, z) {
  let [r, a] = roomAt(fromX, fromZ);
  const [r2, a2] = roomAt(x, z), path = [];
  while (r !== r2 || a !== a2) {
    const [cx, cz] = roomCenter(r, a), ds = Math.sign(r2 - r), da = ds ? 0 : Math.sign(a2 - a);
    path.push([cx + ds * PITCH / 2, cz - da * PITCH / 2]);
    r += ds; a += da;
  }
  return [...path, [x, z]];
}

// Eight stretches of wall, four with one large work and four with a pair: twelve works a room.
const FROM = DOOR + 0.5, TO = HALF - 0.95, MIDDLE = (FROM + TO) / 2, SPAN = TO - FROM;
export const SLOTS = [];
WALLS.forEach((_, wall) => {
  for (const side of [-1, 1]) {
    if ((side > 0) === (wall % 2 > 0)) SLOTS.push({ wall, at: side * MIDDLE, wide: SPAN, tall: 2.55, large: true });
    else for (const k of [-1, 1]) SLOTS.push({ wall, at: side * MIDDLE + k * SPAN / 4, wide: SPAN / 2 - 0.22, tall: 2.1 });
  }
});
// Wide pictures go to the large spaces. Real size still shows: a miniature hangs smaller than a mural.
export function hang(works) {
  const queue = [...works].sort((a, b) => b.ratio - a.ratio);
  const order = [...SLOTS.keys()].sort((a, b) => !!SLOTS[b].large - !!SLOTS[a].large);
  const out = Array(SLOTS.length).fill(null);
  order.forEach((slot, i) => {
    const work = queue[i];
    if (!work) return;
    const { wide, tall } = SLOTS[slot], fit = 0.66 + 0.34 * Math.min(1, work.cm / 110);
    const h = Math.min(tall, wide / work.ratio) * fit;
    out[slot] = { work, w: h * work.ratio, h, y: 1.72 };
  });
  return out;
}
