// Finding works: suggestions that forgive spelling, and filters that combine.
// A pick is { type, label } plus { from, to } for a period. Picks of one type widen the search, different types narrow it.
export const TYPES = { artist: 'Artist', museum: 'Museum', period: 'Period', genre: 'Genre', medium: 'Medium', style: 'Style' };

export const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const split = s => fold(s).split(' ').filter(Boolean);
// Roughly how a word sounds, so "gogan" meets Gauguin and "monay" meets Monet
export const sound = w => w.replace(/sch/g, 'sh').replace(/ph/g, 'f').replace(/eaux?|aux|ault$|au/g, 'o').replace(/oi/g, 'wa').replace(/ou/g, 'u').replace(/gu(?=[eiy])/g, 'g').replace(/qu/g, 'k')
  .replace(/c(?=[eiy])/g, 's').replace(/ck|c(?!h)/g, 'k').replace(/(et|ay|ey|ez|er)$/g, 'e').replace(/ij|ie|y/g, 'i').replace(/(.)\1/g, '$1').replace(/([^aeiou])[tsx]$/g, '$1');

// Slips between what was typed and a word, or the start of it: a letter wrong, missing, extra, or two swapped
export function slips(typed, word, whole = false) {
  let older, old = Array.from({ length: word.length + 1 }, (_, j) => j);
  for (let i = 1; i <= typed.length; i++) {
    const row = [i];
    for (let j = 1; j <= word.length; j++) {
      row[j] = Math.min(old[j] + 1, row[j - 1] + 1, old[j - 1] + (typed[i - 1] !== word[j - 1]));
      if (i > 1 && j > 1 && typed[i - 1] === word[j - 2] && typed[i - 2] === word[j - 1]) row[j] = Math.min(row[j], older[j - 2] + 1);
    }
    older = old; old = row;
  }
  return whole ? old[word.length] : Math.min(...old.slice(Math.max(1, typed.length - 1)), old[word.length]);
}
// 0 is a perfect fit; null is no fit
function fit(typed, heard, entry) {
  let best = Infinity;
  for (let i = 0; i < entry.words.length; i++) {
    const w = entry.words[i];
    if (w === typed) return 0;
    if (w.startsWith(typed)) { best = Math.min(best, 0.12); continue; }
    if (typed.length < 3 || best < 0.5) continue;
    const allowed = typed.length < 5 ? 1 : typed.length < 9 ? 2 : 3;
    const spelled = slips(typed, w) + (typed[0] !== w[0] ? 0.8 : 0), told = heard.length > 2 ? slips(heard, entry.sounds[i], true) * 1.1 + 0.6 : Infinity;
    const n = Math.min(spelled <= allowed ? spelled : Infinity, told <= allowed ? told : Infinity);
    best = Math.min(best, n);
  }
  return best === Infinity ? null : best;
}

const century = y => Math.floor(y / 100) * 100;
export const centuryName = c => (c < 0 ? `${-c}s BC` : c < 1000 && c % 1000 === 0 ? 'Before 100' : `${c}s`);
const nth = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
const middle = w => (w.years[0] + w.years[1]) / 2;
const has = {
  artist: (w, p) => w.artist === p.label, museum: (w, p) => w.museum === p.label, medium: (w, p) => w.kind === p.label,
  genre: (w, p) => w.genres.includes(p.label), style: (w, p) => w.styles.includes(p.label),
  period: (w, p) => w.years[0] !== null && middle(w) >= p.from && middle(w) <= p.to,
  words: (w, p) => split(p.label).every(t => w.words.some(x => x.startsWith(t))),
};
export const samePick = (a, b) => a.type === b.type && a.label === b.label;
export function sift(works, picks) {
  const groups = Object.values(Object.groupBy ? Object.groupBy(picks, p => p.type) : picks.reduce((o, p) => ((o[p.type] ||= []).push(p), o), {}));
  return works.filter(w => groups.every(g => g.some(p => has[p.type](w, p))));
}
// Every value of every filter, with how many works have it, most first
export function options(works) {
  const found = Object.fromEntries(Object.keys(TYPES).map(t => [t, new Map()]));
  const add = (type, label, w) => { if (label) { const o = found[type].get(label) || { type, label, n: 0, fame: 0 }; o.n++; o.fame += w.fame; found[type].set(label, o); } };
  for (const w of works) {
    if (w.artist !== 'Unknown artist') add('artist', w.artist, w);
    add('museum', w.museum, w); add('medium', w.kind, w);
    w.genres.forEach(g => add('genre', g, w)); w.styles.forEach(s => add('style', s, w));
    if (w.years[0] !== null) { const c = century(middle(w)); add('period', centuryName(c), w); Object.assign(found.period.get(centuryName(c)), { from: c, to: c + 99.5 }); }
  }
  return Object.fromEntries(Object.entries(found).map(([t, m]) => [t, [...m.values()].sort(t === 'period' ? (a, b) => a.from - b.from : (a, b) => b.n - a.n || b.fame - a.fame)]));
}

export function makeIndex(works) {
  const all = options(works), cities = new Map(works.map(w => [w.museum, w.city]));
  for (const w of works) w.words = split(`${w.title} ${w.tags || ''}`);
  const entry = (pick, text, weight, work) => { const words = [...new Set(split(text))]; return { pick, work, words, sounds: words.map(sound), weight }; };
  const entries = Object.values(all).flat().map(o => {
    const extra = o.type === 'museum' ? cities.get(o.label) || '' : o.type === 'period' ? nth(Math.floor(o.from / 100) + 1) + ' century' : '';
    const { type, label, from, to } = o;
    return entry(type === 'period' ? { type, label, from, to } : { type, label }, `${label} ${extra}`, 0.9 + Math.min(0.5, Math.log10(o.n + 1) * 0.3) + (type === 'artist' ? 0.2 : 0));
  });
  return { works, entries: [...entries, ...works.map(w => entry(null, w.title, Math.min(0.55, w.fame / 100), w))] };
}
// A year, a decade, a century or a span, typed as such
export function readPeriod(text) {
  const t = fold(text), span = text.match(/^\s*(\d{3,4})\s*(?:-|–|to)\s*(\d{3,4})\s*$/);
  if (span && +span[1] <= +span[2]) return { type: 'period', label: `${span[1]}–${span[2]}`, from: +span[1], to: +span[2] };
  let m = t.match(/^(\d{3,4})s$/);
  if (m) { const y = +m[1], long = y % 100 === 0; return { type: 'period', label: `${y}s`, from: y, to: y + (long ? 99.5 : 9.5) }; }
  m = t.match(/^(\d{1,2})(st|nd|rd|th)( c.*)?$/);
  if (m && +m[1] > 1 && +m[1] < 22) { const y = (m[1] - 1) * 100; return { type: 'period', label: `${y}s`, from: y, to: y + 99.5 }; }
  m = t.match(/^(\d{4})$/);
  return m && +m[1] < 2100 ? { type: 'period', label: m[1], from: +m[1], to: +m[1] } : null;
}
// Best first: filters, then single works. The last item offers a plain search of titles when some match.
export function suggest(index, text, n = 9) {
  const typed = split(text), heard = typed.map(sound), when = readPeriod(text);
  if (!typed.length) return [];
  const out = [];
  for (const e of index.entries) {
    let cost = 0;
    for (let i = 0; i < typed.length; i++) { const f = fit(typed[i], heard[i], e); if (f === null) { cost = null; break; } cost += f; }
    if (cost === null) continue;
    cost += Math.max(0, e.words.length - typed.length) * 0.03 + (e.work ? 0.35 : 0);
    out.push({ pick: e.pick, work: e.work, cost: cost / typed.length ** 0.5 - e.weight, exact: typed.every(t => e.words.some(w => w.startsWith(t))) });
  }
  // Something spelled just as typed comes before guesses at a misspelling
  if (out.some(o => o.exact)) for (const o of out) if (!o.exact) o.cost += 1.2;
  out.sort((a, b) => a.cost - b.cost);
  const list = out.filter(o => o.cost < (out[0]?.cost ?? 0) + 0.9).slice(0, n);
  if (when && !list.some(o => o.pick && samePick(o.pick, when)) && sift(index.works, [when]).length) list.unshift({ pick: when });
  const words = { type: 'words', label: text.trim() }, titled = sift(index.works, [words]).length;
  if (titled > 1 && typed.join('').length > 2) list.splice(Math.min(list.length, n - 1), Infinity, { pick: words, n: titled });
  return list;
}
