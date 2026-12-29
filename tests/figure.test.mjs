// SPDX-License-Identifier: GPL-3.0-or-later
// The drawing: directions, overlaps, the page, saved files, undo, and the independence of the views.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { example, close } from './setup.mjs';
import { loadFamily } from '../js/font.js';
import { readCif } from '../js/cif.js';
import { camera, anglesFor, anglesOf, turn, cutDisc, polyhedron, buildModel, measure, openEnds, upright, sizes } from '../js/scene.js';
import { drawPage, places, shown, onlyView, modelOf } from '../js/page.js';
import { newDoc, VIEW, put, restore, save, setUp, Store, direct, fileName, withCrystal, paint, view, captionFor, mark } from '../js/state.js';
import { supercell, addVacuum, isMolecule, emptyAlong } from '../js/crystal.js';
import { readStructure } from '../js/formats.js';
import { toSvg } from '../js/svg.js';
import { toPdf, findNote } from '../js/pdf.js';
import { tagPng } from '../js/canvas.js';
import { dot, norm, sub, unit, vm } from '../js/vec.js';

await Promise.all(['sans', 'serif', 'dejavu'].map(loadFamily));
const load = async (n = 'mos2_2h') => newDoc((await readCif(example(n)))[0]);
const draw = doc => ({ ...drawPage(doc), family: doc.page.family });
const part = (page, i) => { const a = page.items.findIndex(x => x.k === 'g' && x.id === `view-${i + 1}`), b = page.items.findIndex((x, n) => n > a && x.k === '/g'); return JSON.stringify(page.items.slice(a, b).map(x => x.k === 'text' ? { ...x, t: x.t.runs.map(r => r.s + r.font.name + r.size) } : x)); };

test('a direction that is looked against points at the reader, with the chosen axis upright', () => {
  for (const d of [[1, 0, 0], [0, 0, 1], [1, 2, 3], [-.3, .2, -.9]]) for (const up of [[0, 0, 1], [0, 1, 0], unit([1, 1, .2])]) {
    const c = camera(anglesFor(d, up));
    assert.ok(close(dot(c.w, unit(d)), 1, 1e-9));
    assert.ok(close(dot(c.u, c.v), 0) && close(dot(c.u, c.w), 0) && close(norm(c.u), 1));
    if (Math.abs(dot(up, unit(d))) < .99) assert.ok(close(dot(up, c.u), 0, 1e-9) && dot(up, c.v) > 0, `${d} ${up}`);
  }
  // Matplotlib: elev 0, azim 0 looks from +x, with y to the right and z up
  const c = camera({ elev: 0, azim: 0 });
  assert.ok(close(c.u[1], 1) && close(c.v[2], 1) && close(c.w[0], 1));
});

test('turning by hand works around the axis that stands upright', () => {
  for (const [elev, azim, roll] of [[18, -62, 0], [90, -90, 0], [-90, 30, 0], [0, 0, 25], [-40, 170, -100], [90, 12, 0]]) {
    const a = camera({ elev, azim, roll }), b = camera(anglesOf(a));
    for (const k of 'uvw') a[k].forEach((x, i) => assert.ok(close(x, b[k][i], 1e-9), `${[elev, azim, roll]}`));
  }
  // around z this is just azimuth and elevation
  const t = turn({ elev: 20, azim: 30, roll: 0, up: [0, 0, 1] }, 12, 5);
  assert.ok(close(t.elev, 25, 1e-9) && close(t.azim, 18, 1e-9) && close(t.roll, 0, 1e-9));
  assert.ok(close(turn({ elev: 88, azim: 0, roll: 0 }, 0, 10).elev, 90, 1e-9), 'it stops when seen from above');
  // around b: b stays upright
  const v = { ...anglesFor([1, .2, .3], [0, 1, 0]), up: [0, 1, 0] }, c = camera({ ...v, ...turn(v, 35, 8) });
  assert.ok(close(c.u[1], 0, 1e-9) && c.v[1] > 0);
});

test('a, b and c mean the vectors of the cell, also in hexagonal crystals', async () => {
  const { crystal } = await load();
  for (const [name, v] of [['a', [1, 0, 0]], ['b', [0, 1, 0]], ['c', [0, 0, 1]]]) assert.ok(close(dot(camera(direct(crystal, name)).w, unit(vm(v, crystal.cell))), 1, 1e-9), name);
  // b* stands on a; b does not
  assert.ok(close(camera(direct(crystal, 'b*')).w[0], 0, 1e-9));
  assert.ok(camera(direct(crystal, 'b')).w[0] < -.4);
});

test('layered crystals stand on their layers', async () => {
  const b = await load('black_phosphorus');
  assert.ok(close(Math.abs(upright(b.crystal, b.look.bonds)[1]), 1));
  const m = await load();
  assert.ok(close(upright(m.crystal, m.look.bonds)[2], 1));
  const s = await load('silicon');
  assert.deepEqual(upright(s.crystal, s.look.bonds), [0, 0, 1]);
});

test('balls that cut into each other share one curve', () => {
  // two equal balls side by side: exactly half a segment is cut off
  const h = .6, p = cutDisc([{ n: [1, 0, 0], h }], 5);
  assert.ok(close(Math.max(...p.map(q => q[0])), h, 1e-3));
  const area = p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - a[1] * b[0]; }, 0) / 2;
  assert.ok(close(Math.abs(area), Math.PI - (Math.acos(h) - h * Math.sqrt(1 - h * h)), 6e-3), String(area));
  // tilted: compare with counting points on a grid
  const n = unit([.8, .3, -.4]), q = cutDisc([{ n, h: .5 }], 5), inside = (x, y) => { let c = false; q.forEach((a, i) => { const b = q[(i + 1) % q.length]; if (a[1] > y !== b[1] > y && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; }); return c; };
  let wrong = 0, all = 0;
  for (let x = -1; x <= 1; x += .02) for (let y = -1; y <= 1; y += .02) if (x * x + y * y < .98) { all++; if (inside(x, -y) !== n[0] * x + n[1] * y + n[2] * Math.sqrt(1 - x * x - y * y) <= .5) wrong++; }
  assert.ok(wrong / all < .01, `${wrong} of ${all}`);
  assert.equal(cutDisc([{ n: [0, 0, -1], h: .5 }]), true);
});

test('polyhedra: prism, octahedron, and none for flat surroundings', async () => {
  const doc = await load(), m = buildModel(doc.crystal, doc.look, view({ ...doc.views[0], style: 'poly' }));
  assert.ok(m.faces.length > 5);
  for (const f of m.faces) assert.deepEqual(f.list.map(x => x.at.length).sort(), [3, 3, 4, 4, 4], 'MoS₂: trigonal prism');
  assert.equal(polyhedron([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]).length, 8);
  assert.equal(polyhedron([[1, 0, 0], [-.5, .87, 0], [-.5, -.87, 0]]), null);
});

test('molybdenum gets all six neighbours, salt needs none from outside', async () => {
  const m = await load(), n = await load('nacl'), s = await load('silicon');
  assert.deepEqual(openEnds(m.crystal, m.look.bonds), ['Mo']);
  assert.deepEqual(openEnds(n.crystal, n.look.bonds), []);
  assert.deepEqual(openEnds(s.crystal, s.look.bonds), []);
  assert.equal(buildModel(s.crystal, s.look, view()).atoms.length, 18, 'the well-known picture of the diamond cell');
  const d = buildModel(m.crystal, m.look, m.views[2]), deg = d.atoms.map(() => 0);
  for (const [i, j] of d.bonds) { deg[i]++; deg[j]++; }
  d.atoms.forEach((a, i) => { if (a.el === 'Mo' && a.in) assert.equal(deg[i], 6); });
  // no bond across the van der Waals gap
  for (const [i, j] of d.bonds) assert.ok(norm(sub(d.atoms[i].p, d.atoms[j].p)) < 2.5);
});

test('changing one view leaves all others exactly as they were', async () => {
  const doc = await load(), before = draw(doc), keep = [0, 2, 3].map(i => part(before, i));
  const other = {
    caption: 'New', elev: 33, azim: 12, roll: 20, up: [1, 0, 0], zoom: 1.4, pan: [.1, 0], scale: 3, persp: .5, range: [[0, 2], [0, 1], [0, 1]], finish: [], tidy: false, hide: ['0,0,0,0'], style: 'space', atomSize: 1.5, bondWidth: 2,
    bondColor: 'grey', shade: 'flat', alpha: .2, centres: ['S'], fog: .5, labels: 'el', cell: 'all', edges: 'depth', axes: 'grid', marks: [mark([{ i: 0, n: [0, 0, 0] }, { i: 1, n: [0, 0, 0] }])], box: { x: 1, y: 1, w: 50, h: 50 },
    legend: { ...VIEW.legend, on: true, corner: 'bl', dx: 5, dy: -5, row: true, frame: true }, dims: { ...VIEW.dims, on: true, style: 'edge', corner: 'tr', dx: 3, dy: 4 }, compass: { ...VIEW.compass, on: false, corner: 'tl', dx: 9, dy: 9, size: 15 }, bar: { ...VIEW.bar, on: true, dx: 2 },
    layers: { ...VIEW.layers, on: true }, move: { caption: [5, 5] }, span: [2, 1], kind: 'chart', chart: { ...VIEW.chart, trim: false }
  };
  assert.deepEqual(Object.keys(other).sort(), Object.keys(VIEW).sort(), 'every setting of a view is tested');
  for (const k in other) {
    if (k === 'span') continue;                        // a view that takes two places gives the others new ones
    const after = draw(put(doc, ['views', 1, k], other[k]));
    [0, 2, 3].forEach((i, n) => assert.equal(part(after, i), keep[n], `${k} of view 2 changed view ${i + 1}`));
  }
  assert.equal(part(draw(doc), 1), part(before, 1), 'and the first document still draws the same');
  assert.notEqual(part(draw(put(doc, ['views', 1, 'legend'], other.legend)), 1), part(before, 1));
});

test('pieces in the corners do not touch the crystal by themselves', async () => {
  for (const n of ['mos2_2h', 'srtio3', 'bi2se3']) {
    let doc = await load(n);
    doc = { ...doc, views: doc.views.map(v => ({ ...v, legend: { ...v.legend, on: true }, dims: { ...v.dims, on: true }, compass: { ...v.compass, on: true } })) };
    const page = draw(doc);
    page.views.forEach((v, i) => {
      const pieces = v.spots.filter(s => s.name !== 'text');
      assert.equal(pieces.length, 3);
      for (const s of pieces) for (const b of v.hits) {
        const dx = b.x - Math.min(Math.max(b.x, s.x), s.x + s.w), dy = b.y - Math.min(Math.max(b.y, s.y), s.y + s.h);
        assert.ok(Math.hypot(dx, dy) >= b.r - .01, `${n}, view ${i + 1}: an atom covers the ${s.name}`);
      }
      for (const b of v.hits) assert.ok(b.x - b.r > v.area.x - .5 && b.x + b.r < v.area.x + v.area.w + .5 && b.y - b.r > v.area.y - .5 && b.y + b.r < v.area.y + v.area.h + .5, `${n}: inside its place`);
    });
  }
});

test('moving a piece moves it by that many millimetres', async () => {
  const doc = await load(), at = d => draw(d).views[2].spots.find(s => s.name === 'dims'), a = at(doc), b = at(put(put(doc, ['views', 2, 'dims', 'dx'], 7), ['views', 2, 'dims', 'dy'], -4));
  assert.ok(close(b.x - a.x, 7) && close(b.y - a.y, -4));
  assert.deepEqual(draw(put(doc, ['views', 2, 'dims', 'dx'], 7)).views[2].place, draw(doc).views[2].place, 'the crystal stays where it is');
});

test('places on the page: grid with shares, fewer places than views, free', async () => {
  let doc = await load();
  const r = places(doc);
  assert.ok(close(r[0].w, r[1].w) && close(r[1].x + r[1].w, doc.page.w - doc.page.margin) && close(r[2].y + r[2].h, doc.page.h - doc.page.margin));
  doc = put(doc, ['page', 'widths'], [2, 1]);
  assert.ok(close(places(doc)[0].w, 2 * places(doc)[1].w));
  assert.equal(shown(put(doc, ['page', 'rows'], 1)).length, 2);
  assert.equal(put(doc, ['page', 'rows'], 1).views.length, 4, 'the other views wait and are not lost');
  const free = { ...doc, page: { ...doc.page, layout: 'free' }, views: doc.views.map((v, i) => ({ ...v, box: { x: 10 * i, y: 5, w: 40, h: 30 } })) };
  assert.deepEqual(places(free)[2], { x: 20, y: 5, w: 40, h: 30 });
  const one = onlyView(doc, 1);
  assert.equal(draw(one).views.length, 1);
});

test('the scale stays when it is fixed, and is the same in two views', async () => {
  let doc = await load();
  for (const i of [0, 2]) doc = put(doc, ['views', i, 'scale'], 4);
  const p = draw(doc);
  assert.equal(p.views[0].place.s, 4);
  assert.equal(p.views[2].place.s, 4);
});

test('distances, angles, and cell sizes as text', async () => {
  const { crystal } = await load(), mo = crystal.atoms.findIndex(a => a.el === 'Mo'), at = n => ({ i: mo, n });
  assert.equal(measure(crystal, [at([0, 0, 0]), at([1, 0, 0])]).text, '3.16 Å');
  assert.equal(measure(crystal, [at([1, 0, 0]), at([0, 0, 0]), at([0, 1, 0])]).text, '120.0°');
  assert.equal(measure(crystal, [at([0, 0, 0]), { i: 99, n: [0, 0, 0] }]), null);
  assert.deepEqual(sizes(crystal, { what: 'short' }), ['\\i{a} = \\i{b} = 3.162 Å', '\\i{c} = 12.325 Å', 'γ = 120°']);
  assert.equal(sizes(crystal, { what: 'all', digits: 2 })[2], '\\i{c} = 12.32 Å');
});

test('a figure can be saved and opened again, from its own file, PDF, SVG and PNG', async () => {
  const doc = put(await load(), ['page', 'title'], 'Schicht „ą & <b>“ MoS_2'), page = draw(doc), note = save(doc);
  assert.deepEqual(restore(note).views, doc.views);
  assert.equal(part(draw(restore(note)), 0), part(page, 0));
  const pdf = await toPdf(page, { title: 'x', note });
  assert.equal(await findNote(pdf), note);
  assert.equal(await findNote(new TextEncoder().encode(toSvg(page, { note }))), note);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  assert.equal(await findNote(tagPng(new Uint8Array(png), 300, note)), note);
  assert.equal(await findNote(new Uint8Array(png)), null);
  assert.equal(await findNote(await toPdf(page, {})), null);
  for (const bad of ['{}', '{"app":"crystal-figure-lab"}', '[]']) assert.throws(() => restore(bad), /holds no figure/);
  // settings that are missing or of the wrong kind get their normal value
  const odd = restore({ ...doc, views: [{ zoom: 'x', legend: { on: true } }], page: { rows: 1, text: { title: 20 } } });
  assert.equal(odd.views[0].zoom, 1);
  assert.equal(odd.views[0].legend.corner, 'tr');
  assert.equal(odd.page.text.caption, 11);
});

test('the PDF is well formed', async () => {
  const pdf = await toPdf(draw(await load()), { title: 'MoS₂' }), text = Buffer.from(pdf).toString('latin1');
  assert.match(text, /^%PDF-1\.5/);
  const start = +/startxref\n(\d+)\n%%EOF\n$/.exec(text)[1], rows = text.slice(start).split('\n').slice(3);
  assert.ok(text.startsWith('xref', start));
  const n = +/\/Size (\d+)/.exec(text)[1];
  for (let i = 1; i < n; i++) assert.ok(text.startsWith(`${i} 0 obj\n`, +rows[i - 1].slice(0, 10)), `object ${i}`);
  for (const m of text.matchAll(/ (\d+) 0 R/g)) assert.ok(+m[1] < n);
  assert.doesNotMatch(text, /NaN|undefined|Infinity/);
});

test('SVG holds circles, groups for the views, and either shapes or text for letters', async () => {
  const doc = await load(), page = draw(doc), a = toSvg(page, { curves: true }), b = toSvg(page, { curves: false });
  for (const s of [a, b]) { assert.match(s, /<g id="view-4">/); assert.ok((s.match(/<circle/g) || []).length > 100); assert.doesNotMatch(s, /NaN|undefined/); assert.equal((s.match(/<g[ >]/g) || []).length, (s.match(/<\/g>/g) || []).length); }
  assert.doesNotMatch(a, /<text/);
  assert.match(b, /<tspan[^>]*>MoS<\/tspan>/);
});

test('undo: one step for a quick series of changes, and back again', async () => {
  const s = new Store(await load()), first = s.doc;
  s.put(['views', 0, 'elev'], 10); s.put(['views', 0, 'elev'], 11); s.put(['views', 0, 'elev'], 12);
  s.put(['page', 'title'], 'A');
  assert.equal(s.past.length, 2);
  s.undo();
  assert.equal(s.doc.views[0].elev, 12);
  s.undo();
  assert.equal(s.doc, first);
  s.redo(); s.redo();
  assert.equal(s.doc.page.title, 'A');
  s.put(['page', 'title'], 'A');
  assert.equal(s.future.length, 0);
});

test('another crystal keeps the page and the colours', async () => {
  const a = await load(), blue = put(a, ['look', 'elements', 'S', 'color'], '#0000ff');
  const b = newDoc((await readCif(example('mos2_3r')))[0], put(blue, ['page', 'margin'], 20));
  assert.equal(b.look.elements.S.color, '#0000ff');
  assert.equal(b.page.margin, 20);
  assert.equal(b.views.length, 4);
  assert.equal(newDoc((await readCif(example('bi2se3')))[0], a).page.title, 'Bi_2Se_3');
  assert.equal(newDoc((await readCif(example('bi2se3')))[0], put(a, ['page', 'title'], 'Mine')).page.title, 'Mine');
  const p = newDoc((await readCif(example('black_phosphorus')))[0], put(put(a, ['views', 1, 'legend', 'on'], true), ['views', 0, 'caption'], 'My words'));
  assert.deepEqual(p.views.map(v => v.caption), ['My words', 'Along \\i{c}', 'Along \\i{b}', 'Tilted']);
  assert.ok(p.views[1].legend.on && Math.abs(p.views[1].up[1]) === 1, 'the settings stay, the directions follow the crystal');
  assert.equal(newDoc((await readCif(example('black_phosphorus')))[0], put(a, ['views', 0, 'azim'], 7)).views[0].azim, 7, 'an angle that was chosen by hand stays');
  const big = withCrystal(a, supercell(a.crystal, [[2, 0, 0], [0, 2, 0], [0, 0, 1]]));
  assert.equal(modelOf(big, big.views[0]).atoms.length > modelOf(a, a.views[0]).atoms.length, true);
  assert.equal(paint(a.look, 'jmol').elements.S.color, '#ffff30');
  assert.equal(setUp(a, 'one').views.length, 1);
  assert.equal(fileName('structure of MoS2.pdf'), 'structure of MoS2');
  assert.equal(fileName('../a/b?.svg'), '..ab');
  assert.equal(fileName('  '), 'figure');
});

test('captions name the direction, and only those that the program wrote go along when a view turns', async () => {
  const s = new Store(await load()), cr = s.doc.crystal, caps = () => s.doc.views.map(v => v.caption);
  assert.deepEqual(caps(), ['Along \\i{a}', 'Along \\i{b}*', 'Along \\i{c}', 'Tilted']);
  const at = d => captionFor(cr, d);
  assert.equal(at(anglesFor(vm([1, 1, 0], cr.cell))), 'Along [110]');
  assert.equal(at(anglesFor(vm([1, -1, 0], cr.cell))), 'Along [1\\bar{1}0]');
  assert.equal(at(anglesFor(vm([-1, 0, 0], cr.cell))), 'Along \\i{a}', 'from the other side it is the same axis');
  assert.equal(at({ elev: 0, azim: 7 }), 'Tilted');
  assert.equal(at({ elev: 35.26, azim: 45 }), 'Tilted', 'not the body diagonal of a hexagonal cell');
  const si = await load('silicon'), sto = await load('srtio3');
  assert.equal(captionFor(si.crystal, { elev: 35.2644, azim: 45 }), 'Along [111]', 'four decimals are enough');
  assert.deepEqual(sto.views.map(v => v.caption), ['Along \\i{a}', 'Along \\i{b}', 'Along \\i{c}', 'Tilted'], 'b* is b in a cubic crystal');
  const mono = { ...cr, cell: [[5, 0, 0], [0, 6, 0], [-2, 0, 7]] };
  assert.equal(captionFor(mono, anglesFor(vm([2, 1, 0], [[1 / 5, 0, 2 / 35], [0, 1 / 6, 0], [0, 0, 1 / 7]]))), 'Normal to (210)');
  // turning: the first view gets a new caption, the others keep theirs
  s.put(['views', 0, 'azim'], 13);
  assert.deepEqual(caps(), ['Tilted', 'Along \\i{b}*', 'Along \\i{c}', 'Tilted']);
  s.undo();
  assert.equal(caps()[0], 'Along \\i{a}');
  s.put(['views', 0, 'caption'], 'Side view'); s.put(['views', 0, 'azim'], 13);
  assert.equal(caps()[0], 'Side view', 'typed words stay');
  s.put(['views', 1, 'caption'], ''); s.put(['views', 1, 'azim'], 13);
  assert.equal(caps()[1], '', 'no caption stays no caption');
});

test('the title and the file name follow the formula until somebody types their own', async () => {
  const s = new Store(await load()), se = cr => ({ ...cr, atoms: cr.atoms.map(a => a.el === 'S' ? { ...a, el: 'Se' } : a) });
  s.set(withCrystal(s.doc, se(s.doc.crystal)));
  assert.equal(s.doc.page.title, 'MoSe_2'); assert.equal(s.doc.out.name, 'MoSe2');
  s.undo(); s.put(['page', 'title'], 'My crystal'); s.put(['out', 'name'], 'fig1');
  s.set(withCrystal(s.doc, se(s.doc.crystal)));
  assert.equal(s.doc.page.title, 'My crystal'); assert.equal(s.doc.out.name, 'fig1');
});

test('a single layer: its cell size leaves out the empty space', async () => {
  const { crystal } = await load('mos2_layer'), bulk = (await load()).crystal;
  assert.deepEqual(emptyAlong(crystal), [false, false, true]);
  assert.deepEqual(emptyAlong(bulk), [false, false, false]);
  assert.deepEqual(emptyAlong(addVacuum(bulk, 15)), [false, false, true]);
  assert.deepEqual(sizes(crystal, { what: 'abc', digits: 2 }), ['\\i{a} = 3.16 Å', '\\i{b} = 3.16 Å']);
  assert.deepEqual(sizes(crystal, { what: 'all', digits: 2 }), ['\\i{a} = 3.16 Å', '\\i{b} = 3.16 Å', 'γ = 120°']);
  assert.deepEqual(sizes(crystal, { what: 'short', digits: 2 }), ['\\i{a} = \\i{b} = 3.16 Å', 'γ = 120°']);
  assert.deepEqual(sizes(crystal, { what: 'short', digits: 2, empty: true }), ['\\i{a} = \\i{b} = 3.16 Å', '\\i{c} = 18.17 Å', 'γ = 120°']);
  assert.deepEqual(sizes(bulk, { what: 'short', digits: 3 }), ['\\i{a} = \\i{b} = 3.162 Å', '\\i{c} = 12.325 Å', 'γ = 120°']);
  // the layer keeps its atoms where they were, only the cell grows
  const thick = addVacuum(bulk, 15), z = cr => cr.atoms.map(a => a.f[2] * cr.cell[2][2]).sort((a, b) => a - b), d = (l, i) => l[i] - l[0];
  assert.ok(close(thick.cell[2][2], 12.325 + 15, 1e-9)); z(bulk).forEach((x, i) => assert.ok(close(d(z(thick), i), d(z(bulk), i), 1e-9)));
});

test('a molecule has no cell, no cell size and no crystal axes', async () => {
  const xyz = readFileSync(new URL('files/water.xyz', import.meta.url), 'utf8'), { list } = await readStructure(xyz, 'water.xyz'), old = await load(), doc = newDoc(list[0], old);
  assert.ok(isMolecule(doc.crystal));
  assert.deepEqual(doc.views.map(v => v.caption), ['Along \\i{x}', 'Along \\i{y}', 'Along \\i{z}', 'Tilted']);
  assert.ok(doc.views.every(v => v.cell === 'none' && !v.dims.on && v.compass.kind === 'xyz'));
  assert.deepEqual(sizes(doc.crystal, { what: 'all' }), []);
  // even when they are switched on, nothing breaks
  for (const style of ['box', 'edge']) assert.doesNotMatch(toSvg(draw({ ...doc, views: doc.views.map(v => ({ ...v, cell: 'one', dims: { ...v.dims, on: true, style } })) }), { curves: true }), /NaN|undefined|Infinity/);
  const back = newDoc((await readCif(example('nacl')))[0], doc);
  assert.ok(back.views.every(v => v.cell === 'one' && v.compass.kind === 'abc'));
});

test('a larger cell starts with one cell in the picture, an axis that stayed the same keeps its range', async () => {
  const a = put(await load(), ['views', 3, 'range'], [[-1, 2], [-1, 2], [0, 2]]), at = (cr, o) => withCrystal(a, cr, o).views.map(v => JSON.stringify(v.range));
  assert.deepEqual(a.views.map(v => JSON.stringify(v.range)).slice(0, 3), ['[[0,1],[-1,2],[0,1]]', '[[-1,2],[0,1],[0,1]]', '[[-1,2],[-1,2],[0,1]]']);
  assert.deepEqual(at(supercell(a.crystal, [[3, 0, 0], [0, 3, 0], [0, 0, 1]]), { same: false }), [...Array(3).fill('[[0,1],[0,1],[0,1]]'), '[[0,1],[0,1],[0,2]]']);
  assert.deepEqual(at(addVacuum(a.crystal, 15), { same: false }).slice(0, 3), a.views.map(v => JSON.stringify(v.range)).slice(0, 3));
  // new lengths are the same cell, only larger
  assert.deepEqual(at({ ...a.crystal, cell: a.crystal.cell.map(v => v.map(x => x * 1.1)) }), a.views.map(v => JSON.stringify(v.range)));
});

test('suggested bonds follow the crystal, chosen ones stay', async () => {
  // two atoms first, then the whole crystal: what was suggested for the two must not stay
  const doc = await load(), { crystal } = doc, half = { ...crystal, atoms: [crystal.atoms.find(a => a.el === 'Mo'), crystal.atoms.find(a => a.el === 'S')] };
  const a = withCrystal(doc, half, { same: false }), b = withCrystal(a, crystal, { same: false });
  assert.deepEqual(b.look.bonds, doc.look.bonds);
  const mine = put(a, ['look', 'bonds', 'Mo-S'], 2.6), c = withCrystal(mine, crystal, { same: false });
  assert.equal(c.look.bonds['Mo-S'], 2.6);
  assert.equal(c.look.bonds['S-S'], doc.look.bonds['S-S']);
});

test('a crystal that was built step by step looks like one that was opened', async () => {
  const doc = await load(), { crystal } = doc, two = { ...crystal, atoms: [crystal.atoms.find(a => a.el === 'Mo'), crystal.atoms.find(a => a.el === 'S')] };
  const start = newDoc({ crystal: { name: 'New', cell: [[4, 0, 0], [0, 4, 0], [0, 0, 4]], pbc: [true, true, true], atoms: [{ el: 'C', f: [0, 0, 0] }] } });
  const half = withCrystal(start, two), done = withCrystal(half, crystal, { same: false });
  assert.deepEqual(done.views[3].range, doc.views[3].range);
  assert.deepEqual(done.views[3].finish, doc.views[3].finish);
  assert.deepEqual(done.look.bonds, doc.look.bonds);
});

test('a single layer shows its cell from above only', async () => {
  assert.deepEqual((await load('graphene')).views.map(v => v.cell), ['none', 'none', 'one', 'none']);
  const a = newDoc((await readCif(example('graphene')))[0], await load()), b = newDoc((await readCif(example('graphite')))[0], a);
  assert.deepEqual(a.views.map(v => v.cell), ['none', 'none', 'one', 'none']); assert.deepEqual(b.views.map(v => v.cell), ['one', 'one', 'one', 'one']);
});
