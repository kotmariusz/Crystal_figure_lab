// SPDX-License-Identifier: GPL-3.0-or-later
// The size of a figure from the page of a document, the lines for LaTeX, texts that were moved, and distances between layers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { example, close } from './setup.mjs';
import { loadFamily } from '../js/font.js';
import { readCif } from '../js/cif.js';
import { FIT, measures, marginsFor, letterSize, readLength, toLatex, latexCode, pageAround, TEX } from '../js/document.js';
import { newDoc, put, view, restore, save, fitTo, sizeTo, resize, mark, VIEW } from '../js/state.js';
import { drawPage, places } from '../js/page.js';
import { layerSteps, supercell, addVacuum, describe } from '../js/crystal.js';
import { markKey } from '../js/scene.js';
import { loadCharts } from '../js/charts.js';

await Promise.all(['sans', 'roman', 'dejavu'].map(loadFamily));
const load = async (n = 'mos2_2h') => newDoc((await readCif(example(n)))[0]);
const words = i => i.k === 'text' ? i.t.runs.map(r => r.s).join('') : '', find = (p, t) => p.items.find(i => words(i) === t);

test('the figure takes its share of the text of a LaTeX document', () => {
  const f = { ...FIT, base: 12, ...marginsFor('article', { ...FIT, base: 12 }) }, m = measures(f);
  assert.ok(close(m.text.w, 390 * TEX, .02) && close(m.text.h, 592 * TEX, .02), 'as \\the\\textwidth prints it for 12 pt on A4');
  assert.ok(close(m.w, .75 * 390 * TEX, .02) && close(m.h, .35 * 592 * TEX, .02));
  const two = { ...FIT, base: 10, ...marginsFor('two', { ...FIT, base: 10 }), width: 100 };
  assert.ok(close(measures({ ...two, across: false }).w, 221 * TEX, .02), 'one column'); assert.ok(close(measures(two).w, 452 * TEX, .02), 'both columns');
  assert.ok(close(measures({ ...FIT, of: 'page', width: 50, height: 50 }).w, 105)); assert.equal(marginsFor('two', { w: 148, h: 210, base: 10 }), null);
  assert.deepEqual([10, 11, 12].map(base => letterSize({ base, letters: 'footnotesize' })), [8, 9, 10]);
  for (const [t, mm] of [['25', 25], ['2,5 cm', 25], ['1in', 25.4], ['345pt', 345 * TEX], ['72 bp', 25.4]]) assert.ok(close(readLength(t), mm, 1e-9), t);
  assert.ok(Number.isNaN(readLength('wide')));
});

test('choosing a share changes the page, its letters and everything that was moved', async () => {
  let doc = put(put(put(await load(), ['views', 1, 'legend', 'dx'], 20), ['views', 1, 'move'], { caption: [10, -10] }), ['page', 'titleAt'], [4, 0]);
  const a = fitTo(doc, { width: 100, height: 40 }), k = a.page.w / doc.page.w;
  assert.ok(close(a.page.w, measures(a.page.fit).w) && close(a.page.h, .4 * measures(a.page.fit).text.h, .01)); assert.equal(a.page.margin, 1);
  assert.deepEqual(a.page.text, { title: 9, caption: 9, label: 9, tick: 9 }, 'footnotesize of 11 pt');
  const s = Math.sqrt(k * a.page.h / doc.page.h); assert.ok(close(a.views[1].legend.dx, 20 * s, 1e-3) && close(a.views[1].move.caption[1], -10 * s, 1e-3) && close(a.page.titleAt[0], 4 * s, 1e-3));
  // letters chosen by hand stay when the width changes, and follow another size of the text
  const own = put(a, ['page', 'text', 'label'], 7); assert.equal(fitTo(own, { width: 50 }).page.text.label, 7); assert.equal(fitTo(own, { base: 12 }).page.text.label, 10);
  // there and back again
  const back = resize(resize(doc, 100, 80), 297, 210); assert.ok(close(back.views[1].legend.dx, 20, .01) && close(back.views[1].compass.size, 8, .01));
  // free places go along
  const free = { ...doc, page: { ...doc.page, layout: 'free' }, views: doc.views.map(v => ({ ...v, box: { x: 29.7, y: 21, w: 59.4, h: 42 } })) }, r = places(resize(free, 148.5, 105))[0];
  assert.deepEqual(r, { x: 14.85, y: 10.5, w: 29.7, h: 21 });
  const paper = sizeTo(a, 297, 210); assert.equal(paper.page.fit.on, false); assert.equal(paper.page.text.label, 9.5); assert.equal(sizeTo(doc, 90, 70, 7).page.text.label, 7);
  assert.equal(restore(save(a)).page.fit.width, 100);
});

test('the lines for LaTeX', () => {
  for (const [a, b] of [['MoS_2', 'MoS$_{2}$'], ['P6_3/mmc', 'P6$_{3}$/mmc'], ['Along \\i{a}', 'Along $a$'], ['[1\\bar{1}0]', '[1$\\bar{1}$0]'], ['5 % & #1', '5 \\% \\& \\#1'], ['\\alpha = 90°', '$\\alpha$ = 90$^\\circ$'], ['3.16 Å', '3.16 \\AA{}'], ['E_{gap}', 'E$_{\\mathrm{gap}}$'], ['\\b{2H}', '\\textbf{2H}']]) assert.equal(toLatex(a), b);
  const c = latexCode({ ...FIT, on: true }, 'MoS2 fig.pdf', 'MoS_2', [['(a)', 'Along \\i{c}'], ['(b)', ''], ['(c)', 'Band structure']]);
  assert.match(c, /\\includegraphics\[width=0\.75\\textwidth\]\{MoS2 fig\.pdf\}/); assert.match(c, /\\caption\{MoS\$_\{2\}\$: \(a\) along \$c\$, \(c\) Band structure\.\}/); assert.match(c, /\\label\{fig:mos2-fig\}/);
  assert.match(latexCode({ ...FIT, on: true, cols: 2, across: true, width: 100 }, 'a.pdf', '', []), /figure\*[\s\S]*width=\\textwidth/); assert.match(latexCode({ ...FIT, on: true, cols: 2, across: false }, 'a.pdf', '', []), /0\.75\\columnwidth/);
  assert.match(latexCode(FIT, 'a.pdf', '', []), /\\includegraphics\{a\.pdf\}/);
});

test('the page around the figure: text beside and below it, none on it', () => {
  for (const f of [{ ...FIT }, { ...FIT, ...marginsFor('two', { ...FIT }), kind: 'two', across: false }]) {
    const m = measures(f), a = pageAround(f, 'roman');
    assert.ok(a.items.length > 25);
    for (const i of a.items) { const x = i.x + a.x, y = i.y + a.y; assert.ok(x > m.text.x - 1e-6 && x + i.t.w < m.text.x + m.text.w + 1e-6 && y < m.text.y + m.text.h && y > m.text.y); assert.ok(i.y > m.h || i.x > m.w, 'not on the figure'); }
  }
});

test('distances between layers: the gap, and from middle to middle', async () => {
  const at = async (n, change = x => x) => { const d = await load(n), cr = change(d.crystal); return layerSteps(cr, d.look.bonds).map(s => [s.gap, s.mid].map(x => +x.toFixed(2))); };
  assert.deepEqual(await at('mos2_2h'), [[2.98, 6.16]]);
  assert.deepEqual(await at('graphite'), [[3.36, 3.36]], 'flat layers: both are the same');
  assert.deepEqual(await at('mos2_2h', c => supercell(c, [[2, 0, 0], [0, 2, 0], [0, 0, 1]])), [[2.98, 6.16]]);
  assert.deepEqual(await at('mos2_2h', c => addVacuum(c, 15)), [[2.98, 6.16]], 'the empty space of a slab is no gap');
  for (const n of ['mos2_layer', 'graphene', 'silicon', 'nacl']) assert.deepEqual(await at(n), [], n);
  const [gap, mid] = (await at('bi2se3'))[0]; assert.ok(gap > 2 && gap < 3 && mid > 9 && mid < 10, `Bi₂Se₃: ${gap}, ${mid}`);
  const d = await load(); assert.match(describe(d.crystal, d.look.bonds).text, /2\.98 Å between the outermost atoms, 6\.16 Å from middle to middle/);
});

test('the distance is drawn to scale, moves as told, and leaves the crystal alone', async () => {
  const doc = put(await load(), ['views', 0, 'layers'], { ...VIEW.layers, on: true }), v = d => drawPage(d).views[0], items = d => [...v(d).body, ...v(d).rest], label = d => items(d).find(i => words(i) === '2.98 Å');
  assert.ok(label(doc));
  const spot = v(doc).spots.find(s => s.name === 'layers'); assert.ok(close(spot.h - 1.6, 2.98265 * v(doc).place.s, 1e-6), 'the arrow is as long as the gap');
  const out = put(doc, ['views', 0, 'layers', 'dx'], 5); assert.ok(close(label(out).x - label(doc).x, 5, 1e-6)); assert.deepEqual(v(out).place, v(doc).place);
  const left = v(put(doc, ['views', 0, 'layers', 'side'], 'l')); assert.ok(left.spots.find(s => s.name === 'layers').x < Math.min(...left.hits.map(h => h.x)));
  assert.ok(items(put(doc, ['views', 0, 'layers', 'what'], 'both')).some(i => words(i) === '6.16 Å'));
  const top = put(await load(), ['views', 2, 'layers'], { ...VIEW.layers, on: true }); assert.ok(!drawPage(top).views[2].spots.some(s => s.name === 'layers'), 'from above there is nothing to see');
  const three = put(put(doc, ['views', 0, 'range', 2], [0, 2]), ['views', 0, 'layers', 'all'], true); assert.equal(items(three).filter(i => words(i) === '2.98 Å').length, 3);
});

test('texts move by themselves: a measured value, a caption, a letter, a length, the title', async () => {
  const base = await load(), at = [{ i: 0, n: [0, 0, 0] }, { i: 2, n: [0, 0, 0] }], key = markKey(at), doc = put(put(base, ['views', 0, 'marks'], [mark(at)]), ['views', 0, 'dims'], { ...VIEW.dims, on: true, style: 'edge' }), p = drawPage(doc), spots = p.views[0].spots.filter(s => s.name === 'text');
  assert.deepEqual(spots.map(s => s.key).sort(), ['caption', 'edge b', 'edge c', 'letter', key].sort());
  for (const s of spots) {
    const q = drawPage(put(doc, ['views', 0, 'move'], { [s.key]: [3, -2] })), t = q.views[0].spots.find(x => x.key === s.key);
    assert.ok(close(t.x - s.x, 3) && close(t.y - s.y, -2), s.key);
    for (const o of spots) if (o !== s) { const u = q.views[0].spots.find(x => x.key === o.key); assert.ok(close(u.x, o.x) && close(u.y, o.y), `${o.key} stays when ${s.key} moves`); }
    assert.deepEqual(q.views[0].place, p.views[0].place); assert.equal(q.views[1].body, p.views[1].body, 'the other views are not even drawn again');
  }
  const t = drawPage(put(doc, ['page', 'titleAt'], [5, 1])); assert.ok(close(t.titleBox.x - p.titleBox.x, 5) && close(t.titleBox.y - p.titleBox.y, 1));
  // a moved value may stand outside its view, also when the crystal is enlarged and cut off
  const big = drawPage(put(put(doc, ['views', 0, 'zoom'], 3), ['views', 0, 'move'], { [key]: [-60, 0] })).views[0]; assert.ok(big.clip && big.rest.some(i => words(i).endsWith('Å') && i.moved) && !big.body.some(i => i.moved));
});

test('own words, colour and decimals of a measured value; figures from before still open', async () => {
  const at = [{ i: 0, n: [0, 0, 0] }, { i: 2, n: [0, 0, 0] }], doc = await load(), show = m => { const p = drawPage(put(doc, ['views', 0, 'marks'], [{ ...mark(at), ...m }])).views[0]; return [...p.body, ...p.rest]; };
  const plain = show({}).find(i => /^\d\.\d\d Å$/.test(words(i))); assert.equal(plain.c, '#b3261e'); const n = parseFloat(words(plain));
  assert.ok(show({ digits: 3 }).some(i => words(i) === `${words(i)}` && /^\d\.\d{3} Å$/.test(words(i)))); assert.ok(show({ text: 'd_1' }).some(i => words(i) === 'd1' && i.t.runs.length === 2));
  assert.equal(show({ color: '#0000ff' }).find(i => words(i) === words(plain)).c, '#0000ff'); assert.equal(show({ line: false }).filter(i => i.dash).length, 0); assert.ok(n > 2);
  const old = restore({ ...JSON.parse(save(doc)), views: [{ marks: [at] }] }); assert.deepEqual(old.views[0].marks, [mark(at)]); assert.equal(old.views[0].kind, 'crystal'); assert.deepEqual(old.files, {});
  assert.deepEqual(view({}).move, {}); assert.deepEqual(restore(save(put(doc, ['views', 0, 'move'], { caption: [1, 2] }))).views[0].move, { caption: [1, 2] });
});

test('long captions go on in the next line, and all views make room for them', async () => {
  const doc = await load(), long = put(doc, ['views', 1, 'caption'], 'Two layers of 2H-MoS_2 seen along \\i{b}*, with the distance between them and the cell'), p = drawPage(long), v = p.views[1], lines = v.rest.filter(i => i.k === 'text' && Math.abs(i.t.size - 11 * 25.4 / 72) < 1e-9 && !/^\(/.test(words(i)));
  assert.ok(lines.length === 2 && lines.every(l => l.x > v.rect.x - 1e-6 && l.x + l.t.w < v.rect.x + v.rect.w + 1e-6), 'two lines, both inside'); assert.equal(lines.map(words).join(' '), 'Two layers of 2H-MoS2 seen along b*, with the distance between them and the cell');
  assert.ok(close(p.views[0].area.y, v.area.y) && v.area.y > drawPage(doc).views[1].area.y + 4, 'the views of a row still begin at the same height');
  assert.equal(v.spots.filter(s => s.key === 'caption').length, 1, 'and move as one');
});

test('pieces that would meet in a small view stand above each other, until one of them is moved', async () => {
  const all = v => ({ ...v, dims: { ...v.dims, on: true }, compass: { ...v.compass, on: true, corner: 'bl' }, bar: { ...v.bar, on: true } }), doc = await load(), d = { ...doc, views: doc.views.map(all) }, spots = x => drawPage(x).views[2].spots.filter(s => s.name !== 'text');
  const meet = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, s = spots(d); assert.equal(s.length, 3);
  for (const a of s) for (const b of s) if (a !== b) assert.ok(!meet(a, b), `${a.name} and ${b.name}`);
  // the hand takes a piece where it stands: the way it was lifted counts as its offset
  const c = s.find(x => x.name === 'compass'); assert.ok(c.up < -5); const moved = spots(put(put(d, ['views', 2, 'compass', 'dy'], c.up), ['views', 2, 'compass', 'dx'], 1)).find(x => x.name === 'compass'); assert.ok(close(moved.y, c.y) && close(moved.x, c.x + 1));
});

test('the figure that comes with the page opens, with its chart', async () => {
  const d = restore(readFileSync(new URL('../examples/graphite_figure.json', import.meta.url), 'utf8')); await loadCharts([[d.files.bands, 1]]); const p = drawPage(d);
  assert.deepEqual(d.views.map(v => v.kind), ['crystal', 'crystal', 'chart']); assert.ok(p.views[2].body.length > 10 && !p.views[2].empty); assert.ok(find(p, '3.36 Å'));
  assert.ok(p.views[2].body.filter(i => i.k === 'text').every(i => i.t.runs[0].font.name.startsWith('roman')), 'in the typeface of the figure');
});
