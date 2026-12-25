import * as THREE from 'three';
import { hexToRgb } from './color.js';

// Everything is painted in flat pigment and drawn over with lines, as in Matisse's "The Red Studio".
// All colors are plain sRGB numbers and go to the screen untouched, so the art keeps its own colors.
export const shared = {
  uFrom: { value: new THREE.Vector3() }, // where the brush touched down
  uSpread: { value: 1e3 },               // how far the new paint has reached, in meters
  uNight: { value: 0 },
  uTorch: { value: new THREE.Vector2() },
  uScreen: { value: new THREE.Vector2(1, 1) },
  uLine: { value: 1 },
};
const vec = hex => new THREE.Vector3(...hexToRgb(hex));
// Each room has its own pigment and ink, before and after the current repaint.
export const roomPaint = (hex, ink) => ({ uOld: { value: vec(hex) }, uNew: { value: vec(hex) }, uInkOld: { value: vec(ink) }, uInkNew: { value: vec(ink) } });
export function setPaint(paint, hex, ink) { paint.uNew.value.copy(vec(hex)); paint.uInkNew.value.copy(vec(ink)); }
export function settlePaint(paint) { paint.uOld.value.copy(paint.uNew.value); paint.uInkOld.value.copy(paint.uInkNew.value); }

const noise = /* glsl */`
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }`;
const flood = /* glsl */`
  uniform vec3 uFrom; uniform float uSpread;
  varying vec3 vWorld; varying vec2 vWall;
  // Below 0: old paint. Above 0: new paint. The edge is ragged, with long bristle marks.
  float wet() {
    float ragged = noise(vWall * 1.3) * 1.5 + noise(vWall * vec2(16., 2.)) * .55 + noise(vWall * vec2(55., 5.)) * .22;
    return uSpread - distance(vWorld, uFrom) - ragged;
  }`;
const night = /* glsl */`
  uniform float uNight; uniform vec2 uTorch, uScreen;
  vec3 dim(vec3 c, float floorLight) {
    float d = distance(gl_FragCoord.xy, uTorch) / min(uScreen.x, uScreen.y);
    float beam = smoothstep(.36, .05, d) + .22 * smoothstep(.75, .1, d);
    return mix(c, c * (vec3(.06, .07, .1) * floorLight + min(beam, 1.) * vec3(1.03, 1., .9)), uNight);
  }`;

export const pigment = paint => new THREE.ShaderMaterial({
  uniforms: { ...shared, ...paint }, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
  vertexShader: /* glsl */`
    attribute float shade; attribute vec2 wall;
    varying vec3 vWorld; varying vec2 vWall; varying float vShade;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.);
      vWorld = w.xyz; vWall = wall; vShade = shade;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 uOld, uNew; varying float vShade;
    ${noise} ${flood} ${night}
    void main() {
      float edge = wet();
      vec3 c = mix(uOld, uNew, smoothstep(-.02, .02, edge));
      // Two directions of brushwork over a slow, cloudy change in how thickly the paint lies
      float strokes = noise(vWall * vec2(38., 2.6)) * .55 + noise(vWall.yx * vec2(30., 2.2) + 7.) * .45;
      float cloud = noise(vWall * .55 + 3.) * .6 + noise(vWall * 1.7) * .4;
      float thick = (strokes - .5) * .055 + (cloud - .5) * .1;
      float bead = exp(-abs(edge - .1) * 9.) * step(-.05, edge) * step(uSpread, 90.);
      c *= vShade * (1. + thick) - bead * .16;
      c += thick * .035;
      gl_FragColor = vec4(dim(c, 1.), 1.);
    }`,
});

// Lines are strips that turn to face the viewer, uneven in width, with gaps where the brush ran dry.
export const inkLine = paint => new THREE.ShaderMaterial({
  uniforms: { ...shared, ...paint }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: /* glsl */`
    attribute vec3 dir; attribute vec3 trace; // side, meters along the line, width
    uniform float uLine;
    varying vec3 vWorld; varying vec2 vWall; varying vec2 vTrace;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.);
      vec3 d = normalize(mat3(modelMatrix) * dir), toEye = cameraPosition - w.xyz;
      float far = length(toEye);
      vec3 across = cross(d, toEye / far); across /= max(length(across), .15);
      // Never thinner than about a pixel, so distant rooms do not flicker
      w.xyz += across * trace.x * max(trace.z * uLine, far * .0011) + toEye / far * .006;
      vWorld = w.xyz; vWall = w.xz + w.y; vTrace = trace.xy;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 uInkOld, uInkNew; varying vec2 vTrace;
    ${noise} ${flood} ${night}
    void main() {
      vec3 c = mix(uInkOld, uInkNew, step(0., wet()));
      float dry = noise(vec2(vTrace.y * 5., vTrace.x * 2.5)) * .6 + noise(vec2(vTrace.y * 46., vTrace.x * 5.)) * .4;
      float soft = fwidth(vTrace.x) * 1.2 + .001;
      float a = smoothstep(1., 1. - soft - .12, abs(vTrace.x)) * mix(1., smoothstep(.16, .34, dry), .85);
      gl_FragColor = vec4(dim(c, 3.5), a * .94);
    }`,
});

// A picture can be painted over with the wall's pigment and then uncovered, both with a ragged brush edge.
export const canvasPaint = paint => new THREE.ShaderMaterial({
  uniforms: { ...shared, ...paint, uMap: { value: null }, uBare: { value: 0 }, uSeed: { value: Math.random() * 50 }, uSize: { value: new THREE.Vector2(1, 1) }, uGlow: { value: 0 } },
  vertexShader: /* glsl */`
    varying vec2 vUv; varying vec3 vWorld; varying vec2 vWall;
    void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; vWall = uv * 3.; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: /* glsl */`
    uniform sampler2D uMap; uniform float uBare, uSeed, uGlow; uniform vec2 uSize; uniform vec3 uOld, uNew;
    varying vec2 vUv;
    ${noise} ${flood} ${night}
    void main() {
      vec3 paint = mix(uOld, uNew, step(0., wet())) * (.95 + .07 * noise(vUv * uSize * vec2(40., 4.) + uSeed));
      vec2 p = vUv * uSize;
      float edge = vUv.x * .75 + (1. - vUv.y) * .25 + (noise(p * vec2(3., 22.) + uSeed) - .5) * .28 + (noise(p * 3. + uSeed) - .5) * .2;
      float bare = smoothstep(edge - .015, edge + .015, uBare * 1.6 - .3);
      vec3 c = mix(paint, texture2D(uMap, vUv).rgb * (1. + uGlow * .06), bare);
      gl_FragColor = vec4(dim(c, 1.), 1.);
    }`,
});

// --- Geometry ---------------------------------------------------------------------------------------------------

// Collects flat four-sided pieces into one mesh.
export class Slabs {
  position = []; shade = []; wall = []; index = [];
  quad(a, b, c, d, shade) {
    const n = this.position.length / 3, seed = n * 1.37;
    const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    this.position.push(...a, ...b, ...c, ...d);
    this.wall.push(seed, 0, seed + w, 0, seed + w, h, seed, h);
    this.shade.push(shade, shade, shade, shade);
    this.index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  box([x, y, z], [w, h, d], turn = 0) {
    const p = boxCorners([x, y, z], [w, h, d], turn);
    for (const [i, s] of [[[0, 1, 2, 3], 1.02], [[1, 5, 6, 2], 0.95], [[5, 4, 7, 6], 0.98], [[4, 0, 3, 7], 0.93], [[3, 2, 6, 7], 1.06]]) this.quad(...i.map(k => p[k]), s);
  }
  mesh(material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('wall', new THREE.Float32BufferAttribute(this.wall, 2));
    g.setAttribute('shade', new THREE.Float32BufferAttribute(this.shade, 1));
    g.setIndex(this.index);
    return new THREE.Mesh(g, material);
  }
}
// Corners of a box that stands on y: front face counterclockwise from the lower left, then the back face.
function boxCorners([x, y, z], [w, h, d], turn) {
  const c = Math.cos(turn), s = Math.sin(turn);
  return [[-1, 0, 1], [1, 0, 1], [1, 1, 1], [-1, 1, 1], [-1, 0, -1], [1, 0, -1], [1, 1, -1], [-1, 1, -1]].map(([i, j, k]) => {
    const u = i * w / 2, v = k * d / 2;
    return [x + u * c + v * s, y + j * h, z - u * s + v * c];
  });
}

export class Lines {
  position = []; dir = []; trace = []; index = [];
  constructor(random) { this.random = random; }
  // A hand-drawn line through the given points: it wavers, and it runs a little past its ends.
  path(points, width = 0.016, wobble = 0.012, past = 0.03) {
    const { random } = this, curve = [];
    const pts = points.map(p => new THREE.Vector3(...p));
    const first = pts[1].clone().sub(pts[0]).normalize(), last = pts.at(-1).clone().sub(pts.at(-2)).normalize();
    pts[0].addScaledVector(first, -past * random()); pts.at(-1).addScaledVector(last, past * random());
    for (let i = 0; i < pts.length - 1; i++) {
      const steps = Math.max(1, Math.round(pts[i].distanceTo(pts[i + 1]) / 0.22));
      for (let s = i ? 1 : 0; s <= steps; s++) curve.push(pts[i].clone().lerp(pts[i + 1], s / steps));
    }
    const phase = [random() * 9, random() * 9, random() * 9];
    let along = random() * 100;
    const base = this.position.length / 3;
    curve.forEach((p, i) => {
      if (i) along += p.distanceTo(curve[i - 1]);
      const d = curve[Math.min(i + 1, curve.length - 1)].clone().sub(curve[Math.max(i - 1, 0)]).normalize();
      const q = [p.x, p.y, p.z].map((v, k) => v + (Math.sin(along * 1.7 + phase[k]) + 0.5 * Math.sin(along * 4.3 + phase[k] * 2)) * wobble * (1 - Math.abs(d.getComponent(k))));
      const w = width * (0.8 + 0.35 * Math.sin(along * 1.1 + phase[0]) * Math.sin(along * 2.9 + phase[1]));
      for (const side of [-1, 1]) { this.position.push(...q); this.dir.push(d.x, d.y, d.z); this.trace.push(side, along, w); }
      if (i) { const n = base + i * 2; this.index.push(n - 2, n - 1, n, n - 1, n + 1, n); }
    });
  }
  ring(center, radius, axis = 'y', width, stretch = 1) {
    const pts = [];
    for (let i = 0; i <= 28; i++) {
      const a = i / 28 * Math.PI * 2 + 0.4, u = Math.cos(a) * radius, v = Math.sin(a) * radius * stretch;
      pts.push(axis === 'y' ? [center[0] + u, center[1], center[2] + v] : [center[0] + u, center[1] + v, center[2]]);
    }
    this.path(pts, width, 0.006);
  }
  box(at, size, turn = 0, width = 0.012) {
    const p = boxCorners(at, size, turn);
    for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) this.path([p[a], p[b]], width, 0.005, 0.02);
  }
  mesh(material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('dir', new THREE.Float32BufferAttribute(this.dir, 3));
    g.setAttribute('trace', new THREE.Float32BufferAttribute(this.trace, 3));
    g.setIndex(this.index);
    const mesh = new THREE.Mesh(g, material);
    mesh.renderOrder = 2;
    return mesh;
  }
}
