import { lchToHex, hexToLch, colorName } from './color.js';
import { randomFrom } from './room.js';

// The paint field: a dab for every color. The fatter the dab, the more works the museum has in it.
const TONES = [0.88, 0.76, 0.63, 0.48, 0.33];
const EDGE = 7; // room for a swollen dab at the top and bottom
export class Paintbox {
  constructor(canvas, { count, hover, start, drag, commit }) {
    Object.assign(this, { canvas, count, hover, start, drag, commit });
    this.columns = 0; this.dabs = []; this.at = null; this.color = '#000000';
    new ResizeObserver(() => this.layout()).observe(canvas);
    const point = e => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    canvas.addEventListener('pointerdown', e => {
      if (e.button) return;
      canvas.setPointerCapture(e.pointerId);
      this.held = true; this.aim(point(e)); this.start(this.hex(this.at));
    });
    canvas.addEventListener('pointermove', e => {
      const was = this.near; this.aim(point(e));
      if (this.near !== was) { this.hover(this.hex(this.at)); if (this.held) this.drag(this.hex(this.at)); }
    });
    const release = () => { if (this.held) { this.held = false; this.commit(this.hex(this.at)); } };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', () => { if (!this.held) { this.at = this.near = null; this.hover(null); this.draw(); } });
    canvas.addEventListener('keydown', e => {
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -TONES.length, ArrowDown: TONES.length }[e.key];
      if (!step) return;
      e.preventDefault(); e.stopPropagation();
      const i = this.dabs.indexOf(this.closest()), row = i % TONES.length, column = Math.floor(i / TONES.length);
      const c = Math.abs(step) === 1 ? (column + step + this.columns) % this.columns : column;
      const r = Math.abs(step) === 1 ? row : Math.max(0, Math.min(TONES.length - 1, row + Math.sign(step)));
      const hex = this.dabs[c * TONES.length + r].hex;
      this.start(hex); this.commit(hex);
    });
  }
  layout() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w) return;
    const ratio = Math.min(devicePixelRatio, 2);
    this.canvas.width = w * ratio; this.canvas.height = h * ratio;
    this.w = w; this.h = h; this.ratio = ratio;
    this.columns = w > 420 ? 25 : 13;
    this.recount();
  }
  hexAt(column, row) {
    const gray = column >= this.columns - 1, L = TONES[row];
    return lchToHex({ L: gray ? [0.93, 0.76, 0.58, 0.4, 0.22][row] : L, C: gray ? 0.008 : 0.115 + 0.03 * (1 - Math.abs(L - 0.6) * 2), h: 20 + column / (this.columns - 1) * 360 });
  }
  recount() {
    this.dabs = [];
    const counts = Array.from({ length: this.columns * TONES.length }, (_, i) => this.count(this.hexAt(Math.floor(i / TONES.length), i % TONES.length)));
    const most = Math.max(6, ...counts), random = randomFrom(11), size = Math.min(this.w / this.columns, (this.h - 2 * EDGE) / TONES.length);
    for (let c = 0; c < this.columns; c++) for (let r = 0; r < TONES.length; r++) {
      const hex = this.hexAt(c, r);
      this.dabs.push({
        hex, x: (c + 0.5) * this.w / this.columns, y: EDGE + (r + 0.5) * (this.h - 2 * EDGE) / TONES.length,
        shape: Array.from({ length: 9 }, () => 0.86 + random() * 0.26), tilt: random() * 6,
        size: size * (0.2 + 0.34 * Math.sqrt(Math.min(1, counts[c * TONES.length + r] / most))),
      });
    }
    this.draw();
  }
  aim([x, y]) {
    this.at = [Math.max(0, Math.min(this.w - 1, x)), Math.max(0, Math.min(this.h - 1, y))];
    this.near = this.dabs[Math.floor(this.at[0] / this.w * this.columns) * TONES.length + Math.max(0, Math.min(TONES.length - 1, Math.floor((this.at[1] - EDGE) / (this.h - 2 * EDGE) * TONES.length)))];
    this.draw();
  }
  hex() { return this.near.hex; }
  closest() {
    const t = hexToLch(this.color), xy = ({ C, h }) => [C * Math.cos(h * Math.PI / 180), C * Math.sin(h * Math.PI / 180)], [a, b] = xy(t);
    const gap = d => { const l = hexToLch(d.hex), [x, y] = xy(l); return (l.L - t.L) ** 2 + 2 * ((x - a) ** 2 + (y - b) ** 2); };
    return this.dabs.reduce((best, d) => (gap(d) < gap(best) ? d : best));
  }
  show(hex, ink) {
    this.color = hex; this.ink = ink;
    this.canvas.setAttribute('aria-valuetext', colorName(hex));
    this.draw();
  }
  draw() {
    if (!this.dabs.length) return;
    const g = this.canvas.getContext('2d'), current = this.closest();
    g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    // The ringed dabs go last, on top of their neighbors
    const rank = d => (d === current ? 2 : d === this.near ? 1 : 0);
    for (const d of [...this.dabs].sort((p, q) => rank(p) - rank(q))) {
      const near = this.at ? Math.exp(-((d.x - this.at[0]) ** 2 + (d.y - this.at[1]) ** 2) / 420) : 0, r = d.size * (1 + near * 0.75);
      const blob = k => {
        g.beginPath();
        const p = d.shape.map((s, i) => { const a = d.tilt + i / d.shape.length * Math.PI * 2; return [d.x + Math.cos(a) * (r * s + k) * 1.08, d.y + Math.sin(a) * (r * s + k)]; });
        p.forEach((q, i) => { const n = p[(i + 1) % p.length], m = [(q[0] + n[0]) / 2, (q[1] + n[1]) / 2]; if (!i) { const z = p.at(-1); g.moveTo((z[0] + q[0]) / 2, (z[1] + q[1]) / 2); } g.quadraticCurveTo(...q, ...m); });
        g.closePath();
      };
      blob(0); g.fillStyle = d.hex; g.fill();
      if (d === current || d === this.near) { blob(3); g.strokeStyle = this.ink; g.lineWidth = d === current ? 2.2 : 1.2; g.stroke(); }
    }
  }
}
