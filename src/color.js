// Colors are handled as OKLCH (lightness 0-1, chroma 0-0.37, hue in degrees), where equal steps look equal.
const rad = Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
export const rgbToHex = rgb => '#' + rgb.map(v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
const linear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gamma = v => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

export function rgbToLab(rgb) {
  const [r, g, b] = rgb.map(linear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function labToRgb([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(gamma);
}
export function hexToLch(hex) {
  const [L, a, b] = rgbToLab(hexToRgb(hex));
  return { L, C: Math.hypot(a, b), h: (Math.atan2(b, a) / rad + 360) % 360 };
}
export const lchToLab = ({ L, C, h }) => [L, C * Math.cos(h * rad), C * Math.sin(h * rad)];
// Lowers the chroma until the screen can show the color.
export function lchToHex({ L, C, h }) {
  for (let c = C; ; c -= 0.004) {
    const rgb = labToRgb(lchToLab({ L, C: Math.max(0, c), h }));
    if (c <= 0 || rgb.every(v => v > -0.002 && v < 1.002)) return rgbToHex(rgb);
  }
}

// The museum is a map of color: walk sideways and the hue turns, walk ahead and the paint gets lighter.
export const HUE_STEP = 30, TONE_STEP = 0.13, DARKEST = 0.17, LIGHTEST = 0.95;
export function roomColor(base, right, ahead) {
  const { L, C, h } = hexToLch(base);
  if (!right && !ahead) return base;
  const tone = L + ahead * TONE_STEP;
  if (tone < DARKEST || tone > LIGHTEST) return null; // there is no such room
  return lchToHex({ L: tone, C: right % 12 ? Math.max(C, 0.09) : C, h: (h + right * HUE_STEP + 3600) % 360 });
}

const luminance = hex => hexToRgb(hex).map(linear).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
// The drawn lines and the lettering: bare canvas on dark paint, deep pigment on light paint.
export function inkFor(hex) {
  const { L, C, h } = hexToLch(hex);
  const pale = lchToHex({ L: 0.95, C: 0.05, h: 98 }), deep = lchToHex({ L: 0.2, C: Math.min(C, 0.07), h });
  return contrast(hex, pale) * (L < 0.66 ? 1.35 : 1) > contrast(hex, deep) ? pale : deep;
}
// A shade of the same paint on which that ink is easy to read, for the interface.
export function patchFor(hex) {
  const lch = hexToLch(hex), ink = inkFor(hex), step = contrast(ink, '#000000') > 7 ? -0.02 : 0.02;
  let shade = hex;
  for (let L = lch.L + 2 * step; contrast(shade, ink) < 5.5 && L > 0 && L < 1; L += step) shade = lchToHex({ ...lch, L });
  return shade;
}
// The same paint fresh on a brush: brighter than a dark or middling wall, deeper than a pale one.
export function wetShade(hex) {
  const { L, C, h } = hexToLch(hex);
  return lchToHex({ L: L < 0.72 ? L + 0.2 : L - 0.24, C: C < 0.03 ? C : Math.max(C, 0.14), h });
}

const NAMES = [
  [15, 'Wine', 'Raspberry', 'Rose'], [35, 'Oxblood', 'Brick', 'Salmon'], [60, 'Umber', 'Terracotta', 'Apricot'],
  [84, 'Walnut', 'Ochre', 'Honey'], [108, 'Bronze', 'Mustard', 'Straw'], [132, 'Olive', 'Moss', 'Lime'],
  [162, 'Forest', 'Fern', 'Mint'], [195, 'Spruce', 'Teal', 'Seafoam'], [232, 'Petrol', 'Lagoon', 'Sky'],
  [266, 'Navy', 'Cobalt', 'Powder blue'], [292, 'Indigo', 'Iris', 'Periwinkle'], [325, 'Aubergine', 'Violet', 'Lilac'],
  [350, 'Plum', 'Orchid', 'Pink'], [361, 'Wine', 'Raspberry', 'Rose'],
];
export function colorName(hex) {
  const { L, C, h } = hexToLch(hex);
  if (C < 0.03) return ['Soot', 'Slate', 'Pewter', 'Stone', 'Chalk'][L < 0.3 ? 0 : L < 0.48 ? 1 : L < 0.66 ? 2 : L < 0.85 ? 3 : 4];
  const name = NAMES.find(n => h < n[0])[L < 0.42 ? 1 : L < 0.7 ? 2 : 3];
  return C < 0.06 ? 'Dusty ' + name.toLowerCase() : name;
}
