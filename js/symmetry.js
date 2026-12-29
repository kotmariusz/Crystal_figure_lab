// SPDX-License-Identifier: GPL-3.0-or-later
// Symmetry: operations such as -x, y+1/2, -z, the 230 space groups, and finding the group of a crystal.
// Finding the group is the work of moyo, a program by the authors of spglib. It sits in vendor/moyo
// as WebAssembly and is loaded the first time it is needed.
import { asRatio, cellParams, wrap1 } from './vec.js';
import { ELEMENTS } from './elements.js';
import { fileBytes } from './site.js';

const AXES = 'xyz';

/** "-x+1/2, y, x-z" -> {R, t}. R holds one row for each new coordinate. */
export function parseOp(text) {
  const parts = text.replace(/['"\s]/g, '').toLowerCase().split(',');
  // magnetic files add a fourth part, +1 or -1, which does not move atoms
  if (parts.length === 4 && /^[+-]?1$/.test(parts[3])) parts.pop();
  if (parts.length !== 3) throw new Error(`“${text.trim()}” needs three parts with commas between them, such as -x, y+1/2, -z.`);
  const R = [], t = [];
  for (const part of parts) {
    const row = [0, 0, 0];
    let shift = 0, rest = part;
    while (rest) {
      const m = /^([+-]?)(?:(\d+\.?\d*|\.\d+)(?:\/(\d+\.?\d*))?)?\*?([xyz]?)/.exec(rest);
      if (!m[0] || (m[2] === undefined && !m[4])) throw new Error(`“${text.trim()}” cannot be read at “${rest}”.`);
      const v = (m[1] === '-' ? -1 : 1) * (m[2] === undefined ? 1 : +m[2] / (m[3] ? +m[3] : 1));
      if (m[4]) row[AXES.indexOf(m[4])] += v; else shift += v;
      rest = rest.slice(m[0].length);
      if (rest && !/^[+-]/.test(rest)) throw new Error(`“${text.trim()}” cannot be read at “${rest}”.`);
    }
    if (!part) throw new Error(`One of the three parts of “${text.trim()}” is empty.`);
    R.push(row); t.push(shift);
  }
  return { R, t };
}

const term = x => asRatio(x, 1e-4) ?? String(+x.toFixed(5));
/** {R, t} -> "-x+1/2, y, x-z" */
export function formatOp({ R, t }) {
  return R.map((row, i) => {
    let s = '';
    row.forEach((v, k) => {
      if (Math.abs(v) < 1e-6) return;
      const a = Math.abs(v);
      s += (v < 0 ? '-' : s ? '+' : '') + (Math.abs(a - 1) < 1e-6 ? '' : term(a) + '*') + AXES[k];
    });
    const w = wrap1(t[i]);
    return s + (w ? (s ? '+' : '') + term(w) : s ? '' : '0');
  }).join(', ');
}

/** One operation per line. Empty lines and lines that start with # are left out. */
export const parseOps = text => text.split('\n').filter(l => l.trim() && !l.trim().startsWith('#')).map(parseOp);

let lib;
/** The symmetry program. Rejects where WebAssembly cannot run. */
export const moyo = () => lib ??= import('../vendor/moyo/moyo_wasm.js').then(async m => { await m.default({ module_or_path: await fileBytes('vendor/moyo/moyo_wasm_bg.wasm') }); return m; }).catch(e => { lib = null; throw e; });

// moyo stores matrices column by column
const op = o => ({ R: [0, 1, 2].map(i => [0, 1, 2].map(j => o.rotation[i + 3 * j])), t: [...o.translation] });
const rows = b => [b.slice(0, 3), b.slice(3, 6), b.slice(6, 9)];

/** The space group of a crystal, its operations, sites and standard cells. tol: how far atoms may be off, in Å */
export async function findSymmetry(cr, tol = .01) {
  const m = await moyo(), els = [...new Set(cr.atoms.map(a => a.el))];
  const d = m.analyze_cell(JSON.stringify({
    lattice: { basis: cr.cell.flat() }, positions: cr.atoms.map(a => a.f), numbers: cr.atoms.map(a => ELEMENTS[a.el].Z || 200 + els.indexOf(a.el))
  }), tol, 'Standard');
  const type = m.space_group_type(d.number), wyckoff = m.wyckoff_positions(d.hall_number);
  const cell = c => ({ name: cr.name, pbc: [true, true, true], cell: rows(c.lattice.basis), atoms: c.positions.map((f, i) => ({ el: els.find(e => (ELEMENTS[e].Z || 200 + els.indexOf(e)) === c.numbers[i]), f: f.map(wrap1) })) });
  const sites = [...new Set(d.orbits)].map(i => ({
    atom: i, el: cr.atoms[i].el, letter: d.wyckoffs[i], site: d.site_symmetry_symbols[i],
    times: wyckoff.find(w => w.letter === d.wyckoffs[i])?.multiplicity ?? 0
  }));
  return {
    number: d.number, hall: d.hall_number, name: tidy(d.hm_symbol), system: type.crystal_system, pearson: d.pearson_symbol,
    ops: d.operations.map(op), orbits: d.orbits, sites, conventional: cell(d.std_cell), primitive: cell(d.prim_std_cell)
  };
}

/** "P 6_3/m m c" -> "P6_3/mmc", "F m -3 m" -> "Fm\bar{3}m": the marks that text.js turns into P6₃/mmc */
export const tidy = hm => hm.replace(/-(\d)/g, '\\bar{$1}').replace(/\s+/g, '');

/** The settings of one space group: [{hall, setting, name, full}] */
export async function settings(number) {
  const m = await moyo(), std = m.space_group_type(number).hall_number;
  return m.hall_symbol_entries_from_number(number).map(e => ({ hall: e.hall_number, number: e.number, setting: e.setting, name: tidy(e.hm_short), full: tidy(e.hm_full), centring: e.centering, standard: e.hall_number === std }));
}

export async function operationsOf(hall) {
  const m = await moyo(), e = m.hall_symbol_entry(hall);
  return m.operations_from_number(e.number, { type: 'HallNumber', value: hall }, false).map(op);
}

const plain = s => s.replace(/[\s_'"()]/g, '').toLowerCase();
// in Hall symbols the quotes mean something: ' and " are axes. moyo writes " as =
const plainHall = s => s.replace(/"/g, '=').replace(/[\s_]/g, '').toLowerCase();
let index;
async function names() {
  if (index) return index;
  const m = await moyo();
  index = { by: new Map(), hall: new Map(), entry: [] };
  const put = (k, h) => { const l = index.by.get(k); if (!l) index.by.set(k, [h]); else if (!l.includes(h)) l.push(h); };
  for (let h = 1; h <= 530; h++) {
    const e = index.entry[h] = m.hall_symbol_entry(h);
    index.hall.set(plainHall(e.hall_symbol), h);
    // P 1 2_1/n 1 is mostly written P 2_1/n
    const bare = e.hm_full.split(' ').filter(x => x !== '1').join(' ');
    for (const n of [e.hm_short, e.hm_full, bare]) put(plain(n), h);
    // older files write Cmca for Cmce and Abm2 for Aem2
    if (/e/.test(e.hm_short)) for (const g of 'abc') put(plain(e.hm_short.replace(/e/g, g)), h);
    // and Fm3m for Fm-3m
    if (e.number >= 195) for (const n of [e.hm_short, e.hm_full]) put(plain(n).replace('-3', '3'), h);
  }
  return index;
}

/**
 * The group that a name or number means: "P63/mmc", "P 21/n", "Fd-3m:2", "194". cell helps where one name has
 * several settings. Resolves to {hall, number, name, sure} or null. sure is false when the name leaves two origins open.
 */
export async function findGroup(text, cell) {
  const t = String(text ?? '').trim();
  if (!t) return null;
  const db = await names(), m = await moyo();
  let list, suffix = '';
  if (/^\d{1,3}$/.test(t)) {
    if (+t < 1 || +t > 230) return null;
    list = m.hall_symbol_entries_from_number(+t).map(e => e.hall_number);
  } else {
    let k = plain(t);
    const cut = /^(.*?):([hr12])$/.exec(k) || (!db.by.has(k) && /^(.*?)([hrsz])$/.exec(k));
    if (cut) { k = cut[1]; suffix = { s: '1', z: '2' }[cut[2]] ?? cut[2]; }
    list = db.by.get(k) ?? (db.hall.has(plainHall(t)) ? [db.hall.get(plainHall(t))] : null);
  }
  if (!list) return null;
  const e = db.entry, std = m.space_group_type(e[list[0]].number).hall_number;
  const p = cell && cellParams(cell), off = x => Math.abs(x - 90) > .02;
  let want = suffix.toUpperCase();
  if (!want && e[list[0]].setting.match(/^[HR]$/)) want = p && Math.abs(p[5] - 120) > .5 ? 'R' : 'H';
  const good = h => {
    const s = e[h].setting;
    if (want && s === want) return 3;
    if (p && /^-?[abc]\d?$/.test(s) && s.replace('-', '')[0] === (off(p[3]) ? 'a' : off(p[5]) ? 'c' : 'b')) return h === std ? 2.5 : 2;
    return h === std ? 1 : 0;
  };
  const hall = list.reduce((a, b) => good(b) > good(a) ? b : a);
  const twins = list.filter(h => /^[12]/.test(e[h].setting)).length > 1;
  return { hall, number: e[hall].number, name: tidy(e[hall].hm_short), sure: !twins || /^[12]$/.test(suffix) };
}

/** The group of a Hall symbol, such as "-P 6c 2c", or null */
export async function groupOfHall(text) {
  const db = await names(), h = db.hall.get(plainHall(text ?? ''));
  return h ? { hall: h, number: db.entry[h].number, name: tidy(db.entry[h].hm_short), sure: true } : null;
}
