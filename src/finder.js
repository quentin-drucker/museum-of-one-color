import { TYPES, options, sift, suggest, samePick } from './search.js';

// The search bar above the paints. Its drawer opens upward: suggestions while typing, otherwise the filters, and always the works found.
const $ = id => document.getElementById(id);
const make = (name, props = {}, ...children) => { const e = Object.assign(document.createElement(name), props); e.append(...children); return e; };
const PAGE = 48;

export class Finder {
  constructor(index, { change, visit, open, close }) {
    Object.assign(this, { index, change, visit, onopen: open, onclose: close });
    this.picks = []; this.tab = 'artist'; this.at = -1; this.list = []; this.shown = PAGE;
    const box = this.box = $('query');
    box.addEventListener('focus', () => this.toggle(true));
    box.addEventListener('input', () => { this.at = -1; this.toggle(true); this.draw(); });
    box.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!this.list.length) return;
        e.preventDefault();
        this.at = (this.at + (e.key === 'ArrowDown' ? 1 : -1) + this.list.length + (this.at < 0 && e.key === 'ArrowUp' ? 1 : 0)) % this.list.length;
        this.mark();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (this.list.length) this.take(this.list[Math.max(0, this.at)]); else if (!box.value) this.toggle(false);
      } else if (e.key === 'Backspace' && !box.value && this.picks.length) this.set(this.picks.slice(0, -1));
    });
    $('find').addEventListener('submit', e => e.preventDefault());
    $('find').addEventListener('keydown', e => { if (e.key === 'Escape' && this.isOpen) { e.stopPropagation(); this.toggle(false); box.blur(); } });
    $('bar').addEventListener('pointerdown', e => { if (e.target.closest('button, input')) return; e.preventDefault(); box.focus(); });
    $('clear').onclick = () => { this.set([]); box.focus(); };
    $('close').onclick = () => { this.toggle(false); box.blur(); };
    $('found').addEventListener('scroll', e => { const t = e.target; if (t.scrollTop + t.clientHeight > t.scrollHeight - 300 && this.shown < this.listed.length) { this.shown += PAGE; this.thumbs(); } });
    $('tabs').append(...Object.entries(TYPES).map(([type, name]) => make('button', { type: 'button', textContent: name, id: 'tab-' + type, onclick: () => { this.tab = type; this.box.value = ''; this.draw(); $('offers').scrollTop = 0; } })));
    this.works = index.works;
    this.bar();
  }
  get isOpen() { return !$('drawer').hidden; }
  toggle(on) {
    if (on === this.isOpen) return;
    $('drawer').hidden = !on; $('close').hidden = !on;
    this.box.setAttribute('aria-expanded', on);
    document.body.classList.toggle('finding', on);
    if (on) { this.draw(); this.onopen(); } else { this.box.value = ''; this.at = -1; this.onclose(); }
  }
  // Changes the filters without telling anyone, for "Start over" and its undo
  put(picks) { this.picks = picks; this.works = picks.length ? sift(this.index.works, picks) : this.index.works; this.shown = PAGE; this.bar(); if (this.isOpen) this.draw(); }
  set(picks) { this.box.value = ''; this.at = -1; this.put(picks); this.change(this.works, picks); }
  add(pick) { this.set(this.picks.some(p => samePick(p, pick)) ? this.picks.filter(p => !samePick(p, pick)) : [...this.picks, pick]); }
  take({ pick, work }) { if (work) { this.toggle(false); this.box.blur(); this.visit(work); } else this.add(pick); }
  bar() {
    $('picks').replaceChildren(...this.picks.map(p => make('button', { type: 'button', textContent: p.type === 'words' ? `“${p.label}”` : p.label, title: 'Remove this filter', ariaLabel: `Remove ${p.label}`, onclick: () => this.add(p) })));
    $('clear').hidden = !this.picks.length;
    this.box.placeholder = this.picks.length ? 'Add another' : 'Search artists, museums, periods, titles';
    const n = this.works.length;
    $('tally').textContent = `${n.toLocaleString('en-US')} ${n === 1 ? 'work' : 'works'}`;
  }
  draw() {
    const typed = this.box.value.trim(), offers = $('offers');
    $('drawer').classList.toggle('typing', !!typed);
    for (const type of Object.keys(TYPES)) { const b = $('tab-' + type); b.setAttribute('aria-pressed', !typed && type === this.tab); b.classList.toggle('used', this.picks.some(p => p.type === type)); }
    if (typed) {
      this.list = suggest(this.index, typed); this.shows = null;
      offers.setAttribute('role', 'listbox');
      offers.replaceChildren(...this.list.map((o, i) => make('button', { type: 'button', id: 'offer-' + i, role: 'option', tabIndex: -1, onclick: () => this.take(o), onpointermove: () => { if (this.at !== i) { this.at = i; this.mark(); } } },
        ...(o.work ? [make('img', { src: `./art/t/${o.work.id}.webp`, alt: '' })] : []),
        make('span', {}, make('b', { textContent: o.work ? o.work.title : o.pick.type === 'words' ? `Titles with “${o.pick.label}”` : o.pick.label }), make('i', { textContent: o.work ? o.work.artist : o.pick.type === 'words' ? 'Search' : TYPES[o.pick.type] })),
        make('em', { textContent: o.work ? '' : sift(this.index.works, [o.pick]).length })))
      );
      if (!this.list.length) offers.append(make('p', { textContent: `Nothing here is called “${typed}”. Try an artist, a museum, a year such as 1889, or a subject such as portrait.` }));
      this.mark();
    } else {
      this.list = [];
      offers.removeAttribute('role');
      // Numbers follow the other filters, so nothing offered leads to an empty room
      const rest = sift(this.index.works, this.picks.filter(p => p.type !== this.tab));
      const chosen = o => this.picks.some(p => samePick(p, o));
      offers.replaceChildren(...options(rest)[this.tab].sort((a, b) => (this.tab === 'period' ? 0 : chosen(b) - chosen(a))).slice(0, 120).map(({ n, fame, ...pick }) => make('button', { type: 'button', ariaPressed: chosen(pick), onclick: () => this.add(pick) }, pick.label + ' ', make('em', { textContent: n }))));
    }
    if (!this.list.length) this.thumbs(true);
  }
  mark() {
    const o = this.list[Math.max(0, this.at)];
    if (o && o !== this.shows) { this.shows = o; this.thumbs(true, o.work ? [o.work] : sift(this.index.works, [...this.picks.filter(p => p.type !== o.pick.type), o.pick])); }
    [...$('offers').children].forEach((b, i) => b.setAttribute('aria-selected', i === this.at));
    if (this.at >= 0 && this.list.length) { this.box.setAttribute('aria-activedescendant', 'offer-' + this.at); $('offer-' + this.at).scrollIntoView({ block: 'nearest' }); } else this.box.removeAttribute('aria-activedescendant');
  }
  // The works found, or those a suggestion would find
  thumbs(fresh, works = this.works) {
    const found = $('found');
    if (fresh) this.listed = works;
    if (fresh) { this.shown = PAGE; found.scrollTop = 0; found.replaceChildren(); }
    found.append(...this.listed.slice(found.children.length, this.shown).map(w => make('button', { type: 'button', title: `${w.title}, ${w.artist}`, ariaLabel: `Go to ${w.title}, ${w.artist}`, onclick: () => this.take({ work: w }) },
      make('img', { src: `./art/t/${w.id}.webp`, alt: '', loading: 'lazy', width: Math.round(92 * w.ratio), height: 92 }))));
    if (!this.listed.length) found.append(make('p', { textContent: 'No work fits all of these filters. Remove one to widen the search.' }));
  }
}
