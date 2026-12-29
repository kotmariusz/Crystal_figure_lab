// SPDX-License-Identifier: GPL-3.0-or-later
// Structure files: finding out which format a text has, reading it, and writing the edited crystal back.
// Readers return [{crystal, notes, ...}], one entry for each structure or step in the file.
import { cellFrom, cellParams, inverse, vm, sub, add, norm, cross, unit, mul, show } from './vec.js';
import { ELEMENTS, SYMBOLS, elementOf } from './elements.js';
import { elementsOf, formula } from './crystal.js';
import { readCif, writeCif } from './cif.js';

const BOHR = 0.529177210544;
const YES = [true, true, true];
const nums = line => (line ?? '').trim().split(/\s+/).map(Number);
const three = line => { const v = nums(line).slice(0, 3); if (v.length < 3 || v.some(Number.isNaN)) throw new Error(`Three numbers are expected in the line “${(line ?? '').trim()}”.`); return v; };
/** 42, Mo, Mo_pv, Mo1 -> Mo */
const symbol = s => /^\d+$/.test(s) ? SYMBOLS[+s - 1] ?? 'X' : elementOf(s) ?? 'X';

/** Positions in Å -> crystal. Without a cell, or with a flat one, a box with 5 Å of empty space is put around the atoms. */
function crystalFrom(name, cell, atoms, pbc = YES) {
  const real = v => v && norm(v) > 1e-6, use = [0, 1, 2].map(k => real(cell?.[k]));
  let box = cell, open = pbc.map((p, k) => p && use[k]);
  if (!use.every(Boolean)) {
    const p = atoms.map(a => a.p), size = k => Math.max(...p.map(q => q[k])) - Math.min(...p.map(q => q[k]));
    const have = [0, 1, 2].filter(k => use[k]);
    if (have.length === 2) {                           // a layer: the missing vector stands on it
      const k = [0, 1, 2].find(i => !use[i]), n = unit(cross(cell[(k + 1) % 3], cell[(k + 2) % 3]));
      const z = p.map(q => q[0] * n[0] + q[1] * n[1] + q[2] * n[2]), h = Math.max(...z) - Math.min(...z) + 10;
      box = cell.map((v, i) => i === k ? mul(n, h) : v);
      atoms = atoms.map(a => ({ ...a, p: add(a.p, mul(n, h / 2 - (Math.max(...z) + Math.min(...z)) / 2)) }));
    } else {
      const mid = [0, 1, 2].map(k => (Math.max(...p.map(q => q[k])) + Math.min(...p.map(q => q[k]))) / 2), L = [0, 1, 2].map(k => size(k) + 5);
      box = [[L[0], 0, 0], [0, L[1], 0], [0, 0, L[2]]];
      atoms = atoms.map(a => ({ ...a, p: add(sub(a.p, mid), mul(L, .5)) }));
      open = [false, false, false];
    }
  }
  const inv = inverse(box);
  return { name, cell: box, pbc: open, atoms: atoms.map(({ p, ...a }) => ({ ...a, f: vm(p, inv) })) };
}

/** VASP: POSCAR and CONTCAR, old (without element names) and new */
export function readPoscar(text, name) {
  const l = text.replace(/\r\n?/g, '\n').split('\n'), notes = [];
  const s = nums(l[1]).filter(x => !Number.isNaN(x));
  if (!s.length) throw new Error('The second line of a POSCAR holds the scale of the cell. Here it is no number.');
  let cell = [2, 3, 4].map(i => three(l[i]));
  if (s.length >= 3) cell = cell.map(v => v.map((x, k) => x * s[k]));
  else if (s[0] < 0) { const v = Math.abs(cell[0][0] * cross(cell[1], cell[2])[0] + cell[0][1] * cross(cell[1], cell[2])[1] + cell[0][2] * cross(cell[1], cell[2])[2]); cell = cell.map(r => mul(r, Math.cbrt(-s[0] / v))); } else cell = cell.map(r => mul(r, s[0]));
  let i = 5, names = null;
  if (!/^\s*\d/.test(l[i])) names = l[i++].trim().split(/\s+/);
  const counts = nums(l[i++]).filter(x => Number.isInteger(x) && x >= 0);
  if (!counts.length) throw new Error('The line with the number of atoms is missing or unreadable.');
  if (!names) {
    const guess = l[0].trim().split(/\s+/).filter(x => elementOf(x) && new RegExp(`^${elementOf(x)}`).test(x));
    if (guess.length >= counts.length) names = guess;
  }
  if (/^\s*s/i.test(l[i])) i++;                         // Selective dynamics
  const direct = !/^\s*[ck]/i.test(l[i++]), atoms = [], inv = inverse(cell);
  let lost = 0;
  counts.forEach((n, k) => {
    for (let q = 0; q < n; q++, i++) {
      const p = three(l[i]), own = /\s([A-Z][a-z]?)\s*$/.exec(l[i] ?? '')?.[1];
      const el = names?.[k] ? symbol(names[k]) : own && ELEMENTS[own] ? own : (lost++, 'X');
      atoms.push({ el, f: direct ? p : vm(p.map((x, c) => x * (s.length >= 3 ? s[c] : s[0] > 0 ? s[0] : 1)), inv) });
    }
  });
  if (lost) notes.push('This POSCAR does not name its elements. Choose them in the list of atoms.');
  return [{ crystal: { name, cell, pbc: YES, atoms }, notes }];
}

/** key=value and key="a b c" in the second line of an extended XYZ file */
function fields(line) {
  const out = {};
  for (const m of line.matchAll(/([\w.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+))/g)) out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4];
  return out;
}

/** XYZ, plain or extended (as ASE writes it), with one or many steps */
export function readXyz(text, name) {
  const l = text.replace(/\r\n?/g, '\n').split('\n'), out = [];
  for (let i = 0; i < l.length;) {
    if (!l[i].trim()) { i++; continue; }
    const n = parseInt(l[i], 10);
    if (!/^\s*\d+\s*$/.test(l[i]) || i + 1 + n > l.length) { if (out.length) break; throw new Error('The first line of an XYZ file holds the number of atoms.'); }
    const f = fields(l[i + 1] ?? ''), v = f.lattice && nums(f.lattice);
    const cell = v?.length === 9 && v.every(Number.isFinite) ? [v.slice(0, 3), v.slice(3, 6), v.slice(6, 9)] : null;
    let el = 0, pos = 1;
    if (f.properties) {                                // species:S:1:pos:R:3:forces:R:3
      const p = f.properties.split(':');
      for (let k = 0, c = 0; k + 2 < p.length; c += +p[k + 2], k += 3) {
        if (/^(species|element|symbols?)$/i.test(p[k])) el = c;
        if (/^pos(itions?)?$/i.test(p[k])) pos = c;
      }
    }
    const atoms = l.slice(i + 2, i + 2 + n).map(line => {
      const c = line.trim().split(/\s+/), p = c.slice(pos, pos + 3).map(Number);
      if (p.length < 3 || p.some(Number.isNaN)) throw new Error(`An atom cannot be read in the line “${line.trim()}”.`);
      return { el: symbol(c[el]), p };
    });
    if (atoms.length < n || !n) throw new Error('The file ends before the last atom.');
    const pbc = f.pbc ? f.pbc.trim().split(/\s+/).map(x => /^[t1]/i.test(x)) : cell ? YES : [false, false, false];
    out.push({ crystal: crystalFrom(name, cell, atoms, pbc), notes: cell ? [] : ['The file has no unit cell. The atoms are shown in a box with some empty space.'] });
    i += 2 + n;
  }
  return out;
}

/** XCrySDen: XSF and AXSF */
export function readXsf(text, name) {
  const l = text.replace(/\r\n?/g, '\n').split('\n').filter(x => !/^\s*#/.test(x)), out = [];
  let cell = null, flat = YES;
  for (let i = 0; i < l.length; i++) {
    const key = l[i].trim().split(/\s+/)[0]?.toUpperCase();
    if (key === 'SLAB') flat = [true, true, false];
    if (key === 'POLYMER') flat = [true, false, false];
    if (key === 'PRIMVEC') { cell = [1, 2, 3].map(k => three(l[i + k])); i += 3; }
    if (key === 'PRIMCOORD' || key === 'ATOMS') {
      const free = key === 'ATOMS', atoms = [];
      let n = free ? Infinity : nums(l[++i])[0];
      for (i++; n > 0 && i < l.length && /^\s*(\d+|[A-Z][a-z]?)\s+[-+.\d]/.test(l[i]); i++, n--) {
        const c = l[i].trim().split(/\s+/);
        atoms.push({ el: symbol(c[0]), p: three(c.slice(1).join(' ')) });
      }
      i--;
      if (atoms.length) out.push({ crystal: crystalFrom(name, free ? null : cell, atoms, free ? [false, false, false] : flat), notes: [] });
    }
  }
  if (!out.length) throw new Error('No atoms found in this XSF file.');
  return out;
}

/** Protein Data Bank files, as other programs write them for crystals */
export function readPdb(text, name) {
  const l = text.replace(/\r\n?/g, '\n').split('\n'), c = l.find(x => x.startsWith('CRYST1')), atoms = [];
  for (const x of l) {
    if (x.startsWith('ENDMDL')) break;
    if (!/^(ATOM  |HETATM)/.test(x) || !/[ A1]/.test(x[16] ?? ' ')) continue;
    const p = [30, 38, 46].map(k => parseFloat(x.slice(k, k + 8)));
    if (!p.some(Number.isNaN)) atoms.push({ el: symbol(x.slice(76, 78).trim() || x.slice(12, 16).replace(/[^A-Za-z]/g, '')), p });
  }
  if (!atoms.length) throw new Error('No atoms found in this PDB file.');
  const v = c && [6, 15, 24, 33, 40, 47].map((k, i) => parseFloat(c.slice(k, k + (i < 3 ? 9 : 7))));
  const cell = v && !v.some(Number.isNaN) && v[0] > 1.5 ? cellFrom(...v) : null;
  return [{ crystal: crystalFrom(name, cell, atoms, cell ? YES : [false, false, false]), notes: cell ? ['Symmetry operations of a PDB file are not read. If atoms are missing, apply the space group under Symmetry.'] : [] }];
}

/** Gaussian cube: only the atoms and the box */
export function readCube(text, name) {
  const l = text.split('\n'), h = nums(l[2]), n = Math.abs(h[0]), g = [3, 4, 5].map(i => nums(l[i]));
  if (!(n > 0) || g.some(v => v.length < 4 || v.some(Number.isNaN))) throw new Error('The head of this cube file cannot be read.');
  const k = g[0][0] < 0 ? 1 : BOHR, cell = g.map(v => mul(v.slice(1, 4), Math.abs(v[0]) * k)), o = h.slice(1, 4).map(x => x * k);
  return [{ crystal: crystalFrom(name, cell, l.slice(6, 6 + n).map(x => { const v = nums(x); return { el: symbol(String(v[0])), p: sub(v.slice(2, 5).map(q => q * k), o) }; })), notes: ['Only the atoms and the box of the cube file are used, not the density.'] }];
}

/** The text output of GPAW, old and new. One entry for each step of a relaxation. */
export function readGpaw(text, name) {
  const l = text.replace(/\r\n?/g, '\n').split('\n'), out = [];
  let atoms = null, cell = null, pbc = YES;
  const row = x => x.split('|').slice(1, -1).map(s => s.trim());
  const done = () => { if (atoms?.length && cell) out.push({ crystal: crystalFrom(name, cell, atoms, pbc), notes: [] }); };
  for (let i = 0; i < l.length; i++) {
    if (/^Atoms\s+#/.test(l[i]) || /^Positions:/.test(l[i])) {
      const table = l[i][0] === 'A';
      const next = [];
      for (i += table ? 3 : 1; i < l.length && (table ? l[i].startsWith('|') : /^\s*\d+\s+[A-Z]/.test(l[i])); i++) {
        const c = table ? row(l[i]) : l[i].trim().split(/\s+/);
        const p = c.slice(2, 5).map(Number);
        if (!p.some(Number.isNaN)) next.push({ el: symbol(c[1]), p });
      }
      i--;
      // steps of a relaxation with a fixed cell print the positions alone
      if (out.length && cell) { atoms = next; done(); } else atoms = next;
    } else if (/^Unit cell/.test(l[i])) {
      const table = l[i].includes('#'), v = [], per = [];
      for (i += table ? 3 : 2; v.length < 3 && i < l.length; i++) {
        const c = table ? row(l[i]) : l[i].replace(/^.*axis:/, '').trim().split(/\s+/);
        if (c.length < 4) break;
        per.push(/^y/.test(c[0])); v.push(c.slice(1, 4).map(Number));
      }
      i--;
      if (v.length === 3 && !v.flat().some(Number.isNaN)) {
        // new GPAW prints both tables for every step: this one belongs to the positions just read
        const again = out.length && cell;
        cell = v; pbc = per;
        if (again) out.pop();
        done();
      }
    }
  }
  if (!out.length) throw new Error('No positions and cell found in this GPAW output.');
  return out;
}

/** Which reader fits? Looks at the text first and at the name of the file second. */
export function formatOf(text, file = '') {
  const ext = (/\.([a-z0-9]+)$/i.exec(file)?.[1] ?? '').toLowerCase(), base = file.replace(/^.*[\\/]/, '').toUpperCase();
  const l = text.slice(0, 20000).split('\n');
  if (/^\s*\{/.test(text) && /"app"\s*:\s*"crystal-figure-lab"/.test(text.slice(0, 400))) return 'project';
  if (/^\s*_cell[_.]length_a\s/im.test(text) || (ext === 'cif' && /data_/i.test(text))) return 'cif';
  if (/^\s*(Atoms\s+#|Positions:)/m.test(text) && /^\s*Unit cell/m.test(text)) return 'gpaw';
  if (/^\s*(PRIMVEC|PRIMCOORD|CRYSTAL|SLAB|ATOMS|ANIMSTEPS)\b/m.test(text)) return 'xsf';
  if (/^(CRYST1|HETATM|ATOM  )/m.test(text)) return 'pdb';
  if (/^cube?$/.test(ext) || (/^\s*-?\d+(\s+-?\d+\.\d+){3}/.test(l[2] ?? '') && /^\s*-?\d+(\s+-?\d+\.\d+){3}/.test(l[3] ?? '') && /^\s*-?\d+(\s+-?\d+\.\d+){3}/.test(l[5] ?? ''))) return 'cube';
  if (/^\s*\d+\s*$/.test(l[0]) && l.length > 2 && !/^(POSCAR|CONTCAR)/.test(base)) return 'xyz';
  if (/POSCAR|CONTCAR/.test(base) || /^(vasp|poscar|contcar)$/.test(ext) || [2, 3, 4].every(i => nums(l[i]).filter(x => !Number.isNaN(x)).length >= 3)) return 'poscar';
  return null;
}

const READERS = { poscar: readPoscar, xyz: readXyz, xsf: readXsf, pdb: readPdb, cube: readCube, gpaw: readGpaw };
export const FORMAT_NAMES = { cif: 'CIF', poscar: 'POSCAR', xyz: 'XYZ', xsf: 'XSF', pdb: 'PDB', cube: 'cube', gpaw: 'GPAW output' };

/** Reads the text of a structure file. Resolves to {format, list: [{crystal, notes, ...}]}. */
export async function readStructure(text, file = 'crystal') {
  const name = file.replace(/^.*[\\/]/, '').replace(/\.(cif|vasp|poscar|xyz|extxyz|xsf|axsf|pdb|cube?|txt)$/i, '') || 'crystal';
  if (/^(- of Ulm|AFFormat)/.test(text.slice(0, 12)) || /\.(gpw|traj)$/i.test(file)) throw new Error('This is a binary file of GPAW or ASE. In Python, turn it into a CIF first: from ase.io import read, write; write("structure.cif", read("' + file.replace(/^.*[\\/]/, '') + '"))');
  const format = formatOf(text, file);
  if (!format) throw new Error('This is none of the formats the page can read: CIF, POSCAR, XYZ, XSF, PDB, cube and the text output of GPAW, or PDF, SVG, PNG and JPG for a chart.');
  if (format === 'project') throw new Error('project');
  const list = format === 'cif' ? await readCif(text, name) : READERS[format](text, name);
  if (list.length > 1) list.forEach((x, i) => { x.title = format === 'cif' ? x.crystal.name : `Step ${i + 1}`; });
  return { format, list };
}

const fix = (x, n = 10, w = n + 5) => (Math.abs(x) < .5 * 10 ** -n ? 0 : x).toFixed(n).padStart(w);
const plainFormula = cr => formula(cr).map(([e, n]) => e + (n > 1 ? n : '')).join('');

export function writePoscar(cr) {
  const els = elementsOf(cr), of = e => cr.atoms.filter(a => a.el === e);
  return [plainFormula(cr), '1.0', ...cr.cell.map(v => v.map(x => fix(x)).join(' ')), els.map(e => e.padStart(4)).join(' '), els.map(e => String(of(e).length).padStart(4)).join(' '),
    'Direct', ...els.flatMap(e => of(e).map(a => a.f.map(x => fix(x)).join(' ')))].join('\n') + '\n';
}

export function writeXyz(cr) {
  const pbc = [0, 1, 2].map(k => cr.pbc?.[k] === false ? 'F' : 'T').join(' ');
  return [cr.atoms.length, `Lattice="${cr.cell.flat().map(x => +x.toFixed(8)).join(' ')}" Properties=species:S:1:pos:R:3 pbc="${pbc}"`,
    ...cr.atoms.map(a => a.el.padEnd(3) + vm(a.f, cr.cell).map(x => fix(x, 8, 16)).join(''))].join('\n') + '\n';
}

/** Python that builds the same crystal with ASE, for a GPAW script */
export function writeAse(cr) {
  const p = cellParams(cr.cell), std = cellFrom(...p), same = std.every((v, i) => norm(sub(v, cr.cell[i])) < 1e-4);
  const cell = same ? `[${p.map((x, i) => show(x, i < 3 ? 6 : 4)).join(', ')}]` : `[${cr.cell.map(v => `[${v.map(x => show(x, 8)).join(', ')}]`).join(',\n                    ')}]`;
  const pbc = [0, 1, 2].every(k => cr.pbc?.[k] !== false) ? 'True' : `[${[0, 1, 2].map(k => cr.pbc[k] === false ? 'False' : 'True').join(', ')}]`;
  const sym = [];
  for (const a of cr.atoms) { const l = sym.at(-1); if (l && l[0] === a.el) l[1]++; else sym.push([a.el, 1]); }
  return `from ase import Atoms

atoms = Atoms('${sym.map(([e, n]) => e + (n > 1 ? n : '')).join('')}',
              cell=${cell},
              pbc=${pbc},
              scaled_positions=[
${cr.atoms.map(a => `                  (${a.f.map(x => +x.toFixed(10)).join(', ')}),  # ${a.el}`).join('\n')}
              ])
`;
}

export const WRITERS = {
  cif: { name: 'CIF', file: 'cif', write: writeCif },
  poscar: { name: 'POSCAR (VASP)', file: 'vasp', write: writePoscar },
  xyz: { name: 'Extended XYZ (ASE)', file: 'xyz', write: writeXyz },
  ase: { name: 'Python for ASE and GPAW', file: 'py', write: writeAse }
};
