// SPDX-License-Identifier: GPL-3.0-or-later
// Reading and writing CIF, the file format of crystallography.
import { cellFrom, cellParams, inverse, vm, asRatio, nearest, sub, norm } from './vec.js';
import { elementOf } from './elements.js';
import { applyOps, formulaText } from './crystal.js';
import { parseOp, findGroup, groupOfHall, operationsOf, formatOp } from './symmetry.js';

/** CIF text -> [{name, items: {tag: value}, loops: [{tags, rows}]}]. Tags in small letters, with _ for the dots of newer files. */
export function parseCif(text) {
  const tok = [], lines = text.replace(/\r\n?/g, '\n').split('\n');
  const word = /'((?:[^']|'(?=\S))*)'(?=\s|$)|"((?:[^"]|"(?=\S))*)"(?=\s|$)|(#.*)|(\S+)/g;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i][0] === ';') {                         // a text that runs over several lines
      const start = i, part = [lines[i].slice(1)];
      while (++i < lines.length && lines[i][0] !== ';') part.push(lines[i]);
      if (i >= lines.length) { i = start; continue; }  // never closed: skip the line, not the file
      tok.push({ v: part.join('\n').trim(), q: true });
      if (lines[i].length > 1) lines[i] = lines[i].slice(1).replace(/^;/, ' ;'), i--;
      continue;
    }
    for (const m of lines[i].matchAll(word)) {
      if (m[3]) continue;
      if (m[4] !== undefined) tok.push({ v: m[4], q: false }); else tok.push({ v: m[1] ?? m[2], q: true });
    }
  }
  const blocks = [], key = t => t.toLowerCase().replaceAll('.', '_');
  const isTag = t => t && !t.q && t.v[0] === '_', isWord = t => !t.q && /^(data_|loop_$|save_|global_$|stop_$)/i.test(t.v);
  let b = null;
  for (let i = 0; i < tok.length;) {
    const t = tok[i];
    if (!t.q && /^data_/i.test(t.v)) { blocks.push(b = { name: t.v.slice(5), items: {}, loops: [] }); i++; continue; }
    if (!b) { i++; continue; }
    if (!t.q && /^loop_$/i.test(t.v)) {
      const tags = [], cells = [];
      for (i++; isTag(tok[i]); i++) tags.push(key(tok[i].v));
      for (; tok[i] && !isTag(tok[i]) && !isWord(tok[i]); i++) cells.push(tok[i].v);
      const rows = [];
      for (let k = 0; tags.length && k + tags.length <= cells.length; k += tags.length) rows.push(cells.slice(k, k + tags.length));
      b.loops.push({ tags, rows });
      continue;
    }
    if (isTag(t)) {
      if (tok[i + 1] && !isTag(tok[i + 1]) && !isWord(tok[i + 1])) { b.items[key(t.v)] = tok[i + 1].v; i += 2; } else i++;
      continue;
    }
    i++;
  }
  return blocks;
}

/** 5.431(2) -> 5.431; ? and . -> NaN */
const num = v => v === undefined ? NaN : parseFloat(String(v).replace(/\(.*$/, '').replace(',', '.'));
const known = v => v !== undefined && !/^[?.]?$/.test(v.trim());

/** One column of a loop, or the single value where a file writes it without a loop */
function column(b, ...tags) {
  for (const t of tags) {
    for (const l of b.loops) { const i = l.tags.indexOf(t); if (i >= 0) return l.rows.map(r => r[i]); }
    if (t in b.items) return [b.items[t]];
  }
  return null;
}
const item = (b, ...tags) => tags.map(t => b.items[t] ?? column(b, t)?.[0]).find(known);

const hasAtoms = b => b.loops.some(l => l.tags.includes('_atom_site_fract_x') || l.tags.includes('_atom_site_cartn_x')) || '_atom_site_fract_x' in b.items;

/** Where the structure was published, in one line */
function reference(b) {
  const who = (column(b, '_publ_author_name', '_citation_author_name') || []).filter(known);
  const j = item(b, '_journal_name_full', '_citation_journal_abbrev', '_citation_journal_full', '_journal_name_abbrev');
  if (!who.length && !j) return '';
  const names = who.slice(0, 4).map(n => n.replace(/^([^,]+),\s*(.*)$/, '$2 $1').replace(/\s+/g, ' ').trim()).join(', ') + (who.length > 4 ? ' and others' : '');
  const vol = item(b, '_journal_volume', '_citation_journal_volume'), page = item(b, '_journal_page_first', '_citation_page_first'), year = item(b, '_journal_year', '_citation_year');
  return [names, [j, vol, page].filter(Boolean).join(' ') + (year ? ` (${year})` : '')].filter(x => x.trim()).join(', ');
}

/** The crystals of a CIF: [{crystal, raw, ops, group, notes, ref}]. raw holds the atoms as listed, before symmetry. */
export async function readCif(text, fallback = 'crystal') {
  const blocks = parseCif(text).filter(hasAtoms);
  if (!blocks.length) throw new Error('This CIF lists no atoms.');
  const out = [];
  for (const b of blocks) {
    try { out.push(await readBlock(b, blocks.length > 1 ? b.name || fallback : fallback)); } catch (e) { if (blocks.length === 1) throw e; }
  }
  if (!out.length) throw new Error('None of the structures in this CIF can be read.');
  return out;
}

async function readBlock(b, fallback) {
  const notes = [], len = ['a', 'b', 'c'].map(k => num(item(b, `_cell_length_${k}`)));
  const ang = ['alpha', 'beta', 'gamma'].map(k => { const v = num(item(b, `_cell_angle_${k}`)); return Number.isNaN(v) ? 90 : v; });
  if (len.some(Number.isNaN)) throw new Error('This CIF gives no size for the unit cell.');
  const cell = cellFrom(...len, ...ang), inv = inverse(cell);

  const c = t => column(b, `_atom_site_${t}`);
  const label = c('label') ?? c('label_atom_id') ?? [], type = c('type_symbol') ?? [], occ = c('occupancy') ?? [], group = c('disorder_group') ?? [], flag = c('calc_flag') ?? [];
  const xyz = ['x', 'y', 'z'].map(k => c(`fract_${k}`)), cart = ['x', 'y', 'z'].map(k => c(`cartn_${k}`));
  const n = (xyz[0] ?? cart[0]).length, atoms = [];
  let unknown = 0, minor = 0, empty = 0;
  for (let i = 0; i < n; i++) {
    if (/^dum/i.test(flag[i] ?? '')) continue;
    let f = xyz[0] ? xyz.map(q => num(q?.[i])) : [NaN];
    if (f.some(Number.isNaN) && cart[0]) f = vm(cart.map(q => num(q?.[i])), inv);
    if (f.some(Number.isNaN)) { empty++; continue; }
    if (known(group[i]) && !/^-?1$|^A$/i.test(group[i].trim())) { minor++; continue; }
    const el = elementOf(known(type[i]) ? type[i] : label[i]) ?? elementOf(label[i]) ?? (unknown++, 'X');
    const o = num(occ[i]);
    atoms.push({ el, f, ...(known(label[i]) && { label: label[i] }), ...(o >= 0 && o < .9995 && { occ: o }) });
  }
  if (!atoms.length) throw new Error('This CIF lists no atoms with coordinates.');
  if (minor) notes.push(`${minor} atoms belong to a second, disordered position and are left out.`);
  if (empty) notes.push(`${empty} atoms have no coordinates and are left out.`);
  if (unknown) notes.push(`The element of ${unknown} atoms is unknown. They are drawn in grey as X.`);

  const listed = (column(b, '_space_group_symop_operation_xyz', '_symmetry_equiv_pos_as_xyz') || []).filter(known);
  const hm = item(b, '_space_group_name_h-m_alt', '_symmetry_space_group_name_h-m', '_space_group_name_h-m_full', '_space_group_name_h-m_ref');
  const hall = item(b, '_space_group_name_hall', '_symmetry_space_group_name_hall'), no = item(b, '_space_group_it_number', '_symmetry_int_tables_number');
  let ops = listed.map(parseOp), named = null, how = 'operations';
  try { named = (hall && await groupOfHall(hall)) || (hm && await findGroup(hm, cell)) || (no && await findGroup(no, cell)) || null; } catch { /* no WebAssembly: go on with the listed operations */ }
  if (!ops.length && named) {
    ops = await operationsOf(named.hall); how = 'group';
    if (named.number > 1) notes.push(`The file names the group but lists no operations, so those of ${named.name} (no. ${named.number}) were used.${named.sure ? '' : ' The name leaves two origins open. The second was taken, so check the distances between the atoms.'}`);
  }
  if (!ops.length) {
    ops = [parseOp('x,y,z')]; how = 'none';
    notes.push(hm || no ? `The group ${hm ?? no} was not recognised, so only the listed atoms are shown.` : 'The file has no symmetry information, so only the listed atoms are shown.');
  } else if (ops.length === 1 && named?.number > 1 && how === 'operations') notes.push(`The file names ${named.name} but lists only one operation. If atoms are missing, apply the group under Symmetry.`);

  const common = item(b, '_chemical_name_mineral', '_chemical_name_common');
  const raw = mixSites({ name: common ?? fallback, ...(common && { common }), cell, pbc: [true, true, true], atoms });
  if (raw.atoms.length < atoms.length) notes.push('Some sites are shared by several elements. They are drawn as divided spheres.');
  return { crystal: applyOps(raw, ops), raw, ops, how, group: named, notes, ref: reference(b) };
}

/** Atoms of different elements on one site become one atom with mix: [[element, share], …], the largest share first */
export function mixSites(cr, tol = .1) {
  if (!cr.atoms.some(a => a.occ < 1)) return cr;
  const out = [];
  for (const a of cr.atoms) {
    const o = a.occ < 1 && out.find(q => q.occ < 1 && q.el !== a.el && norm(vm(nearest(sub(q.f, a.f)), cr.cell)) < tol);
    if (!o) { out.push({ ...a }); continue; }
    o.mix = [...(o.mix ?? [[o.el, o.occ]]), [a.el, a.occ]].sort((p, q) => q[1] - p[1]);
    [o.el, o.occ] = o.mix[0];
  }
  return { ...cr, atoms: out };
}

/** The crystal as a CIF with every atom of the cell listed. ref: a line on its source. */
export function writeCif(cr, { ops = null, raw = null, group = null, ref = '' } = {}) {
  const p = cellParams(cr.cell), q = s => /[\s'#]/.test(s) || s === '' ? `"${s}"` : s, name = (cr.name || 'crystal').replace(/[^\w-]+/g, '_');
  const list = (raw ?? cr).atoms, out = [
    `data_${name}`, ref ? `# ${ref}` : null,
    cr.common ? `_chemical_name_common ${q(cr.common)}` : null,
    `_chemical_formula_structural ${formulaText(cr).replace(/[_{}]/g, '')}`,
    ...['a', 'b', 'c'].map((k, i) => `_cell_length_${k} ${+p[i].toFixed(6)}`),
    ...['alpha', 'beta', 'gamma'].map((k, i) => `_cell_angle_${k} ${+p[i + 3].toFixed(5)}`),
    `_space_group_name_H-M_alt "${group?.hm ?? 'P 1'}"`, `_space_group_IT_number ${group?.number ?? 1}`,
    'loop_', '_space_group_symop_operation_xyz', ...(ops ?? [parseOp('x,y,z')]).map(o => `'${formatOp(o)}'`),
    'loop_', '_atom_site_label', '_atom_site_type_symbol', '_atom_site_fract_x', '_atom_site_fract_y', '_atom_site_fract_z', '_atom_site_occupancy'
  ];
  const n = {};
  for (const a of list) for (const [el, occ] of a.mix ?? [[a.el, a.occ ?? 1]]) {
    n[el] = (n[el] || 0) + 1;
    out.push(`${q(a.label && !a.mix && list.filter(x => x.label === a.label).length === 1 ? a.label : el + n[el])} ${el} ${a.f.map(coordinate).join(' ')} ${+(+occ).toFixed(4)}`);
  }
  return out.filter(l => l !== null).join('\n') + '\n';
}

/** Ten decimals for 1/3 and its like, so that they stay exact; six for measured numbers */
const coordinate = x => asRatio(x, 1e-7) ? x.toFixed(10).replace(/\.?0+$/, '') || '0' : x.toFixed(6);
