// SPDX-License-Identifier: GPL-3.0-or-later
// Reading and writing structure files. skew.* were written by ASE from one crystal; skew.json holds what ASE says about it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { file, example, close } from './setup.mjs';
import { readStructure, formatOf, writePoscar, writeXyz, writeAse } from '../js/formats.js';
import { writeCif, parseCif, readCif } from '../js/cif.js';
import { neighbours, volume, wrapAtoms, formulaText } from '../js/crystal.js';
import { cellParams, norm, vm, sub, nearest } from '../js/vec.js';

const ref = JSON.parse(file('skew.json'));
const distances = cr => neighbours(cr, 5).flatMap(l => l.map(x => x.d)).sort((a, b) => a - b);

function same(cr, eps, what) {
  assert.deepEqual(cr.atoms.map(a => a.el), ref.symbols, what + ': elements');
  cellParams(cr.cell).forEach((x, i) => assert.ok(close(x, ref.cellpar[i], eps * 20), `${what}: cell ${i} ${x} ${ref.cellpar[i]}`));
  wrapAtoms(cr).atoms.forEach((a, i) => assert.ok(norm(vm(nearest(sub(a.f, ref.scaled[i])), cr.cell)) < eps, `${what}: atom ${i}`));
  const d = distances(cr);
  assert.equal(d.length, ref.distances.length, what + ': number of neighbours within 5 Å');
  d.forEach((x, i) => assert.ok(close(x, ref.distances[i], eps * 2), `${what}: distance ${i} ${x} ${ref.distances[i]}`));
}

for (const [name, format, eps] of [['skew.vasp', 'poscar', 1e-6], ['skew_cart.vasp', 'poscar', 1e-6], ['skew_selective.vasp', 'poscar', 1e-6], ['skew.xyz', 'xyz', 1e-5],
  ['skew.xsf', 'xsf', 1e-6], ['skew_ase.cif', 'cif', 1e-6], ['skew.cube', 'cube', 1e-5], ['skew.pdb', 'pdb', 3e-3]])
  test(`${name} gives the crystal that ASE wrote`, async () => {
    const r = await readStructure(file(name), name);
    assert.equal(r.format, format);
    same(r.list[0].crystal, eps, name);
  });

test('the format is found without the name of the file', () => {
  for (const [name, format] of [['skew.vasp', 'poscar'], ['skew.xyz', 'xyz'], ['skew.xsf', 'xsf'], ['skew_ase.cif', 'cif'], ['skew.cube', 'cube'], ['skew.pdb', 'pdb'], ['gpaw_new.txt', 'gpaw'], ['gpaw_old.txt', 'gpaw']])
    assert.equal(formatOf(file(name)), format, name);
  assert.equal(formatOf('hello\nworld'), null);
});

test('what is written can be read again', async () => {
  const { crystal } = (await readStructure(file('skew.vasp'), 'skew.vasp')).list[0];
  for (const [name, text] of [['a.cif', writeCif(crystal)], ['a.vasp', writePoscar({ ...crystal })], ['a.xyz', writeXyz(crystal)]]) {
    const r = await readStructure(text, name);
    if (name !== 'a.vasp') same(r.list[0].crystal, 1e-5, name);
    else assert.ok(close(volume(r.list[0].crystal), ref.volume, 1e-5));
  }
  assert.match(writeAse(crystal), /Atoms\('CuO2SClMo'/);
});

test('GPAW output, new and old', async () => {
  const si = await readStructure(file('gpaw_new.txt'), 'si.txt');
  assert.equal(si.list.length, 1);
  assert.equal(formulaText(si.list[0].crystal), 'Si');
  assert.ok(close(neighbours(si.list[0].crystal, 3)[0][0].d, 5.431 * Math.sqrt(3) / 4, 1e-4));
  const mo = await readStructure(file('gpaw_old.txt'), 'mos2.txt');
  assert.equal(mo.list.length, 2, 'two steps of a relaxation');
  assert.deepEqual(mo.list[0].crystal.pbc, [true, true, false]);
  assert.ok(close(neighbours(mo.list[1].crystal, 3)[0][0].d, Math.hypot(1.824427, 1.565), 1e-3));
});

test('files with several steps, layers without a third vector, molecules', async () => {
  // written by ASE: three steps of a layer that gets wider, and graphene
  const step = k => `3\nLattice="${3.16 * k} 0.0 0.0 ${-1.58 * k} ${2.736640275958826 * k} 0.0 0.0 -0.0 19.17" Properties=species:S:1:pos:R:3 pbc="T T F"\nMo 0 0 9.585\nS ${1.58 * k} ${.91221343 * k} 11.17\nS ${1.58 * k} ${.91221343 * k} 8\n`;
  const s = await readStructure([1, 1.01, 1.02].map(step).join(''), 'steps.xyz');
  assert.equal(s.list.length, 3);
  assert.ok(close(cellParams(s.list[2].crystal.cell)[0], 3.16 * 1.02));
  const g = (await readStructure('2\nLattice="2.46 0.0 0.0 -1.23 2.130422493309719 0.0 0.0 0.0 0.0" Properties=species:S:1:pos:R:3 pbc="T T F"\nC 0 0 0\nC 1.23 0.71014083 0\n', 'flat.xyz')).list[0].crystal;
  assert.deepEqual(g.pbc, [true, true, false]);
  assert.ok(volume(g) > 10);
  assert.equal(neighbours(g, 1.5)[0].length, 3);
  const w = (await readStructure(file('water.xyz'), 'water.xyz')).list[0].crystal;
  assert.deepEqual(w.pbc, [false, false, false]);
  assert.ok(close(neighbours(w, 1.2)[0][0].d, .9686, 1e-3));
});

test('old POSCAR without element names, scale as a volume', async () => {
  const text = 'Mo S\n-100\n1 0 0\n0 1 0\n0 0 2\n1 2\nDirect\n0 0 0\n.5 .5 .2\n.5 .5 .8\n';
  const cr = (await readStructure(text, 'POSCAR')).list[0].crystal;
  assert.ok(close(volume(cr), 100, 1e-9));
  assert.deepEqual(cr.atoms.map(a => a.el), ['Mo', 'S', 'S']);
  const r = await readStructure(text.replace('Mo S', 'something else 12'), 'POSCAR');
  assert.match(r.list[0].notes[0], /does not name its elements/);
});

test('the grammar of CIF: quotes, long texts, comments, loops', () => {
  const [b] = parseCif(`# a comment
data_test
_a 'it's fine' _b "x y" # and one more
_c
;first line
second line
;
_d.dotted 5.431(2)
loop_
_e _f
1 'two words'
3 "a#b"
_g ?
`);
  assert.equal(b.items._a, "it's fine");
  assert.equal(b.items._b, 'x y');
  assert.equal(b.items._c, 'first line\nsecond line');
  assert.equal(b.items._d_dotted, '5.431(2)');
  assert.deepEqual(b.loops[0].rows, [['1', 'two words'], ['3', 'a#b']]);
  assert.equal(b.items._g, '?');
});

const bare = (hm, atoms, cell = '3.162 3.162 12.325 90 90 120') => {
  const [a, b, c, al, be, ga] = cell.split(' ');
  return `data_x\n_cell_length_a ${a}\n_cell_length_b ${b}\n_cell_length_c ${c}\n_cell_angle_alpha ${al}\n_cell_angle_beta ${be}\n_cell_angle_gamma ${ga}\n${hm}\nloop_\n_atom_site_label\n_atom_site_fract_x\n_atom_site_fract_y\n_atom_site_fract_z\n${atoms}\n`;
};

test('a CIF that only names its group gets the operations of that group', async () => {
  const atoms = 'Mo1 0.3333 0.6667 0.25\nS1 0.3333 0.6667 0.621';
  for (const hm of ["_symmetry_space_group_name_H-M 'P 63/m m c'", "_space_group_name_H-M_alt 'P 6_3/m m c'", "_symmetry_space_group_name_H-M 'P63/mmc'", '_symmetry_Int_Tables_number 194', "_space_group_name_Hall '-P 6c 2c'"]) {
    const [r] = await readCif(bare(hm, atoms));
    assert.equal(r.crystal.atoms.length, 6, hm);
    assert.equal(r.group.number, 194);
    assert.match(r.notes[0], /lists no operations/);
    // 0.3333 means 1/3
    assert.ok(close(r.crystal.atoms[0].f[0], 1 / 3, 1e-12), String(r.crystal.atoms[0].f));
  }
});

test('names of groups with several settings', async () => {
  const cases = [["'R -3 m :H'", '4.143 4.143 28.636 90 90 120', 'Bi1 0 0 0.4008', 6], ["'R -3 m'", '4.143 4.143 28.636 90 90 120', 'Bi1 0 0 0.4008', 6], ["'R -3 m'", '9.84 9.84 9.84 24.3 24.3 24.3', 'Bi1 0.4008 0.4008 0.4008', 2],
    ["'F d -3 m :1'", '5.431 5.431 5.431 90 90 90', 'Si1 0 0 0', 8], ["'F d -3 m Z'", '5.431 5.431 5.431 90 90 90', 'Si1 0.125 0.125 0.125', 8], ["'F d 3 m S'", '5.431 5.431 5.431 90 90 90', 'Si1 0 0 0', 8],
    ["'P 21/n'", '5 6 7 90 95 90', 'C1 0.1 0.2 0.3', 4], ["'P 1 21/c 1'", '5 6 7 90 95 90', 'C1 0.1 0.2 0.3', 4], ["'C m c a'", '3.3133 10.473 4.374 90 90 90', 'P1 0 0.1034 0.0806', 8], ["'P b n m'", '5 6 7 90 90 90', 'O1 0.1 0.2 0.25', 4]];
  for (const [hm, cell, atoms, n] of cases) {
    const [r] = await readCif(bare('_symmetry_space_group_name_H-M ' + hm, atoms, cell));
    assert.equal(r.crystal.atoms.length, n, hm + ' ' + cell);
  }
});

test('shared and partly empty sites, charges, labels', async () => {
  const text = bare("loop_\n_symmetry_equiv_pos_as_xyz\n'x,y,z'", '').replace('_atom_site_label\n', '_atom_site_label\n_atom_site_type_symbol\n_atom_site_occupancy\n').trim()
    + '\nM1 Mo4+ 0.7 0.3333 0.6667 0.25\nM2 W4+ 0.3 0.3333 0.6667 0.25\nS1 S2- 1.0 0.3333 0.6667 0.621\nD1 D 0.5 0 0 0.5\n';
  const [r] = await readCif(text);
  assert.deepEqual(r.crystal.atoms.map(a => a.el), ['Mo', 'S', 'H']);
  assert.deepEqual(r.crystal.atoms[0].mix, [['Mo', .7], ['W', .3]]);
  assert.equal(r.crystal.atoms[2].occ, .5);
});

test('the examples keep their symmetry when they are written and read again', async () => {
  for (const [name, n, g] of [['mos2_2h', 6, 194], ['bi2se3', 15, 166], ['silicon', 8, 227], ['quartz', 9, 154], ['black_phosphorus', 8, 64], ['mos2_3r', 9, 160]]) {
    const [r] = await readCif(example(name));
    assert.equal(r.crystal.atoms.length, n, name);
    assert.equal(r.group.number, g, name);
    assert.equal(r.how, 'operations');
    const [again] = await readCif(writeCif(r.crystal));
    assert.equal(again.crystal.atoms.length, n);
  }
});

test('files that cannot be read say why', async () => {
  await assert.rejects(readStructure('hello', 'x.docx'), /none of the formats/);
  await assert.rejects(readStructure('- of UlmGPAW', 'mos2.gpw'), /binary file of GPAW/);
  await assert.rejects(readStructure('data_x\n_cell_length_a 3\n', 'x.cif'), /lists no atoms/);
});
