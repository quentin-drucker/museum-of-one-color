import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeIndex, suggest, sift, options, readPeriod, slips } from '../src/search.js';

const works = JSON.parse(readFileSync(new URL('../public/art/works.json', import.meta.url)));
const index = makeIndex(works);
const first = text => { const [o] = suggest(index, text); return o && (o.pick?.label ?? o.work.title); };

test('misspelled artists are still found', () => {
  const tries = {
    'van goh': 'Vincent van Gogh', 'vincent van gough': 'Vincent van Gogh', monay: 'Claude Monet', 'claud monet': 'Claude Monet', gogan: 'Paul Gauguin', renwar: 'Pierre-Auguste Renoir',
    cezane: 'Paul Cézanne', rembrant: 'Rembrandt', vermer: 'Johannes Vermeer', 'boticelli': 'Sandro Botticelli', carravagio: 'Caravaggio', velasquez: 'Diego Velázquez', 'da vinchi': 'Leonardo da Vinci',
    hokusi: 'Hokusai', degah: 'Edgar Degas', munk: 'Edvard Munch', 'tolouse lautrec': 'Henri de Toulouse-Lautrec', klimpt: 'Gustav Klimt', raphal: 'Raphael', breugel: 'Pieter Bruegel the Elder',
  };
  const wrong = Object.entries(tries).filter(([typed, name]) => !String(first(typed)).includes(name)).map(([typed, name]) => `${typed}: ${first(typed)}, not ${name}`);
  assert.deepEqual(wrong, []);
});
test('museums, periods, genres and mediums are found by name', () => {
  assert.match(first('louvre'), /Louvre/); assert.match(first('luvre'), /Louvre/); assert.match(first('rijks'), /Rijksmuseum/);
  assert.equal(first('1889'), '1889'); assert.equal(first('17th century'), '1600s'); assert.equal(first('1880s'), '1880s');
  assert.equal(first('still life'), 'Still life'); assert.equal(first('impresionism'), 'Impressionism'); assert.equal(first('fresco'), 'Fresco');
  assert.equal(first('mona lisa'), 'Mona Lisa'); assert.equal(first('star'), 'The Starry Night');
  assert.deepEqual(readPeriod('1870-1890'), { type: 'period', label: '1870–1890', from: 1870, to: 1890 });
  assert.equal(readPeriod('flowers'), null);
  assert.deepEqual(suggest(index, 'zzqxw'), []); assert.deepEqual(suggest(index, '  '), []);
});
test('one kind of filter widens, another narrows, and the numbers offered are true', () => {
  const a = { type: 'artist', label: 'Claude Monet' }, b = { type: 'artist', label: 'Vincent van Gogh' }, l = { type: 'genre', label: 'Landscape' };
  assert.equal(sift(works, [a, b]).length, sift(works, [a]).length + sift(works, [b]).length);
  const both = sift(works, [a, l]);
  assert.ok(both.length && both.every(w => w.artist === a.label && w.genres.includes(l.label)));
  for (const list of Object.values(options(works))) for (const { n, fame, ...pick } of list) assert.equal(sift(works, [pick]).length, n, pick.label);
});
test('slips counts typing errors', () => {
  assert.equal(slips('monet', 'monet'), 0); assert.equal(slips('mnoet', 'monet'), 1); assert.equal(slips('rembra', 'rembrandt'), 0);
});
