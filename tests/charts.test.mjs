// SPDX-License-Identifier: GPL-3.0-or-later
// Charts from other programs: reading SVG, PDF and pictures, and drawing them as views of a figure.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { example, close } from './setup.mjs';
import { loadFamily, font } from '../js/font.js';
import { readCif } from '../js/cif.js';
import { readSvg, withLetters, letterSizes, bare, parsePath, colour, familyOf } from '../js/svgin.js';
import { PdfFile } from '../js/pdfin.js';
import { kindOf, readPng, readJpg, pixels, pdfImage } from '../js/raster.js';
import { takeFile, chartOf, loadCharts } from '../js/charts.js';
import { fromBase64, toText, unpack } from '../js/bytes.js';
import { newDoc, put, save, restore, view, setUp, filesOf, Store } from '../js/state.js';
import { drawPage, slots, shown, places } from '../js/page.js';
import { toPdf, findNote } from '../js/pdf.js';
import { toSvg } from '../js/svg.js';
import { around } from '../js/vec.js';

await Promise.all(['sans', 'serif', 'roman', 'dejavu'].map(loadFamily));
// 5 x 4 pixels in every kind of PNG: red is 40 times the column, green 60 times the row, blue 128
const SMALL = {
  'rgb.png': 'iVBORw0KGgoAAAANSUhEUgAAAAUAAAAECAIAAADJUWIXAAAAGElEQVR4XmNkYGjQYGCAIxYGGwZkQIgPAFhIAeJzpyMIAAAAAElFTkSuQmCC',
  'rgba.png': 'iVBORw0KGgoAAAANSUhEUgAAAAUAAAAECAYAAABGM/VAAAAACXBIWXMAAC4jAAAuIwF4pT92AAAAGklEQVR4XmNkYGj4r8HAcA4ZszDYMGAA4gUBpe8GGeOaZs0AAAAASUVORK5CYII=',
  'palette.png': 'iVBORw0KGgoAAAANSUhEUgAAAAUAAAAECAMAAABx7QVyAAAAPFBMVEWgtIB4tIBQtICgeIB4eIBQeIAotIAAtIAoeIAAeICgPIB4PIBQPIAoPIAAPICgAIB4AIBQAIAoAIAAAIDEmg0TAAAAIElEQVR4XmMQFhIU4Gfg4+Xh5mLg5GBlYWZgZ2NiZAAADAEAv09fl3gAAAAASUVORK5CYII=',
  'laced.png': 'iVBORw0KGgoAAAANSUhEUgAAAAUAAAAECAIAAAG+VlKBAAAAM0lEQVR4nAXBwQAAAAgEwcUJIohw7rkoQQTYDCCLDEKcuJHCIBUToa122rTbwlnnnDn3fKSiF0mAtIWTAAAAAElFTkSuQmCC',
  'grey.png': 'iVBORw0KGgoAAAANSUhEUgAAAAUAAAAECAAAAABjWKqcAAAAE0lEQVR4XmNk0NDQ0GBiAAFkEgANSACoBpv0AgAAAABJRU5ErkJggg==',
  'bits.png': 'iVBORw0KGgoAAAANSUhEUgAAAAUAAAAEAQAAAABuSMjtAAAADUlEQVR4XmOQYGIAQQAAyAAfZ8oldwAAAABJRU5ErkJggg==',
  'greyalpha.png': 'iVBORw0KGgoAAAANSUhEUgAAAAUAAAAECAQAAADsOj3LAAAAFElEQVR4XmNk+K9xDgKZGOAAOxMAuYoE30ijc3kAAAAASUVORK5CYII='
};
const bytes = n => SMALL[n] ? fromBase64(SMALL[n]) : new Uint8Array(readFileSync(new URL('files/' + n, import.meta.url))), text = n => new TextDecoder().decode(bytes(n));
const crystal = async (n = 'mos2_2h') => newDoc((await readCif(example(n)))[0]);
const svg = (inner, more = 'width="100mm" height="50mm" viewBox="0 0 100 50"') => readSvg(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ${more}>${inner}</svg>`);
const PT = 25.4 / 72, near = (a, b, e = 1e-6) => a.forEach((x, i) => assert.ok(close(x, b[i], e), `${a} is not ${b}`));

test('SVG: sizes in all units, and the view box', () => {
  near([svg('').w, svg('').h], [100, 50]);
  near([svg('', 'width="72pt" height="1in"').w, svg('', 'width="72pt" height="1in"').h], [25.4, 25.4]);
  const free = svg('<path d="M0 0H200V100"/>', 'viewBox="0 0 200 100" width="100%"');
  near([free.w, free.h], [200 * 25.4 / 96, 100 * 25.4 / 96]);
  // a square drawing in a wide frame stands in the middle
  near(around(svg('<path d="M0 0H10V10"/>', 'width="100mm" height="50mm" viewBox="0 0 10 10"').shapes[0].d), [25, 0, 75, 50], 1e-4);
});

test('SVG: paths with every command, relative and absolute', () => {
  const end = d => parsePath(d).at(-1).slice(-2);
  near(end('m10,10 5,5 h5 v-5'), [20, 10]);
  near(end('M0 0L1-2.5.5'), [1, -2.5]);
  near(end('M10 10c1 1 2 2 3 3s2 2 4 4'), [17, 17]);
  near(parsePath('M0 0Q10 0 10 10T20 20').at(-1).slice(1), [10, 16.666667, 13.333333, 20, 20, 20], 1e-5);
  // a half circle: its middle point lies on the circle
  const a = parsePath('M0 0A5 5 0 0 1 10 0'); assert.equal(a.length, 3); near(a[1].slice(-2), [5, -5], 1e-9);
  assert.equal(parsePath('M0 0a5 5 0 1110 0').length, 3, 'flags without spaces');
  assert.deepEqual(parsePath('M1 1L2 nonsense'), [['M', 1, 1]], 'what follows an error is left out');
});

test('SVG: transforms, groups, copies and styles', () => {
  near(around(svg('<g transform="translate(10,5) scale(2)"><rect x="1" y="1" width="3" height="2"/></g>').shapes[0].d), [12, 7, 18, 11]);
  near(around(svg('<rect width="10" height="2" transform="rotate(90 0 0)"/>').shapes[0].d), [-2, 0, 0, 10]);
  near(around(svg('<defs><rect id="r" width="4" height="4"/></defs><use xlink:href="#r" x="7" y="9"/>').shapes[0].d), [7, 9, 11, 13]);
  const p = svg('<style>.a{fill:red;stroke-width:3} g > .b{stroke:#00f} #c{fill:none}</style><g><rect class="a b" width="1" height="1" style="fill-opacity:.5"/><circle id="c" class="b" r="1" fill="green"/></g>').shapes;
  assert.equal(p[0].f, '#ff0000'); assert.equal(p[0].c, '#0000ff'); assert.equal(p[0].fo, .5); near([p[0].w], [3]);
  assert.equal(p[1].f, null);
  assert.deepEqual(colour('rgb(255 0 0 / 50%)'), ['#ff0000', .5]); assert.deepEqual(colour('hsl(120, 100%, 50%)'), ['#00ff00', 1]); assert.equal(colour('none'), null); assert.deepEqual(colour('SteelBlue'), ['#4682b4', 1]);
  assert.equal(svg('<g display="none"><rect width="9" height="9"/></g><rect width="1" height="1" visibility="hidden"/>').shapes.length, 0);
});

test('SVG: letters stand where the anchor says', () => {
  const at = a => svg(`<text x="50" y="20" font-size="10" text-anchor="${a}" font-family="Arial">Test</text>`).shapes[0], w = font('sans').width('Test') * 10;
  near([at('start').x, at('middle').x, at('end').x], [50, 50 - w / 2, 50 - w]);
  assert.equal(at('start').t.runs[0].font.name, 'sansr');
  const two = svg('<text x="10" y="20" font-size="10" font-family="serif">x<tspan dy="2" font-size="7">2</tspan><tspan dy="-2" font-weight="bold">y</tspan></text>').shapes;
  near(two.map(s => s.y), [20, 22, 20]); assert.deepEqual(two.map(s => s.t.runs[0].font.name), ['serifr', 'serifr', 'serifb']);
  assert.equal(svg('<text transform="translate(5 5) rotate(-90)">a</text>').shapes[0].rot, -90);
  assert.equal(familyOf("'DejaVu Sans', Arial"), 'dejavu'); assert.equal(familyOf('Times New Roman'), 'serif'); assert.equal(familyOf('cmr10'), 'roman'); assert.equal(familyOf('Comic Sans MS'), 'sans');
});

test('SVG: what cannot be drawn here is named', () => {
  assert.deepEqual(svg('<rect width="5" height="5" filter="url(#f)"/>').hard, ['filters']);
  assert.deepEqual(svg('<foreignObject width="9" height="9"/>').hard, ['HTML']);
  assert.throws(() => readSvg('<html></html>'), /no SVG/);
});

test('letters of a Matplotlib chart are found and change their size around their anchor', () => {
  for (const n of ['chart.svg', 'chart-text.svg']) {
    const c = readSvg(text(n)), [main, small, large] = letterSizes(c);
    near([c.w, c.h], [76.2, 50.8], 1e-3); near([main / PT, small / PT, large / PT], [10, 10, 12], .02);
    assert.equal(c.texts.length, 7, `${n}: four numbers, two names, one title`);
    const big = withLetters(c, 1.5), axes = c.shapes.filter((s, i) => !c.texts.some(t => i >= t.from && i < t.to)), same = big.shapes.filter((s, i) => !c.texts.some(t => i >= t.from && i < t.to));
    assert.deepEqual(axes, same, 'only the letters change');
    near([letterSizes(big)[0] / PT], [15], .03);
    c.texts.forEach((t, i) => near([big.texts[i].box[2] - big.texts[i].box[0]], [(t.box[2] - t.box[0]) * 1.5], 1e-6));
    // numbers below the axis keep their upper edge and their middle
    const b = bare(c), below = c.texts.filter(t => (t.box[1] + t.box[3]) / 2 > b[3] - 1 && t.box[2] - t.box[0] < 5);
    assert.equal(below.length, 2);
    for (const t of below) { const q = big.texts[c.texts.indexOf(t)]; if (n === 'chart.svg') near([q.box[1]], [t.box[1]], 1e-6); near([(q.box[0] + q.box[2]) / 2], [(t.box[0] + t.box[2]) / 2], 1e-6); }
  }
});

test('PDF: pages are found in plain, packed and damaged files', async () => {
  for (const n of ['chart.pdf', 'chart-packed.pdf']) {
    const f = await PdfFile.open(bytes(n));
    assert.equal((await f.pages()).length, 1); assert.deepEqual(await f.size(1), { box: [0, 0, 216, 144], turn: 0 });
    const s = text(n).length ? toText(bytes(n)) : '', cut = new Uint8Array([...s.replace(/startxref\s+\d+/g, 'startxref 7')].map(c => c.charCodeAt(0)));
    assert.equal((await (await PdfFile.open(cut)).pages()).length, 1, `${n} without its table`);
  }
  await assert.rejects(PdfFile.open(new TextEncoder().encode('%PDF-1.4\nnothing here')), /PDF file/);
});

test('PDF: a page goes into another file with its fonts and curves', async () => {
  for (const n of ['chart.pdf', 'chart-packed.pdf']) {
    const f = await PdfFile.open(bytes(n)), pic = { unit: [1 / 216, 0, 0, -1 / 144, 0, 1], object: o => f.embed(1, o) };
    const pdf = await toPdf({ w: 100, h: 80, bg: '#ffffff', items: [{ k: 'img', m: [60, 0, 0, 40, 10, 10], pic, o: 1 }] }, {}), out = toText(pdf);
    assert.match(out, /\/Subtype\/Form\/BBox\[0 0 216 144\]/); assert.match(out, /\/FontFile2|\/Type3/); assert.doesNotMatch(out, /undefined|NaN/);
    // the new file can be read by the same reader, and holds the same drawing
    const back = await PdfFile.open(pdf), page = (await back.pages())[0], res = page.own.get('Resources'), form = await back.get(res.get('XObject').get('P1'));
    assert.equal(toText(await back.plain(form)), toText(await f.plain(await f.get((await f.pages())[0].d.get('Contents')))));
    const matrix = /([-\d.]+ ){6}cm \/P1 Do/.exec(toText(await back.plain(await back.get(page.d.get('Contents')))))[0].split(' ').slice(0, 6).map(Number);
    near(matrix, [60 / 216, 0, 0, -40 / 144, 10, 50], 1e-6);
  }
});

test('pictures: PNG of every kind, interlaced as well, and JPEG', async () => {
  const want = (x, y) => [40 * x, 60 * y, 128];
  for (const n of ['rgb.png', 'rgba.png', 'palette.png', 'laced.png']) {
    const p = readPng(bytes(n)), d = await pixels(p);
    assert.deepEqual([p.w, p.h], [5, 4]);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) assert.deepEqual([...d.slice(4 * (5 * y + x), 4 * (5 * y + x) + 4)], [...want(x, y), n === 'rgba.png' ? 255 - 50 * x : 255], n);
  }
  assert.deepEqual([...(await pixels(readPng(bytes('grey.png')))).slice(4, 8)], [40, 40, 40, 255]);
  assert.deepEqual([...(await pixels(readPng(bytes('bits.png')))).slice(8, 16)], [0, 0, 0, 255, 255, 255, 255, 255]);
  assert.deepEqual([...(await pixels(readPng(bytes('greyalpha.png')))).slice(4, 8)], [40, 40, 40, 205]);
  assert.ok(close(readPng(bytes('rgba.png')).dpi, 300, .1));
  const j = readJpg(bytes('photo.jpg')); assert.deepEqual([j.w, j.h, j.parts, j.dpi, j.turned], [40, 32, 3, 150, 1]);
  assert.equal(kindOf(bytes('photo.jpg')), 'jpg'); assert.equal(kindOf(bytes('chart.svg')), 'svg'); assert.equal(kindOf(bytes('chart.pdf')), 'pdf'); assert.equal(kindOf(new TextEncoder().encode('%!PS-Adobe-3.0 EPSF')), 'eps'); assert.equal(kindOf(new TextEncoder().encode('data_MoS2\n_cell_length_a 3.16')), '');
});

test('pictures in a PDF: packed pixels stay as they are, see-through ones get a mask', async () => {
  const run = async n => { const list = [], o = { add: x => list.push(x), ref: i => `${i} 0 R`, stream: async (d, b, done) => ({ head: d, body: b, done }) }; return [await pdfImage(bytes(n), n.endsWith('jpg') ? 'jpg' : 'png', o), list]; };
  const [a] = await run('rgb.png'); assert.match(a.head, /Predictor 15\/Colors 3/); assert.equal((await unpack(a.body)).length, 4 * (1 + 15));
  assert.match((await run('palette.png'))[0].head, /\/Indexed\/DeviceRGB/);
  const [c, masks] = await run('rgba.png'); assert.match(c.head, /\/SMask 1 0 R/); assert.equal(c.body.length, 60); assert.deepEqual([...masks[0].body.slice(0, 3)], [255, 205, 155]);
  assert.match((await run('photo.jpg'))[0].head, /DCTDecode/);
});

const withChart = async (name, more = {}) => { const doc = await crystal(), file = await takeFile(name, bytes(name)); await loadCharts([[file, 1]]); return { ...doc, files: { c1: file }, views: doc.views.map((v, i) => i === 1 ? view({ ...v, kind: 'chart', caption: '', zoom: 1, chart: { file: 'c1', ...more } }) : v) }; };

test('a chart fills its place, and its letters can have the size of the others', async () => {
  const doc = await withChart('chart.svg'), p = drawPage(doc).views[1], [x, y, w, h] = p.place.box;
  assert.ok(x > p.area.x - 1e-6 && y > p.area.y - 1e-6 && x + w < p.area.x + p.area.w + 1e-6 && y + h < p.area.y + p.area.h + 1e-6, 'inside');
  assert.ok(close(w, p.area.w, 1e-6) || close(h, p.area.h, 1e-6), 'and as large as possible');
  const c = chartOf(doc.files.c1), size = d => { const q = drawPage(d).views[1].place; return c.letters[0] * q.s * q.f / PT; };
  assert.ok(size(doc) > 12, `${size(doc)}`);
  assert.ok(close(size(put(doc, ['views', 1, 'chart', 'letters'], 'figure')), doc.page.text.label, .01));
  assert.ok(close(size(put(put(doc, ['views', 1, 'chart', 'letters'], 'own'), ['views', 1, 'chart', 'pt'], 6)), 6, .01));
  // with the edges that the file has, the whole file is in its place
  const whole = drawPage(put(doc, ['views', 1, 'chart', 'trim'], false)).views[1].place.box; near([whole[2] / whole[3]], [1.5], 1e-3);
  // moved and enlarged like any view
  const q = drawPage(put(doc, ['views', 1, 'zoom'], 2)).views[1]; assert.ok(q.clip && close(q.place.s, 2 * p.place.s, 1e-9));
});

test('a figure with a chart can be written, and opened again with it', async () => {
  const doc = { ...await withChart('chart-text.svg'), }, page = { ...drawPage(doc), family: 'sans' }, a = toSvg(page, { curves: true }), note = save(doc);
  assert.doesNotMatch(a, /NaN|undefined/); assert.equal((a.match(/<g[ >]/g) || []).length, (a.match(/<\/g>/g) || []).length);
  const pdf = await toPdf(page, { note }); assert.doesNotMatch(toText(pdf), /NaN|undefined|Infinity/);
  const back = restore(await findNote(pdf));
  assert.equal(back.files.c1.name, 'chart-text.svg'); assert.equal(back.views[1].chart.file, 'c1');
  assert.deepEqual(fromBase64(back.files.c1.data), bytes('chart-text.svg'));
  // files that no view shows any more are not saved
  assert.deepEqual(Object.keys(JSON.parse(save(put(doc, ['views', 1, 'kind'], 'crystal'))).files), []);
  assert.deepEqual(Object.keys(filesOf(put(doc, ['views', 1, 'kind'], 'crystal'), true)), ['c1']);
  // a figure whose file was lost says so
  const lost = drawPage({ ...doc, files: { c1: { ...doc.files.c1, data: '' } } }).views[1]; assert.equal(lost.empty, 'lost'); assert.equal(lost.body.length, 0);
});

test('charts stay when the crystal, the set-up or the direction of other views change', async () => {
  const doc = await withChart('chart.svg'), chart = put(doc, ['views', 1, 'caption'], 'Along \\i{b}*').views[1], d = { ...doc, views: doc.views.map((v, i) => i === 1 ? chart : v) };
  const b = newDoc((await readCif(example('black_phosphorus')))[0], d);
  assert.equal(b.views[1], chart, 'also its caption, even if it sounds like a direction'); assert.ok(b.files.c1);
  const s = setUp(d, 'two'); assert.deepEqual(s.views.map(v => v.kind), ['crystal', 'crystal', 'chart']); assert.deepEqual([s.page.rows, s.page.cols], [2, 2]); assert.equal(shown(s).length, 3);
  const t = new Store(d); t.put(['views', 1, 'azim'], 12); assert.equal(t.doc.views[1].caption, 'Along \\i{b}*');
});

test('a view can take several places of the grid', async () => {
  const doc = await crystal(), span = l => ({ page: { ...doc.page, rows: 2, cols: 3 }, views: l.map(span => ({ span })) });
  assert.deepEqual(slots(span([[1, 1], [2, 1], [3, 1]])), [{ c: 0, r: 0, w: 1, h: 1 }, { c: 1, r: 0, w: 2, h: 1 }, { c: 0, r: 1, w: 3, h: 1 }]);
  assert.deepEqual(slots(span([[1, 2], [1, 1], [1, 1], [2, 1], [1, 1]])).map(s => [s.c, s.r]), [[0, 0], [1, 0], [2, 0], [1, 1]], 'the fifth has no place');
  assert.deepEqual(slots(span([[9, 9]])), [{ c: 0, r: 0, w: 3, h: 2 }]);
  const d = put({ ...doc, page: { ...doc.page, widths: [1, 3] } }, ['views', 2, 'span'], [2, 1]), r = places(d);
  assert.ok(close(r[2].w, doc.page.w - 2 * doc.page.margin)); assert.ok(close(r[1].w, 3 * r[0].w));
});
