// SPDX-License-Identifier: GPL-3.0-or-later
// What can be done with a crystal: larger cells, symmetry copies, neighbours, bonds and layers.
// A crystal is {name, cell, atoms: [{el, f, label?, occ?, mix?}], pbc}. f are fractions of the cell,
// pbc says for a, b and c whether the crystal goes on in that direction (a layer in vacuum does not along c).
// Every function returns a new crystal and leaves the old one as it was, so undo is one step back.
import { add, sub, mul, dot, cross, norm, unit, vm, mv, mm, det, inverse, reciprocal, wrap1, nearest, cellFrom, cellParams } from './vec.js';
import { ELEMENTS, isMetal } from './elements.js';

const gcd = (a, b) => b ? gcd(b, a % b) : Math.abs(a);

/** Order of the elements in a formula: metals first, then by electronegativity */
const rank = e => 'msn'.indexOf(ELEMENTS[e].kind) * 1000 + ELEMENTS[e].en * 100 + ELEMENTS[e].Z / 200;
export const elementsOf = cr => [...new Set(cr.atoms.flatMap(a => a.mix ? a.mix.map(m => m[0]) : a.el))].sort((a, b) => rank(a) - rank(b));

/** [['Mo', 1], ['S', 2]]: the simplest whole numbers, or parts where sites are shared; carbon and hydrogen first in organic crystals */
export function formula(cr, whole = false) {
  const n = {}, sites = {};
  for (const a of cr.atoms) {
    sites[a.el] = (sites[a.el] || 0) + 1;
    for (const [e, share] of a.mix ?? [[a.el, a.occ ?? 1]]) n[e] = (n[e] || 0) + share;
  }
  let els = elementsOf(cr);
  if (n.C && n.H) els = ['C', 'H', ...els.filter(e => e !== 'C' && e !== 'H').sort()];
  const g = whole ? 1 : Object.values(sites).reduce(gcd, 0) || 1;
  return els.map(e => [e, +(n[e] / g).toFixed(3)]);
}
/** The formula as plain text with an underscore before each number: MoS_2 */
export const formulaText = cr => formula(cr).map(([e, n]) => e + (n === 1 ? '' : String(n).length > 1 ? `_{${n}}` : `_${n}`)).join('');

export const volume = cr => Math.abs(det(cr.cell));
/** g/cm³ */
export const density = cr => formula(cr, true).reduce((s, [e, n]) => s + ELEMENTS[e].mass * n, 0) * 1.66053907 / volume(cr);

export const goesOn = (cr, k) => cr.pbc?.[k] !== false;
/** A molecule: nothing repeats, and the cell is only a box around the atoms */
export const isMolecule = cr => [0, 1, 2].every(k => !goesOn(cr, k));
/** Along which axes the cell holds only empty space above a layer or a slab: more than 8 Å without any atom */
export function emptyAlong(cr) {
  const far = reciprocal(cr.cell).map(x => 1 / norm(x)), open = [0, 1, 2].map(k => {
    if (!goesOn(cr, k)) return true;
    const z = cr.atoms.map(a => wrap1(a.f[k])).sort((a, b) => a - b);
    return Math.max(z[0] + 1 - z.at(-1), ...z.slice(1).map((x, i) => x - z[i])) * far[k] > 8;
  });
  // one small group of atoms in a large box: then the box is all there is to tell
  return open.every(Boolean) && !isMolecule(cr) ? [false, false, false] : open;
}
export const wrapAtoms = cr => ({ ...cr, atoms: cr.atoms.map(a => ({ ...a, f: a.f.map((x, k) => goesOn(cr, k) ? wrap1(x) : x) })) });
export const shiftAtoms = (cr, d) => wrapAtoms({ ...cr, atoms: cr.atoms.map(a => ({ ...a, f: add(a.f, d) })) });

/** New cell. The atoms keep their fractions, or stay where they are in Å. */
export function withCell(cr, cell, keepFractions = true) {
  inverse(cell);                                       // throws when the cell is flat
  if (keepFractions) return { ...cr, cell };
  const inv = inverse(cell);
  return { ...cr, cell, atoms: cr.atoms.map(a => ({ ...a, f: vm(vm(a.f, cr.cell), inv) })) };
}

/** New lengths and angles for the cell, which stays turned the way it is: files do not always put a along x. */
export function reshape(cr, params, keepFractions = true) {
  const turn = mm(inverse(cellFrom(...cellParams(cr.cell))), cr.cell);
  return withCell(cr, mm(cellFrom(...params), turn), keepFractions);
}

/** One slab with d Å of empty space: a longer c, the atoms in the middle, and no copies along c */
export function addVacuum(cr, d) {
  const h = 1 / norm(reciprocal(cr.cell)[2]), k = (h + d) / h, z = cr.atoms.map(a => a.f[2]), mid = (Math.min(...z) + Math.max(...z)) / 2;
  return { ...cr, cell: [cr.cell[0], cr.cell[1], mul(cr.cell[2], k)], pbc: [goesOn(cr, 0), goesOn(cr, 1), false], atoms: cr.atoms.map(a => ({ ...a, f: [a.f[0], a.f[1], .5 + (a.f[2] - mid) / k] })) };
}

/**
 * Moves one atom and, with it, its symmetry copies. ops: the operations of the crystal as it is.
 * An atom on a symmetry element can only move along it, so the new place is averaged over the operations that keep the atom.
 */
export function moveTogether(cr, i, f, ops, tol = .02) {
  const at = cr.atoms[i].f, far = (a, b) => norm(vm(nearest(sub(a, b)), cr.cell)), apply = ({ R, t }, x) => add(mv(R, x), t);
  const stay = ops.filter(o => far(apply(o, at), at) < tol);
  let sum = [0, 0, 0];
  for (const o of stay) sum = add(sum, nearest(sub(apply(o, f), f)));
  const to = stay.length ? add(f, mul(sum, 1 / stay.length)) : f;
  return { ...cr, atoms: cr.atoms.map((a, j) => {
    if (a.el !== cr.atoms[i].el) return a;
    const o = j === i ? null : ops.find(q => far(apply(q, at), a.f) < tol);
    if (j !== i && !o) return a;
    const g = j === i ? to : apply(o, to);
    return { ...a, f: add(a.f, nearest(sub(g, a.f))) };       // stays in the same cell as before
  }) };
}

/** So many atoms can a supercell have. In a figure nobody can tell more of them apart. */
export const MOST = 20000;
/**
 * A larger or differently cut cell. m: whole numbers, one row for each new vector,
 * for example [[3,0,0],[0,3,0],[0,0,1]], or [[1,0,0],[1,2,0],[0,0,1]] for a rectangular cell of a hexagonal layer.
 */
export function supercell(cr, m) {
  if (m.flat().some(x => !Number.isInteger(x))) throw new Error('The new vectors need whole numbers of the old ones.');
  const n = Math.abs(det(m));
  if (n < .5) throw new Error('These three vectors lie in one plane. Choose others.');
  if (n * cr.atoms.length > MOST) throw new Error(`That would make ${Math.round(n * cr.atoms.length)} atoms. ${MOST} is the limit.`);
  const inv = inverse(m), lo = [0, 0, 0], hi = [0, 0, 0];
  for (let c = 1; c < 8; c++) {                        // the corners of the new cell, in old cells
    const p = [0, 1, 2].map(k => (c & 1 && m[0][k]) + (c >> 1 & 1 && m[1][k]) + (c >> 2 & 1 && m[2][k]));
    p.forEach((x, k) => { lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); });
  }
  const base = wrapAtoms(cr).atoms, atoms = [], e = 1e-6;
  for (let i = lo[0] - 1; i <= hi[0]; i++) for (let j = lo[1] - 1; j <= hi[1]; j++) for (let k = lo[2] - 1; k <= hi[2]; k++)
    for (const a of base) {
      const f = vm(add(a.f, [i, j, k]), inv);
      if (f.every(x => x > -e && x < 1 - e)) atoms.push({ ...a, f: f.map(wrap1) });
    }
  return { ...cr, cell: mm(m, cr.cell), atoms };
}

/**
 * Copies every atom with the symmetry operations [{R, t}] and keeps one atom per place.
 * Copies closer than tol (Å) are one atom that sits on a symmetry element: 0.3333 in a file means 1/3,
 * so they are replaced by their average, which lies exactly on it.
 */
export function applyOps(cr, ops, tol = .05) {
  const atoms = [], dist = d => norm(vm(nearest(d), cr.cell)), big = cr.atoms.length > 3000;
  for (const a of cr.atoms) {
    const orbit = [];
    for (const { R, t } of ops) {
      const p = add(mv(R, a.f), t);
      const u = orbit.find(q => dist(sub(p, q.f)) < tol);
      if (u) { u.sum = add(u.sum, nearest(sub(p, u.f))); u.n++; } else orbit.push({ f: p, sum: [0, 0, 0], n: 1 });
    }
    const places = orbit.map(u => add(u.f, mul(u.sum, 1 / u.n)).map(wrap1));
    // the list may already hold the whole orbit, for example when the operations are applied twice
    if (!big && atoms.some(b => b.el === a.el && dist(sub(b.f, places[0])) < tol)) continue;
    for (const f of places) atoms.push({ ...a, f });
  }
  return { ...cr, atoms };
}

/** Finds points near a point without looking at all of them. */
export class Grid {
  constructor(points, size) {
    this.p = points; this.s = size; this.m = new Map();
    points.forEach((p, i) => {
      const k = this.key(Math.floor(p[0] / size), Math.floor(p[1] / size), Math.floor(p[2] / size));
      const list = this.m.get(k);
      if (list) list.push(i); else this.m.set(k, [i]);
    });
  }
  key(i, j, k) { return ((i + 32768) * 65536 + j + 32768) * 65536 + k + 32768; }
  /** Calls fn(index, distance) for each point closer than r. r must not exceed the size of the grid. */
  near(p, r, fn) {
    const c = p.map(x => Math.floor(x / this.s));
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) {
      const list = this.m.get(this.key(c[0] + i, c[1] + j, c[2] + k));
      if (list) for (const q of list) {
        const d = norm(sub(this.p[q], p));
        if (d <= r) fn(q, d);
      }
    }
  }
}

/** The atoms of the cell and all copies up to r Å outside it: [{i, n, p}] with the cell number n and p in Å */
export function images(cr, r) {
  const out = [], pad = reciprocal(cr.cell).map(x => r * norm(x) + 1e-9);   // |a*| is one over the height of the cell along a
  cr.atoms.forEach((a, i) => {
    const [A, B, C] = a.f.map((x, k) => {
      if (!goesOn(cr, k)) return [0];
      const list = [];
      for (let n = Math.ceil(-pad[k] - x); n <= 1 + pad[k] - x; n++) list.push(n);
      return list;
    });
    for (const u of A) for (const v of B) for (const w of C) out.push({ i, n: [u, v, w], p: vm(add(a.f, [u, v, w]), cr.cell) });
  });
  return out;
}

/** Neighbours of the atoms `centres` within r Å: for each a list of {j, n, d}, nearest first */
export function neighbours(cr, r, centres = cr.atoms.map((a, i) => i)) {
  // copies are counted from atoms inside the cell, so atoms outside 0 … 1 are moved in and the shift remembered
  const home = cr.atoms.map(a => a.f.map((x, k) => goesOn(cr, k) ? Math.floor(x) : 0));
  const inside = { ...cr, atoms: cr.atoms.map((a, i) => ({ ...a, f: sub(a.f, home[i]) })) };
  const all = images(inside, r), grid = new Grid(all.map(x => x.p), r);
  return centres.map(i => {
    const list = [];
    grid.near(vm(inside.atoms[i].f, cr.cell), r, (q, d) => {
      if (d < .1) return;                              // the atom itself, or another element on the same site
      const { i: j, n } = all[q];
      list.push({ j, n: add(n, sub(home[i], home[j])), d });
    });
    return list.sort((a, b) => a.d - b.d);
  });
}

/** One name for a pair, whatever the order: the element listed first in the formula comes first */
export const pairKey = (a, b) => rank(a) <= rank(b) ? `${a}-${b}` : `${b}-${a}`;

/**
 * Distances between neighbours, sorted into shells: {'Mo-S': [{d, n, m}]}.
 * n: neighbours of this kind around one atom of the first element, m: around one of the second.
 */
export function shells(cr, r = 6) {
  const N = cr.atoms.length, some = N > 600 ? cr.atoms.map((a, i) => i).filter(i => i % Math.ceil(N / 400) === 0) : undefined;
  const list = neighbours(cr, r, some), raw = {}, count = {};
  list.forEach((nb, k) => {
    const a = cr.atoms[some ? some[k] : k].el;
    count[a] = (count[a] || 0) + 1;
    for (const { j, d } of nb) (raw[pairKey(a, cr.atoms[j].el)] ??= []).push([d, a]);
  });
  const out = {};
  for (const key in raw) {
    const [A, B] = key.split('-'), s = out[key] = [];
    for (const [d, from] of raw[key].sort((x, y) => x[0] - y[0])) {
      let q = s.at(-1);
      if (!q || d - q.d0 > .03) s.push(q = { d0: d, sum: 0, all: 0, n: 0, m: 0 });
      q.sum += d; q.all++;
      if (from === A) q.n += 1 / count[A];
      if (from === B) q.m += 1 / count[B];
    }
    out[key] = s.map(q => ({ d: q.sum / q.all, n: q.n, m: q.m }));
  }
  return out;
}

/**
 * A first guess for the longest bond of every pair, in Å (0: no bond).
 * Atoms are bonded when they are at most 15 % further apart than the sum of their covalent radii. Two exceptions:
 * metal atoms are not bonded to each other next to non-metals, and a pair that is much looser than the
 * tightest pair of the same non-metal is left out (Sr–O next to Ti–O).
 */
export function guessBonds(cr, sh = shells(cr)) {
  const els = elementsOf(cr), mixed = els.some(isMetal) && els.some(e => !isMetal(e)), out = {}, ratio = {};
  for (const key in sh) {
    const [a, b] = key.split('-');
    ratio[key] = sh[key][0].d / (ELEMENTS[a].cov + ELEMENTS[b].cov);
  }
  const tightest = b => Math.min(...Object.keys(ratio).filter(k => k.split('-').includes(b) && k !== `${b}-${b}`).map(k => ratio[k]));
  for (const key in sh) {
    const [a, b] = key.split('-'), sum = ELEMENTS[a].cov + ELEMENTS[b].cov, metals = isMetal(a) && isMetal(b);
    out[key] = 0;
    if (metals && mixed) continue;
    if (a !== b && ratio[key] - Math.min(tightest(b), isMetal(a) ? 9 : tightest(a)) > .15) continue;
    const limit = metals ? Math.min(sum * 1.25, sh[key][0].d * 1.08) : sum * 1.15;
    const last = sh[key].findLastIndex(s => s.d <= limit);
    if (last < 0) continue;
    const d = sh[key][last].d, next = sh[key][last + 1]?.d ?? d + 1;
    out[key] = Math.round(Math.min(d + .3, (d + next) / 2) * 100) / 100;
  }
  return out;
}

export const cutoffOf = (bonds, a, b) => bonds[pairKey(a, b)] ?? 0;

/**
 * What the bonds hold together. Returns the pieces, each with dim = 0 (molecule or loose atom), 1 (chain),
 * 2 (layer) or 3 (network), and for layers the empty space between them in Å, from atom centre to atom centre.
 */
export function pieces(cr, bonds) {
  // asked for by many parts of the page, so the last answer for a crystal is kept
  let p = known.get(cr);
  if (p?.bonds !== bonds) known.set(cr, p = { bonds, ...findPieces(cr, bonds) });
  return p;
}
const known = new WeakMap();
function findPieces(cr, bonds) {
  const max = Math.max(0, ...Object.values(bonds));
  if (!max || !cr.atoms.length) return { list: cr.atoms.map((a, i) => ({ dim: 0, atoms: [i] })), gap: null };
  const nb = neighbours(cr, max), of = new Array(cr.atoms.length), off = [], list = [];
  for (let s = 0; s < of.length; s++) {
    if (of[s]) continue;
    const c = of[s] = { dim: 0, atoms: [s], v: [] }, todo = [s];
    off[s] = [0, 0, 0];
    list.push(c);
    while (todo.length) {
      const i = todo.pop();
      for (const { j, n, d } of nb[i]) {
        if (d > cutoffOf(bonds, cr.atoms[i].el, cr.atoms[j].el)) continue;
        if (!of[j]) { of[j] = c; off[j] = add(off[i], n); c.atoms.push(j); todo.push(j); continue; }
        // back at a known atom, but in another cell: the piece goes on in that direction
        const w = sub(add(off[i], n), off[j]);
        if (c.v.length < 3 && norm(w) && independent(c.v, w)) c.v.push(w);
      }
    }
    c.dim = c.v.length;
  }
  const flat = list.filter(c => c.dim === 2);
  return { list, gap: flat.length ? layerGap(cr, flat, off) : null };
}

const independent = (v, w) => v.length === 0 || (v.length === 1 ? norm(cross(v[0], w)) > 1e-6 : Math.abs(det([...v, w])) > 1e-6);

/**
 * Layers one above the other: {hkl, n: the direction across them, d: after this height everything repeats (Infinity in a slab),
 * layers: [{lo, hi, mid, atoms, z}] from bottom to top with heights in Å, z the height of each atom,
 * steps: [{gap, mid}] from each layer to the next, gap: the smallest one}
 */
function layerGap(cr, flat, off) {
  const h0 = cross(flat[0].v[0], flat[0].v[1]), g = h0.reduce(gcd, 0), hkl = mul(h0, 1 / g);
  const G = vm(hkl, reciprocal(cr.cell)), n = unit(G), d = hkl.every((h, k) => !h || goesOn(cr, k)) ? 1 / norm(G) : Infinity;
  const layers = flat.map(c => {
    const z = c.atoms.map(i => dot(vm(add(cr.atoms[i].f, off[i]), cr.cell), n));
    const lo = Math.min(...z), hi = Math.max(...z), k = d < Infinity ? Math.floor(lo / d + 1e-9) * d : 0;
    return { lo: lo - k, hi: hi - k, mid: (lo + hi) / 2 - k, atoms: c.atoms, z: z.map(x => x - k) };
  }).sort((a, b) => a.lo - b.lo);
  const steps = layers.map((a, i) => { const b = layers[i + 1] ?? (d < Infinity ? { lo: layers[0].lo + d, mid: layers[0].mid + d } : null); return b && { gap: b.lo - a.hi, mid: b.mid - a.mid }; }).filter(Boolean);
  return { hkl, n, d, layers, steps, gap: Math.min(...steps.map(s => s.gap)) };
}

/** The distances between layers that lie on each other, without those across empty space: [{gap, mid}], each different one once */
export function layerSteps(cr, bonds) {
  const out = [];
  for (const s of pieces(cr, bonds).gap?.steps ?? []) if (s.gap < 8 && !out.some(x => Math.abs(x.gap - s.gap) < .005 && Math.abs(x.mid - s.mid) < .005)) out.push(s);
  return out;
}

const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** What the bonds make of the crystal, in words: {ok, title, text} */
export function describe(cr, bonds) {
  const { list, gap } = pieces(cr, bonds), by = [0, 0, 0, 0], say = (ok, title, text = '') => ({ ok, title, text });
  for (const x of list) by[x.dim]++;
  if (by[3]) {
    // would the suggested limits give layers?
    const flat = !by[2] && !by[1] && pieces(cr, guessBonds(cr, shells(cr))).list.some(x => x.dim === 2);
    return say(false, 'One network in all directions', by[2] || by[1] ? '' : flat ? 'The layers are now joined. Choose shorter bonds to open the gap between them.' : 'The bonds run through the whole crystal.');
  }
  if (by[2]) return !(gap.gap < 8) ? say(true, by[2] === 1 ? 'One layer' : plural(by[2], 'layer'), gap.gap < Infinity ? `with ${gap.gap.toFixed(1)} Å of empty space above ${by[2] === 1 ? 'it' : 'them'}.` : '')
    : say(true, `${plural(by[2], 'layer')} in the cell`, gap.gap > .3 ? `The gap between them stays open: ${gap.gap.toFixed(2)} Å between the outermost atoms, ${gap.steps.find(s => s.gap === gap.gap).mid.toFixed(2)} Å from middle to middle.` : 'They reach into each other.');
  if (by[1]) return say(true, `${plural(by[1], 'chain')} in the cell`, 'Nothing joins them to each other.');
  const more = list.filter(x => x.atoms.length > 1).length;
  return more ? say(true, `${plural(more, 'molecule')} in the cell`) : say(false, 'No bonds', 'Move a limit to the right to draw some.');
}

/** Every bond around one atom, as text for the information line: [['S', 2.42, 6]] */
export function surroundings(cr, i, bonds) {
  const max = Math.max(0, ...Object.values(bonds)), out = [];
  if (!max) return out;
  for (const { j, d } of neighbours(cr, max, [i])[0]) {
    const el = cr.atoms[j].el;
    if (d > cutoffOf(bonds, cr.atoms[i].el, el)) continue;
    const q = out.find(x => x[0] === el && Math.abs(x[1] - d) < .015);
    if (q) q[2]++; else out.push([el, d, 1]);
  }
  return out;
}

/** Atoms that have no bond at all: their numbers in the list */
export function loose(cr, bonds) {
  const max = Math.max(0, ...Object.values(bonds));
  if (!max) return cr.atoms.map((a, i) => i);
  return neighbours(cr, max).flatMap((nb, i) =>
    nb.some(({ j, d }) => d <= cutoffOf(bonds, cr.atoms[i].el, cr.atoms[j].el)) ? [] : [i]);
}
