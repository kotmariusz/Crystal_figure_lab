// SPDX-License-Identifier: GPL-3.0-or-later
// Cells, symmetry, neighbours, bonds and layers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { example, close } from './setup.mjs';
import * as moyo from '../vendor/moyo/moyo_wasm.js';
import { cellFrom, cellParams, readNumber, asRatio, show, mm, direction, planeNormal, dot, norm, det, add, sub } from '../js/vec.js';
import { supercell, applyOps, shells, guessBonds, pieces, neighbours, volume, density, withCell, reshape, moveTogether, formulaText, loose, surroundings } from '../js/crystal.js';
import { parseOp, formatOp, findSymmetry, operationsOf, findGroup, tidy } from '../js/symmetry.js';
import { readCif } from '../js/cif.js';

const load = async name => (await readCif(example(name)))[0].crystal;

test('cell from lengths and angles, and back', () => {
  for (const p of [[3, 4, 5, 90, 90, 90], [3.162, 3.162, 12.325, 90, 90, 120], [5.1, 6.3, 7.4, 82, 101.5, 95.3], [4, 4, 4, 33, 33, 33]])
    cellParams(cellFrom(...p)).forEach((x, i) => assert.ok(close(x, p[i], 1e-9), `${p}: ${x}`));
  assert.equal(cellFrom(3, 4, 5, 90, 90, 90)[1][0], 0);
  assert.throws(() => cellFrom(3, 4, 5, 60, 60, 130), /No cell has these three angles/);
  assert.throws(() => cellFrom(0, 4, 5, 90, 90, 90), /larger than zero/);
});

test('numbers with a decimal comma, fractions, and what is no number', () => {
  assert.equal(readNumber('2,5'), 2.5);
  assert.equal(readNumber(' -1/3 '), -1 / 3);
  assert.equal(readNumber('−0.25'), -.25);
  assert.equal(readNumber('.5'), .5);
  for (const s of ['', 'abc', '1,2,3', '1/', '--1']) assert.ok(Number.isNaN(readNumber(s)), s);
  assert.equal(asRatio(.33333), '1/3');
  assert.equal(asRatio(-1.5), '-3/2');
  assert.equal(asRatio(.121), null);
  assert.equal(show(2.50000001), '2.5');
  assert.equal(show(-0.00001), '0');
});

test('supercells', async () => {
  const cr = await load('mos2_2h');
  const big = supercell(cr, [[3, 0, 0], [0, 3, 0], [0, 0, 1]]);
  assert.equal(big.atoms.length, 54);
  assert.ok(close(volume(big), 9 * volume(cr)));
  const box = supercell(cr, [[1, 0, 0], [1, 2, 0], [0, 0, 1]]);          // rectangular cell of a hexagonal crystal
  assert.equal(box.atoms.length, 12);
  assert.ok(close(cellParams(box.cell)[5], 90));
  for (const s of [big, box]) {
    const near = neighbours(s, 2.6);
    s.atoms.forEach((a, i) => assert.equal(near[i].length, a.el === 'Mo' ? 6 : 3));
    assert.ok(close(density(s), density(cr)));
  }
  const odd = supercell(cr, [[2, -1, 0], [0, 1, 1], [1, 0, 2]]);
  assert.equal(odd.atoms.length, 6 * Math.abs(det([[2, -1, 0], [0, 1, 1], [1, 0, 2]])));
  assert.throws(() => supercell(cr, [[1, 0, 0], [2, 0, 0], [0, 0, 1]]), /one plane/);
  assert.throws(() => supercell(cr, [[1.5, 0, 0], [0, 1, 0], [0, 0, 1]]), /whole numbers/);
  assert.throws(() => supercell(cr, [[99, 0, 0], [0, 99, 0], [0, 0, 9]]), /limit/);
});

test('a new cell moves the atoms along or leaves them in place', async () => {
  const cr = await load('mos2_2h'), cell = cellFrom(3.2, 3.2, 13, 90, 90, 120);
  assert.deepEqual(withCell(cr, cell).atoms, cr.atoms);
  assert.ok(close(neighbours(withCell(cr, cr.cell, false), 3)[0][0].d, 2.4209, 1e-4));
});

test('new lengths leave the crystal turned as it was', async () => {
  const cr = await load('mos2_2h'), t = Math.PI / 5, R = [[Math.cos(t), Math.sin(t), 0], [-Math.sin(t), Math.cos(t), 0], [0, 0, 1]], turned = { ...cr, cell: mm(cr.cell, R) };
  const a = reshape(turned, [3.2, 3.2, 13, 90, 90, 120]);
  cellParams(a.cell).forEach((x, i) => assert.ok(close(x, [3.2, 3.2, 13, 90, 90, 120][i], 1e-9)));
  assert.ok(close(Math.atan2(a.cell[0][1], a.cell[0][0]), t, 1e-9));
});

test('symmetry copies move along with an atom', async () => {
  const cr = await load('mos2_2h'), s = await findSymmetry(cr), i = cr.atoms.findIndex(a => a.el === 'S'), z = cr.atoms[i].f[2];
  const up = moveTogether(cr, i, [cr.atoms[i].f[0], cr.atoms[i].f[1], z + .01], s.ops);
  assert.equal((await findSymmetry(up)).number, 194);
  assert.deepEqual(up.atoms.filter(a => a.el === 'S').map(a => a.f[2].toFixed(3)).sort(), ['0.131', '0.369', '0.631', '0.869']);
  assert.deepEqual(up.atoms.filter(a => a.el === 'Mo'), cr.atoms.filter(a => a.el === 'Mo'));
  // sulfur sits on a threefold axis: it cannot leave it
  const side = moveTogether(cr, i, add(cr.atoms[i].f, [.02, .01, 0]), s.ops);
  side.atoms.forEach((a, k) => assert.ok(norm(sub(a.f, cr.atoms[k].f)) < 1e-9));
});

test('symmetry operations: read, written, and all 530 settings', () => {
  assert.deepEqual(parseOp('-x+1/2, y, x-z'), { R: [[-1, 0, 0], [0, 1, 0], [1, 0, -1]], t: [.5, 0, 0] });
  assert.deepEqual(parseOp('1/2+X,-Y+0.25,Z').t, [.5, .25, 0]);
  assert.equal(formatOp(parseOp("'y,-x+y,z+1/3'")), 'y, -x+y, z+1/3');
  for (const bad of ['x,y', 'x,y,q', 'x,,z', 'x y,z,1', '']) assert.throws(() => parseOp(bad), undefined, bad);
  for (let h = 1; h <= 530; h++) {
    const e = moyo.hall_symbol_entry(h);
    for (const o of moyo.operations_from_number(e.number, { type: 'HallNumber', value: h }, false)) {
      const text = formatOp({ R: [0, 1, 2].map(i => [0, 1, 2].map(j => o.rotation[i + 3 * j])), t: o.translation }), again = parseOp(text);
      assert.equal(formatOp(again), text);
      assert.ok([0, 1, 2].every(i => [0, 1, 2].every(j => again.R[i][j] === o.rotation[i + 3 * j])), text);
    }
  }
});

test('an atom in general position becomes as many atoms as the group has operations', async () => {
  for (const n of [1, 2, 14, 19, 62, 88, 141, 152, 161, 167, 186, 194, 216, 225, 227, 230]) {
    const [s] = [moyo.space_group_type(n).hall_number], ops = await operationsOf(s);
    const cell = n >= 195 ? cellFrom(9, 9, 9, 90, 90, 90) : n >= 143 ? cellFrom(9, 9, 11, 90, 90, 120) : n >= 75 ? cellFrom(9, 9, 11, 90, 90, 90) : n >= 16 ? cellFrom(9, 10, 11, 90, 90, 90) : n >= 3 ? cellFrom(9, 10, 11, 90, 100, 90) : cellFrom(9, 10, 11, 80, 100, 95);
    // three kinds of atoms, because the copies of a single one often have more symmetry than the group
    const cr = applyOps({ name: 'x', cell, atoms: [{ el: 'C', f: [.0713, .1931, .1127] }, { el: 'N', f: [.2113, .0517, .3121] }, { el: 'O', f: [.1311, .3177, .0419] }] }, ops);
    assert.equal(cr.atoms.length, 3 * ops.length, `group ${n}`);
    assert.equal((await findSymmetry(cr)).number, n);
    // applying the group twice changes nothing
    assert.equal(applyOps(cr, ops).atoms.length, 3 * ops.length);
  }
});

test('space group, sites and standard cells of the examples', async () => {
  const s = await findSymmetry(await load('mos2_2h'));
  assert.equal(s.number, 194);
  assert.equal(s.name, 'P6_3/mmc');
  assert.equal(s.system, 'Hexagonal');
  assert.deepEqual(s.sites.map(x => x.el + x.times + x.letter), ['Mo2c', 'S4f']);
  assert.equal(s.ops.length, 24);
  const si = await findSymmetry(await load('silicon'));
  assert.equal(si.name, 'Fd\\bar{3}m');
  assert.equal(si.primitive.atoms.length, 2);
  assert.equal(si.conventional.atoms.length, 8);
  assert.ok(close(volume(si.primitive) * 4, volume(si.conventional), 1e-6));
  const big = supercell(await load('graphite'), [[2, 0, 0], [0, 2, 0], [0, 0, 1]]);
  assert.equal((await findSymmetry(big)).conventional.atoms.length, 4);
  assert.equal(tidy('R -3 m'), 'R\\bar{3}m');
});

test('finding a group by name or number', async () => {
  assert.equal((await findGroup('194')).number, 194);
  assert.equal((await findGroup('p63/mmc')).number, 194);
  assert.equal((await findGroup('Fd-3m:1')).hall, 525);
  assert.equal((await findGroup('Fd-3m')).sure, false);
  assert.equal((await findGroup('231')), null);
  assert.equal((await findGroup('nonsense')), null);
});

test('shells of neighbours and a first guess for the bonds', async () => {
  const mos2 = shells(await load('mos2_2h'));
  assert.ok(close(mos2['Mo-S'][0].d, 2.4209, 1e-4));
  assert.ok(close(mos2['Mo-S'][0].n, 6) && close(mos2['Mo-S'][0].m, 3));
  assert.ok(close(mos2['S-S'].find(x => x.d > 3.3).d, Math.hypot(12.325 * .242, 3.162 / Math.sqrt(3)), 1e-6), 'shortest distance across the gap');
  const bonded = async name => { const cr = await load(name), b = guessBonds(cr); return Object.keys(b).filter(k => b[k] > 0).map(k => k + '×' + neighbours(cr, b[k]).reduce((s, l, i) => s + l.filter(x => k.split('-').includes(cr.atoms[i].el) && k.split('-').includes(cr.atoms[x.j].el)).length, 0)); };
  assert.deepEqual(await bonded('mos2_2h'), ['Mo-S×24']);
  assert.deepEqual(await bonded('srtio3'), ['Ti-O×12']);
  assert.deepEqual(await bonded('nacl'), ['Na-Cl×48']);
  assert.deepEqual(await bonded('silicon'), ['Si-Si×32']);
  assert.deepEqual(await bonded('graphite'), ['C-C×12']);
  assert.deepEqual(await bonded('bi2se3'), ['Bi-Se×72']);
  assert.deepEqual(await bonded('quartz'), ['Si-O×24']);
  assert.deepEqual(await bonded('tio2_rutile'), ['Ti-O×24']);
  assert.deepEqual(await bonded('black_phosphorus'), ['P-P×24']);
});

test('layers and the empty space between them', async () => {
  const cr = await load('mos2_2h'), p = pieces(cr, { 'Mo-S': 2.6 });
  assert.deepEqual(p.list.map(x => x.dim), [2, 2]);
  assert.ok(close(p.gap.gap, 12.325 * 2 * (.621 - .5), 1e-6), String(p.gap.gap));       // 2.983 Å between the planes of sulfur
  assert.deepEqual(p.gap.hkl.map(Math.abs), [0, 0, 1]);
  // a limit that is too long for S–S closes the gap: one network
  const closed = pieces(cr, { 'Mo-S': 2.6, 'S-S': 3.6 });
  assert.deepEqual(closed.list.map(x => x.dim), [3]);
  assert.equal(closed.gap, null);
  const g = pieces(await load('graphite'), { 'C-C': 1.6 });
  assert.equal(g.list.length, 2);
  assert.ok(close(g.gap.gap, 6.711 / 2));
  assert.deepEqual(pieces(await load('silicon'), { 'Si-Si': 2.6 }).list.map(x => x.dim), [3]);
  const b = await load('black_phosphorus');
  assert.deepEqual(pieces(b, guessBonds(b)).list.map(x => x.dim), [2, 2]);
  const bs = await load('bi2se3');
  assert.deepEqual(pieces(bs, guessBonds(bs)).list.map(x => x.atoms.length), [5, 5, 5]);
  // the same layers when the crystal is cut another way
  const skew = supercell(cr, [[1, 0, 1], [0, 1, 0], [0, 0, 1]]), q = pieces(skew, { 'Mo-S': 2.6 });
  assert.ok(q.list.every(x => x.dim === 2) && close(q.gap.gap, p.gap.gap, 1e-6));
});

test('atoms without bonds, and the surroundings of one atom', async () => {
  const cr = await load('srtio3');
  assert.deepEqual(loose(cr, guessBonds(cr)).map(i => cr.atoms[i].el), ['Sr']);
  assert.equal(surroundings(cr, cr.atoms.findIndex(a => a.el === 'Ti'), { 'Ti-O': 2.2 })[0][2], 6);
  assert.equal(formulaText(cr), 'SrTiO_3');
});

test('directions and planes', () => {
  const hex = cellFrom(3.162, 3.162, 12.325, 90, 90, 120);
  assert.ok(close(dot(direction([0, 1, 0], hex), [-.5, Math.sqrt(3) / 2, 0]), 1));
  assert.ok(close(dot(planeNormal([1, 0, 0], hex), [Math.sqrt(3) / 2, .5, 0]), 1));
  assert.ok(close(dot(planeNormal([0, 0, 1], hex), direction([0, 0, 1], hex)), 1));
  assert.ok(close(norm(direction([1, 1, 0], hex)), 1));
  assert.deepEqual(mm([[1, 0, 0], [0, 1, 0], [0, 0, 1]], hex), hex);
});
