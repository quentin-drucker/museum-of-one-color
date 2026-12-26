import * as THREE from 'three';
import { Slabs, Lines, pigment, inkLine, canvasPaint, roomPaint } from './paint.js';
import { HALF, TALL, WALL, DOOR, DOOR_TALL, WALLS, SLOTS, roomCenter } from './plan.js';

const flat = new THREE.PlaneGeometry(1, 1);
const DEPTH = 0.06; // how far a canvas stands off the wall

export function randomFrom(seed) {
  let s = (Math.abs(seed) * 7919 + 101) % 2147483647;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// Hand lettering for the sign over each doorway. The same few dozen names come up again and again, so they are kept.
const signs = new Map();
function signTexture(text) {
  if (!signs.has(text)) {
    const c = document.createElement('canvas'); c.width = 768; c.height = 128;
    const g = c.getContext('2d');
    g.font = '600 76px "Shantell Sans Variable"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
    g.fillText(text, 384, 68, 740);
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 8;
    signs.set(text, t);
  }
  return signs.get(text);
}
function signMaterial(paint) {
  const m = inkLine(paint);
  m.uniforms.uMap = { value: null };
  m.vertexShader = 'varying vec2 vUv; varying vec3 vWorld; varying vec2 vWall; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; vWall = w.xz + w.y; gl_Position = projectionMatrix * viewMatrix * w; }';
  m.fragmentShader = m.fragmentShader.replace('varying vec2 vTrace;', 'varying vec2 vUv; uniform sampler2D uMap;').replace(/float dry[\s\S]*?\* mix[^;]*;/, 'float a = texture2D(uMap, vUv).a;');
  return m;
}

// One room of the museum. `doors` says which of the four doorways are open.
export function buildRoom(right, ahead, hex, ink, doors) {
  const random = randomFrom(right * 131 + ahead * 17 + 5), group = new THREE.Group(), [cx, cz] = roomCenter(right, ahead);
  group.position.set(cx, 0, cz);
  const paint = roomPaint(hex, ink), wallPaint = pigment(paint), ink3d = inkLine(paint);
  const slabs = new Slabs(), lines = new Lines(random), H = HALF, touch = [], shuts = [], veils = [];

  slabs.quad([-H, 0, H], [H, 0, H], [H, 0, -H], [-H, 0, -H], 0.93);
  slabs.quad([-H, TALL, -H], [H, TALL, -H], [H, TALL, H], [-H, TALL, H], 1.045);
  WALLS.forEach(({ out, along }, i) => {
    // u runs to the right along the wall as you face it, v goes up, w goes out through it
    const at = (u, v, w = 0) => [along[0] * u + out[0] * (H + w), v, along[1] * u + out[1] * (H + w)];
    const shade = [1.012, 0.985, 1.0, 0.975][i], T = WALL / 2;
    slabs.quad(at(-H, 0), at(-DOOR, 0), at(-DOOR, TALL), at(-H, TALL), shade);
    slabs.quad(at(DOOR, 0), at(H, 0), at(H, TALL), at(DOOR, TALL), shade);
    slabs.quad(at(-DOOR, DOOR_TALL), at(DOOR, DOOR_TALL), at(DOOR, TALL), at(-DOOR, TALL), shade);
    lines.path([at(-H, 0), at(-DOOR, 0)]); lines.path([at(DOOR, 0), at(H, 0)]);
    lines.path([at(-H, TALL), at(H, TALL)]); lines.path([at(-H, 0), at(-H, TALL)]);
    lines.path([at(-DOOR, 0), at(-DOOR, DOOR_TALL), at(DOOR, DOOR_TALL), at(DOOR, 0)], 0.022);
    slabs.quad(at(-DOOR, 0), at(-DOOR, 0, T), at(-DOOR, DOOR_TALL, T), at(-DOOR, DOOR_TALL), 0.93);
    slabs.quad(at(DOOR, 0, T), at(DOOR, 0), at(DOOR, DOOR_TALL), at(DOOR, DOOR_TALL, T), 0.93);
    slabs.quad(at(-DOOR, DOOR_TALL), at(-DOOR, DOOR_TALL, T), at(DOOR, DOOR_TALL, T), at(DOOR, DOOR_TALL), 0.9);
    slabs.quad(at(-DOOR, 0, T), at(-DOOR, 0), at(DOOR, 0), at(DOOR, 0, T), 0.93);
    // Where the palette ends, a double door stands painted shut
    const panel = new Slabs(), trim = new Lines(random), shut = new THREE.Group();
    panel.quad(at(-DOOR, 0), at(DOOR, 0), at(DOOR, DOOR_TALL), at(-DOOR, DOOR_TALL), 0.95);
    trim.path([at(0, 0, -0.01), at(0, DOOR_TALL, -0.01)]);
    for (const s of [-1, 1]) for (const [a, b] of [[0.25, 1.15], [1.4, 2.85]]) trim.path([at(s * 0.2, a, -0.01), at(s * 1.08, a, -0.01), at(s * 1.08, b, -0.01), at(s * 0.2, b, -0.01), at(s * 0.2, a, -0.01)], 0.01);
    trim.box(at(0.1, 1.2, -0.03), [0.05, 0.14, 0.05], 0, 0.008);
    const leaf = panel.mesh(wallPaint);
    leaf.name = 'shut'; leaf.userData.lighter = i === 0;
    shut.add(leaf, trim.mesh(ink3d));
    shut.visible = !doors[i];
    group.add(shut);
    shuts.push(shut);
    // Stands in for a room too far away to be built: just its color
    const veil = new Slabs(), tint = roomPaint(hex, ink);
    veil.quad(at(-DOOR, 0, T), at(DOOR, 0, T), at(DOOR, DOOR_TALL, T), at(-DOOR, DOOR_TALL, T), 1);
    const veiled = veil.mesh(pigment(tint));
    group.add(veiled);
    veils.push({ mesh: veiled, paint: tint });
  });

  // A rug, drawn straight on the floor
  const kind = Math.floor(random() * 3), e = 0.012;
  if (kind === 0) [1.9, 1.7, 1.1, 0.5].forEach((r, i) => lines.ring([0, e, 0], r, 'y', i ? 0.012 : 0.018));
  else {
    for (const [w, d, k] of [[2.3, 1.6, 0.018], [2.05, 1.35, 0.011]]) lines.path([[-w, e, -d], [w, e, -d], [w, e, d], [-w, e, d], [-w, e, -d]], k);
    if (kind === 1) for (let i = -2; i <= 2; i++) lines.path([[i * 0.75, e, -0.85], [i * 0.75 + 0.3, e, 0], [i * 0.75, e, 0.85], [i * 0.75 - 0.3, e, 0], [i * 0.75, e, -0.85]], 0.011);
    else for (let i = -3; i <= 3; i++) lines.path([[-1.8, e, i * 0.34], [-0.9, e, i * 0.34 + 0.14], [0, e, i * 0.34], [0.9, e, i * 0.34 + 0.14], [1.8, e, i * 0.34]], 0.01);
  }

  // Studio furniture: one piece in each corner, a different way round in every room, and a bench
  const box = (at, size, turn, w) => { slabs.box(at, size, turn); lines.box(at, size, turn, w); };
  const spin = Math.floor(random() * 4);
  ['clock', 'ladder', 'vase', 'chair'].forEach((name, i) => {
    const q = (i + spin) % 4, sx = q === 0 || q === 3 ? 1 : -1, sz = q < 2 ? 1 : -1;
    const turn = Math.atan2(-sx, -sz), c = Math.cos(turn), s = Math.sin(turn), reach = name === 'clock' ? 6 : 5.75;
    const place = (x, y, z) => [sx * reach + x * c + z * s, y, sz * reach - x * s + z * c]; // local to world, front is +z
    const part = (x, y, z, size, w) => box(place(x, y, z), size, turn, w);
    const strokes = (pts, w) => lines.path(pts.map(p => place(...p)), w, 0.004, 0);
    let size = [0.7, 1.2, 0.7];
    if (name === 'clock') {
      part(0, 0, 0, [0.56, 0.3, 0.36]); part(0, 0.3, 0, [0.42, 1.35, 0.28]); part(0, 1.65, 0, [0.58, 0.56, 0.36]);
      strokes([[-0.29, 2.21, 0.18], [0, 2.45, 0.18], [0.29, 2.21, 0.18]]);
      const face = [];
      for (let k = 0; k <= 24; k++) face.push([Math.cos(k / 12 * Math.PI) * 0.2, 1.93 + Math.sin(k / 12 * Math.PI) * 0.2, 0.19]);
      strokes(face, 0.012); // Matisse's clock has no hands, so neither does this one
      for (let k = 0; k < 12; k++) { const a = k / 6 * Math.PI; strokes([[Math.cos(a) * 0.15, 1.93 + Math.sin(a) * 0.15, 0.19], [Math.cos(a) * 0.18, 1.93 + Math.sin(a) * 0.18, 0.19]], 0.007); }
      strokes([[0, 1.5, 0.15], [0.03, 0.75, 0.15]], 0.008);
      const bob = []; for (let k = 0; k <= 14; k++) bob.push([0.03 + Math.cos(k / 7 * Math.PI) * 0.07, 0.68 + Math.sin(k / 7 * Math.PI) * 0.07, 0.15]);
      strokes(bob, 0.01);
      size = [0.7, 2.5, 0.6];
    } else if (name === 'ladder') {
      for (const x of [-0.27, 0.27]) { strokes([[x, 0, 0.35], [x * 0.75, 1.25, 0]], 0.022); strokes([[x, 0, -0.35], [x * 0.75, 1.25, 0]], 0.014); }
      for (const k of [0.2, 0.42, 0.64]) part(0, k * 1.25 - 0.02, 0.35 * (1 - k), [0.5 - k * 0.1, 0.03, 0.12], 0.009);
      part(0, 1.25, 0, [0.46, 0.03, 0.3]);
      part(0, 1.28, 0, [0.2, 0.22, 0.2]);
      strokes([[-0.1, 1.48, 0], [-0.05, 1.62, 0], [0.05, 1.62, 0], [0.1, 1.48, 0]], 0.007);
      strokes([[0.1, 1.5, 0.11], [0.1, 1.38, 0.11], [0.07, 1.3, 0.11]], 0.018); // a drip
      size = [0.8, 1.7, 0.9];
    } else if (name === 'vase') {
      part(0, 0, 0, [0.42, 0.95, 0.42]);
      const at = place(0, 0.95, 0), profile = [[0.09, 0], [0.17, 0.12], [0.19, 0.24], [0.12, 0.38], [0.06, 0.46], [0.1, 0.54]];
      for (const [r, y] of profile) lines.ring([at[0], at[1] + y + 0.01, at[2]], r, 'y', 0.009);
      for (let k = 0; k < 6; k++) { const a = k / 3 * Math.PI; lines.path(profile.map(([r, y]) => [at[0] + Math.cos(a) * r, at[1] + y, at[2] + Math.sin(a) * r]), 0.009, 0.003, 0); }
      for (let k = 0; k < 5; k++) { // nasturtiums
        const a = random() * 6.3, r = 0.16 + random() * 0.24, h = 0.85 + random() * 0.4, tip = [at[0] + Math.cos(a) * r, at[1] + h, at[2] + Math.sin(a) * r];
        lines.path([[at[0], at[1] + 0.5, at[2]], [at[0] + Math.cos(a) * r * 0.3, at[1] + h * 0.8, at[2] + Math.sin(a) * r * 0.3], tip], 0.008, 0.01, 0);
        lines.ring(tip, 0.07, 'y', 0.01); lines.ring(tip, 0.06, 'z', 0.008);
      }
      size = [0.6, 2, 0.6];
    } else {
      part(0, 0.42, 0, [0.46, 0.05, 0.44]);
      for (const x of [-0.2, 0.2]) { part(x, 0, 0.18, [0.04, 0.42, 0.04], 0.007); part(x, 0, -0.18, [0.04, 1.0, 0.04], 0.007); }
      for (const y of [0.62, 0.78, 0.93]) part(0, y, -0.18, [0.4, 0.05, 0.03], 0.007);
      size = [0.6, 1.1, 0.6];
    }
    touch.push({ name, at: place(0, size[1] / 2, 0), size, turn });
  });
  const bx = random() < 0.5 ? 3.1 : -3.1, bz = random() < 0.5 ? 3.1 : -3.1;
  box([bx, 0.4, bz], [1.7, 0.08, 0.5], 0);
  for (const x of [-0.7, 0.7]) box([bx + x, 0, bz], [0.08, 0.4, 0.42], 0, 0.009);
  touch.push({ name: 'bench', at: [bx, 0.24, bz], size: [1.7, 0.48, 0.5], turn: 0 });

  const solid = slabs.mesh(wallPaint), drawn = lines.mesh(ink3d);
  group.add(solid, drawn);
  // Generous invisible boxes, so a line drawing is easy to click
  const things = touch.map(t => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...t.size.map(s => s + 0.1)));
    m.position.set(...t.at); m.rotation.y = t.turn; m.visible = false; m.name = t.name;
    group.add(m);
    return m;
  });

  const labels = WALLS.map(({ out }, i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 0.55), signMaterial(paint));
    m.position.set(out[0] * (H - 0.02), DOOR_TALL + 0.42, out[1] * (H - 0.02));
    m.rotation.y = Math.atan2(-out[0], -out[1]);
    m.renderOrder = 2; m.visible = false;
    group.add(m);
    return m;
  });
  const pictures = SLOTS.map((slot, i) => new Picture(slot, paint, wallPaint, ink3d, group, right * 97 + ahead * 31 + i));
  return {
    right, ahead, group, paint, solid, shuts, veils, things, pictures, hex,
    sign(i, text) { labels[i].visible = !!text; if (text) labels[i].material.uniforms.uMap.value = signTexture(text); },
    dispose() {
      pictures.forEach(p => p.dispose());
      group.traverse(o => { if (o.geometry && o.geometry !== flat) o.geometry.dispose(); if (o.material && !Array.isArray(o.material)) o.material.dispose(); });
      group.removeFromParent();
    },
  };
}

let sharpness = 4;
export const setSharpness = n => { sharpness = n; };
// Decoded away from the main thread, upside down as WebGL wants it, so a wall of new pictures does not stop the walk.
async function load(id, size) {
  const reply = await fetch(`./art/${size}/${id}.webp`);
  if (!reply.ok) throw new Error('picture missing: ' + id);
  const t = new THREE.Texture(await createImageBitmap(await reply.blob(), { imageOrientation: 'flipY', colorSpaceConversion: 'none' }));
  t.flipY = false; t.anisotropy = sharpness; t.generateMipmaps = true; t.needsUpdate = true;
  t.addEventListener('dispose', () => t.image.close());
  return t;
}

// One place on a wall. Its picture changes by being painted over and then uncovered again.
export class Picture {
  constructor(slot, paint, wallPaint, ink, group, seed) {
    const { out, along } = WALLS[slot.wall];
    this.slot = slot; this.ink = ink; this.random = randomFrom(seed);
    this.holder = new THREE.Group();
    this.holder.position.set(along[0] * slot.at + out[0] * HALF, 1.72, along[1] * slot.at + out[1] * HALF);
    this.holder.rotation.y = Math.atan2(-out[0], -out[1]);
    this.face = new THREE.Mesh(flat, canvasPaint(paint));
    this.face.position.z = DEPTH;
    this.face.userData.picture = this;
    this.material = wallPaint;
    this.holder.add(this.face);
    group.add(this.holder);
    this.holder.visible = false;
    this.bare = 0; this.goal = 0; this.hung = null; this.next = null; this.size = null; this.ticket = 0;
  }
  get uniforms() { return this.face.material.uniforms; }
  // Hang `item` ({work, w, h, y}) `wait` seconds from now.
  // Without an item the place is left empty.
  change(item, size, wait = 0) {
    this.next?.texture?.dispose();
    this.next = { item, wait, size, texture: null };
    if (!item) return;
    const mine = this.next;
    load(item.work.id, size).then(t => { if (this.next === mine) { mine.texture = t; this.onload?.(); } else t.dispose(); })
      .catch(() => { if (this.next === mine) this.next = null; }); // offline: the old picture stays
  }
  // Swap the same picture for a sharper or lighter file, without any show.
  async resize(size) {
    if (this.size === size || !this.hung) return;
    const was = this.hung;
    this.size = size;
    const t = await load(was.work.id, size).catch(() => null);
    if (!t) { this.size = null; return; }
    if (this.hung !== was || this.gone) { t.dispose(); return; }
    this.uniforms.uMap.value?.dispose(); this.uniforms.uMap.value = t;
    this.onload?.();
  }
  place() {
    const { item, texture, size } = this.next, { w, h, y } = item;
    this.next = null; this.hung = item; this.size = size;
    this.uniforms.uMap.value?.dispose();
    this.uniforms.uMap.value = texture; this.uniforms.uSize.value.set(w, h);
    this.face.scale.set(w, h, 1);
    this.holder.position.y = y; this.holder.visible = true;
    this.edge?.geometry.dispose(); this.frame?.geometry.dispose();
    this.edge?.removeFromParent(); this.frame?.removeFromParent();
    const slabs = new Slabs(), lines = new Lines(this.random), x = w / 2, t = h / 2;
    slabs.quad([-x, -t, 0], [-x, -t, DEPTH], [-x, t, DEPTH], [-x, t, 0], 0.8);
    slabs.quad([x, -t, DEPTH], [x, -t, 0], [x, t, 0], [x, t, DEPTH], 0.8);
    slabs.quad([-x, t, DEPTH], [x, t, DEPTH], [x, t, 0], [-x, t, 0], 1.1);
    slabs.quad([-x, -t, 0], [x, -t, 0], [x, -t, DEPTH], [-x, -t, DEPTH], 0.7);
    const f = 0.055, a = x + f, b = t + f;
    for (const [p, q] of [[[-a, -b, 0.01], [a, -b, 0.01]], [[a, -b, 0.01], [a, b, 0.01]], [[a, b, 0.01], [-a, b, 0.01]], [[-a, b, 0.01], [-a, -b, 0.01]]]) lines.path([p, q], 0.012, 0.005, 0.06);
    this.edge = slabs.mesh(this.material); this.frame = lines.mesh(this.ink);
    this.holder.add(this.edge, this.frame);
    this.onhang?.(this);
  }
  // Returns true while something is moving.
  update(dt, calm) {
    if (this.next) {
      this.next.wait -= dt;
      if (this.next.wait <= 0) {
        this.goal = 0;
        if (!this.next.item && (this.bare <= 0 || !this.hung)) { this.next = this.hung = null; this.holder.visible = false; }
        else if (this.next.texture && (this.bare <= 0 || !this.hung)) { this.place(); this.goal = 1; }
      }
    }
    if (this.bare !== this.goal) {
      const step = calm ? 1 : dt / (this.goal ? 0.75 : 0.35);
      this.bare = this.goal ? Math.min(1, this.bare + step) : Math.max(0, this.bare - step);
      this.uniforms.uBare.value = this.bare;
      return true;
    }
    return !!this.next;
  }
  dispose() { this.gone = true; this.next?.texture?.dispose(); this.next = null; this.uniforms.uMap.value?.dispose(); }
}
