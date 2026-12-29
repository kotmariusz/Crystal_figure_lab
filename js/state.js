// SPDX-License-Identifier: GPL-3.0-or-later
// The document: one crystal, its look, any number of views, and the page. Everything that a saved figure needs.
// It is never changed in place. Each edit makes a new document that shares its unchanged parts, so undo is cheap.
import { ELEMENTS } from './elements.js';
import { elementsOf, guessBonds, shells, formulaText, isMolecule, emptyAlong } from './crystal.js';
import { openEnds, startRange, anglesFor, upright } from './scene.js';
import { add, sub, mul, dot, cross, norm, unit, vm, reciprocal, cellParams, RAD } from './vec.js';
import { FIT, measures, letterSize } from './document.js';

let last = 0;
const uid = () => `v${Date.now().toString(36)}${(last++).toString(36)}`;

export const VIEW = {
  caption: '', elev: 18, azim: -62, roll: 0, up: [0, 0, 1], zoom: 1, pan: [0, 0], scale: null, persp: 0,
  range: [[0, 1], [0, 1], [0, 1]], finish: [], tidy: true, hide: [],
  style: 'ball', atomSize: 1, bondWidth: 1, bondColor: 'atoms', shade: 'shiny', alpha: .5, centres: null, fog: 0, labels: 'none',
  cell: 'one', edges: 'auto', axes: 'off',
  legend: { on: false, corner: 'tr', dx: 0, dy: 0, row: false, frame: false },
  dims: { on: false, style: 'box', corner: 'bl', dx: 0, dy: 0, what: 'abc', digits: 3, empty: false, frame: false },
  compass: { on: false, kind: 'abc', corner: 'br', dx: 0, dy: 0, size: 8 },
  bar: { on: false, corner: 'bl', dx: 0, dy: 0, len: 0 },
  layers: { on: false, what: 'gap', all: false, side: 'r', dx: 0, digits: 2 },
  marks: [], move: {}, span: [1, 1], box: null,
  // a chart instead of the crystal. file: its key in doc.files, letters: file | figure | own (pt)
  kind: 'crystal', chart: { file: '', page: 1, trim: true, letters: 'file', pt: 8, font: false }
};
/** A measured distance (two atoms) or angle (three). text: words of your own instead of the value */
export const mark = at => ({ at, text: '', line: true, digits: null, color: '#b3261e' });
export const PAGE = {
  w: 297, h: 210, layout: 'grid', rows: 2, cols: 2, widths: [1, 1], heights: [1, 1], margin: 12, gapX: 12, gapY: 10,
  title: '', titleAt: [0, 0], text: { title: 15, caption: 11, label: 9.5, tick: 8 }, family: 'sans', bg: '#ffffff', letters: '(a)', captionAt: 'top', fit: FIT
};
export const OUT = { name: 'figure', format: 'pdf', dpi: 600, curves: false, clear: false, keep: true, what: 'page' };

/** Take what fits from old or foreign data and fill the rest with the defaults. */
const merge = (base, x) => {
  if (Array.isArray(base) || base === null) return x === undefined ? base : x;
  if (typeof base === 'object' && !Object.keys(base).length) return x && typeof x === 'object' ? x : base;
  if (typeof base === 'object') return Object.fromEntries(Object.keys(base).map(k => [k, merge(base[k], x?.[k])]));
  return typeof x === typeof base ? x : base;
};
export const view = over => {
  const v = { ...merge(VIEW, over), id: over?.id ?? uid() };
  // figures from before 27 December 2026 list only the atoms of a mark
  v.marks = v.marks.map(m => Array.isArray(m) ? mark(m) : { ...mark([]), ...m });
  return v;
};

export const PALETTES = { soft: 'Soft', jmol: 'Jmol' };
const element = (el, palette = 'soft') => ({ color: ELEMENTS[el][palette], size: 1, name: '', hide: false });

// the suggested limits for a crystal, worked out once
const guesses = new WeakMap();
const guess = cr => { let g = guesses.get(cr); if (!g) guesses.set(cr, g = guessBonds(cr, shells(cr))); return g; };

/** Look for a crystal: keep what was chosen for elements and pairs before, add what is new.
 *  was: the crystal before. A limit that was only suggested for it gives way to the suggestion for the new one. */
export function lookFor(cr, old, was = null) {
  const els = elementsOf(cr), palette = old?.palette ?? 'soft', first = was ? guess(was) : {};
  const elements = Object.fromEntries(els.map(e => [e, old?.elements[e] ?? element(e, palette)]));
  return { palette, elements, bonds: { ...guess(cr), ...Object.fromEntries(Object.entries(old?.bonds ?? {}).filter(([k, x]) => k.split('-').every(e => els.includes(e)) && x !== first[k])) } };
}
export const paint = (look, palette) => ({ ...look, palette, elements: Object.fromEntries(Object.entries(look.elements).map(([e, x]) => [e, { ...x, color: ELEMENTS[e][palette] }])) });

/** The directions behind the buttons: a, b, c, their reciprocal partners, and a view from the side and above */
export function direct(cr, name, up = [0, 0, 1]) {
  if (name === '3d') {
    // between two rows of atoms, so that they do not hide each other
    const flat = cr.cell.map(v => sub(v, mul(up, dot(v, up)))).find(v => norm(v) > .5), e1 = unit(flat), e2 = cross(up, e1), p = cellParams(cr.cell);
    const t = (Math.abs(p[5] - 120) < 1 ? -76 : -66) * RAD, d = add(mul(e1, Math.cos(t)), mul(e2, Math.sin(t)));
    return anglesFor(add(mul(d, Math.cos(14 * RAD)), mul(up, Math.sin(14 * RAD))), up);
  }
  const k = 'abc'.indexOf(name[0]), d = unit(name[1] === '*' ? reciprocal(cr.cell)[k] : vm([0, 1, 2].map(i => +(i === k)), cr.cell));
  return anglesFor(d, up);
}

/** Set-ups for the page, to start from. side and front look along the layers, top looks onto them. */
export const SETUPS = {
  four: { name: 'Three directions and 3D', rows: 2, cols: 2, views: ['side', 'front', 'top', '3d'] },
  two: { name: 'Side and top', rows: 1, cols: 2, views: ['front', 'top'] },
  one: { name: 'One view', rows: 1, cols: 1, views: ['3d'] },
  three: { name: 'Side, top and 3D', rows: 1, cols: 3, views: ['front', 'top', '3d'] }
};

// lattice directions and planes with small indices, the simplest first
const INDICES = [];
for (let h = 0; h <= 3; h++) for (let k = -3; k <= 3; k++) for (let l = -3; l <= 3; l++)
  if ((h || k || l) && (h > 0 || k > 0 || (k === 0 && l > 0)) && [2, 3].every(n => h % n || k % n || l % n)) INDICES.push([h, k, l]);
INDICES.sort((p, q) => dot(p, p) - dot(q, q));
const digits = v => v.map(x => x < 0 ? `\\bar{${-x}}` : x).join('');

/** What a view shows: "Along c", "Along [110]", "Normal to (111)", or "Tilted" when it follows none of these */
export function captionFor(cr, { elev, azim }) {
  const e = elev * RAD, a = azim * RAD, d = [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)];
  const hit = v => norm(cross(unit(v), d)) < 2e-4;     // 0.01°
  if (isMolecule(cr)) { const k = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].findIndex(hit); return k < 0 ? 'Tilted' : `Along \\i{${'xyz'[k]}}`; }
  const star = reciprocal(cr.cell);
  for (const [cell, mark] of [[cr.cell, ''], [star, '*']]) { const k = cell.findIndex(hit); if (k >= 0) return `Along \\i{${'abc'[k]}}${mark}`; }
  const u = INDICES.find(v => hit(vm(v, cr.cell)));
  if (u) return `Along [${digits(u)}]`;
  const h = INDICES.find(v => hit(vm(v, star)));
  return h ? `Normal to (${digits(h)})` : 'Tilted';
}

/** Words that the program wrote go along with a change: the caption that names a direction, the title that is the formula.
 *  Whatever somebody typed stays. */
export function follow(old, now) {
  const other = old.crystal !== now.crystal, before = new Map(old.views.map(v => [v.id, v])), out = { ...now };
  const views = now.views.map(v => {
    const w = before.get(v.id);
    if (!w || w === v || v.kind === 'chart' || v.caption !== w.caption || !v.caption || (v.elev === w.elev && v.azim === w.azim && old.crystal.cell === now.crystal.cell)) return v;
    const c = v.caption === captionFor(old.crystal, w) ? captionFor(now.crystal, v) : v.caption;
    return c === v.caption ? v : { ...v, caption: c };
  });
  if (views.some((v, i) => v !== now.views[i])) out.views = views;
  if (other) {
    const a = titleFor(old.crystal), b = titleFor(now.crystal);
    if (a !== b && now.page.title === a) out.page = { ...now.page, title: b };
    if (a !== b && now.out.name === nameFor(old.crystal)) out.out = { ...now.out, name: nameFor(now.crystal) };
  }
  return out.views !== now.views || out.page !== now.page || out.out !== now.out ? out : now;
}

/** Which directions these are: the layers of MoS₂ lie across c, those of black phosphorus across b */
export function roles(up, cr) {
  const k = [2, 1, 0].find(i => Math.abs(dot(unit(reciprocal(cr.cell)[i]), up)) > .999) ?? 2;
  return [{ side: 'b', front: 'c*', top: 'a' }, { side: 'a', front: 'c*', top: 'b' }, { side: 'a', front: 'b*', top: 'c' }][k];
}

const starts = new WeakMap();
/** The cells that a view shows at first. A side view of a layered crystal needs one row of them, not a stack. */
export function rangeFor(cr, bonds, { elev, azim }) {
  let s = starts.get(cr);
  if (s?.bonds !== bonds) starts.set(cr, s = { bonds, range: startRange(cr, bonds) });
  const range = s.range, e = elev * RAD, a = azim * RAD, d = [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)];
  if (range.filter(r => r[1] - r[0] > 1).length < 2) return range;
  const star = reciprocal(cr.cell), end = [0, 1, 2].findIndex(k => [cr.cell[k], star[k]].some(v => Math.abs(dot(unit(v), d)) > .9999));
  return range.map((r, k) => k === end ? [0, 1] : r);
}

/** Views for one of the set-ups. Charts stay, in rows of their own. */
export function setUp(doc, key) {
  const s = SETUPS[key], cr = doc.crystal, base = doc.views.find(v => v.kind !== 'chart'), charts = doc.views.filter(v => v.kind === 'chart'), rows = s.rows + Math.ceil(charts.reduce((n, v) => n + v.span[0] * v.span[1], 0) / s.cols), finish = openEnds(cr, doc.look.bonds), up = upright(cr, doc.look.bonds), role = roles(up, cr), mol = isMolecule(cr), flat = emptyAlong(cr).includes(true);
  // in a small view a compass of the usual size would leave no room for the crystal
  const p = doc.page, small = Math.min((p.w - 2 * p.margin) / s.cols, (p.h - 2 * p.margin) / rows), size = Math.min(8, Math.max(4, Math.round(small * .2) / 2));
  const views = s.views.map((w, i) => {
    const d = role[w] ?? w, r = rangeFor(cr, doc.look.bonds, direct(cr, d, up));
    return view({
      ...(base && { style: base.style, atomSize: base.atomSize, bondWidth: base.bondWidth, bondColor: base.bondColor, shade: base.shade }),
      ...direct(cr, d, up), up, fog: d === '3d' ? .3 : 0, caption: s.views.length < 2 ? '' : d === '3d' ? 'Tilted' : captionFor(cr, direct(cr, d, up)), range: r, finish,
      // the empty space above a layer would make the layer itself small, so only the view from above shows the cell
      cell: mol || (flat && w !== 'top') ? 'none' : 'one', compass: { on: true, kind: mol ? 'xyz' : 'abc', size }, legend: { on: i === s.views.length - 1 }, dims: { on: !mol && (w === 'top' || s.views.length === 1) }
    });
  });
  return { ...doc, views: [...views, ...charts.map(v => ({ ...v, box: null }))], page: { ...doc.page, layout: 'grid', rows, cols: s.cols, widths: Array(s.cols).fill(1), heights: Array(rows).fill(1), letters: s.views.length + charts.length > 1 ? '(a)' : 'none' } };
}

/** The title that a figure gets by itself: the formula, or the name for an element */
export const titleFor = cr => cr.common && elementsOf(cr).length < 2 ? cr.common : formulaText(cr);
const nameFor = cr => fileName(titleFor(cr).replace(/[_{}]/g, ''));

/** A new document for a crystal. from: {crystal, raw, ops, group, notes, ref, format, file} as the readers give it */
export function newDoc(from, old = null) {
  const cr = from.crystal, look = lookFor(cr, old && { ...old.look, bonds: {} }), title = old && old.page.title !== titleFor(old.crystal) ? old.page.title : titleFor(cr);
  const doc = { app: 'crystal-figure-lab', v: 1, files: old?.files ?? {}, crystal: cr, origin: { crystal: cr, raw: from.raw ?? null, ops: from.ops ?? null, group: from.group ?? null, file: from.file ?? '', format: from.format ?? '', ref: from.ref ?? '', notes: from.notes ?? [] }, look, views: [], page: { ...(old?.page ?? PAGE), title }, out: { ...(old?.out ?? OUT), name: nameFor(cr) } };
  // the views of a crystal do not suit a molecule, and the other way round
  if (!old || isMolecule(cr) !== isMolecule(old.crystal)) return setUp({ ...doc, views: old?.views ?? [] }, 'four');
  // The page stays as it was, but what belongs to the old crystal starts again. Views that still look along the directions
  // of a set-up get the same directions of the new crystal, whose layers may lie another way.
  const fresh = { hide: [], marks: [], move: {}, centres: null, scale: null, zoom: 1, pan: [0, 0] }, same = (a, b) => Math.abs(a - b) < 1e-6, mine = old.views.filter(v => v.kind !== 'chart');
  // charts have nothing to do with the crystal and stay as they are
  const each = f => ({ ...doc, views: old.views.map(v => v.kind === 'chart' ? v : { ...v, ...fresh, ...f(v, mine.indexOf(v)) }) });
  for (const key in SETUPS) {
    const was = setUp({ ...old, views: [] }, key).views, now = setUp({ ...doc, views: [] }, key).views;
    if (was.length === mine.length && was.every((v, i) => same(v.elev, mine[i].elev) && same(v.azim, mine[i].azim) && same(v.roll, mine[i].roll)))
      return each((v, i) => ({ range: now[i].range, finish: now[i].finish, up: now[i].up, elev: now[i].elev, azim: now[i].azim, roll: now[i].roll, caption: v.caption === was[i].caption ? now[i].caption : v.caption, cell: v.cell === was[i].cell ? now[i].cell : v.cell }));
  }
  const finish = openEnds(cr, look.bonds);
  return each(v => ({ range: rangeFor(cr, look.bonds, v), finish }));
}

/** The page with another size. What stands at a free place, and what was moved by hand, goes along. The compass grows less than the page. */
export function resize(doc, w, h, page = {}) {
  const p = doc.page, x = w / p.w, y = h / p.h, k = Math.sqrt(x * y), r = (v, f) => +(v * f).toFixed(3), off = o => ({ ...o, dx: r(o.dx, k), ...('dy' in o && { dy: r(o.dy, k) }) }), all = m => Object.fromEntries(Object.entries(m).map(([n, [a, b]]) => [n, [r(a, k), r(b, k)]]));
  const next = { ...p, w, h, titleAt: p.titleAt.map(v => r(v, k)), ...page };
  if (x === 1 && y === 1) return { ...doc, page: next };
  return { ...doc, page: next, views: doc.views.map(v => ({ ...v, legend: off(v.legend), dims: off(v.dims), compass: { ...off(v.compass), size: r(v.compass.size, Math.sqrt(k)) }, bar: off(v.bar), layers: off(v.layers), move: all(v.move), box: v.box && { x: r(v.box.x, x), y: r(v.box.y, y), w: r(v.box.w, x), h: r(v.box.h, y) } })) };
}

// a figure in a column is so narrow that the letters and margins of a full page do not fit
const NARROW = { margin: 3, gapX: 4, gapY: 3, text: { title: 10, caption: 8, label: 7, tick: 6 } }, WIDE = { margin: 12, gapX: 12, gapY: 10, text: { title: 15, caption: 11, label: 9.5, tick: 8 } };
/** A size of its own, a sheet of paper, or the column of a journal. pt: the size of all letters, if there is one to keep to */
export function sizeTo(doc, w, h, pt = 0) {
  const p = doc.page, tiny = (w, h) => w * h < 35000, small = tiny(w, h), was = p.fit.on || tiny(p.w, p.h), set = small === was && !p.fit.on ? {} : small ? NARROW : WIDE;
  return resize(doc, w, h, { ...set, fit: p.fit.on ? { ...p.fit, on: false } : p.fit, ...(pt && { text: { title: pt + 1, caption: pt + 1, label: pt, tick: pt } }) });
}
/** A share of the page of a document. The letters follow the text of the document, unless somebody chose their own. */
export function fitTo(doc, change) {
  const p = doc.page, fit = { ...p.fit, on: true, ...change }, m = measures(fit), pt = letterSize(fit), first = !p.fit.on;
  const text = pt && (first || 'letters' in change || 'base' in change) ? { text: { title: pt, caption: pt, label: pt, tick: pt } } : {};
  return resize(doc, m.w, m.h, { fit, ...(first && { margin: 1, gapX: 4, gapY: 3 }), ...text });
}

/** Another crystal in the same figure, after an edit: colours and views stay, references to atoms that are gone do not.
 *  same: false when the atoms are not the old ones any more. Views that show the suggested cells then show those of the
 *  new crystal. In the others, axes with another vector start again, because three cells of a supercell are something
 *  else than three cells before. */
export function withCrystal(doc, cr, { same = true } = {}) {
  const look = lookFor(cr, doc.look, doc.crystal), n = cr.atoms.length, ok = r => r.i < n, kept = [0, 1, 2].map(k => norm(sub(cr.cell[k], doc.crystal.cell[k])) < 1e-6);
  return { ...doc, crystal: cr, look, views: doc.views.map(v => {
    if (same) return { ...v, marks: v.marks.filter(m => m.at.every(ok)) };
    const r = rangeFor(cr, look.bonds, v), first = JSON.stringify(v.range) === JSON.stringify(rangeFor(doc.crystal, doc.look.bonds, v));
    return { ...v, marks: [], hide: [], finish: openEnds(cr, look.bonds), range: v.range.map((x, k) => kept[k] && !first ? x : r[k]) };
  }) };
}

/** A copy of the document with one value changed: put(doc, ['views', 0, 'legend', 'on'], true) */
export function put(obj, path, value) {
  if (!path.length) return value;
  const [k, ...rest] = path, copy = Array.isArray(obj) ? [...obj] : { ...obj };
  copy[k] = put(copy[k], rest, value);
  return copy;
}
export const get = (obj, path) => path.reduce((o, k) => o?.[k], obj);

/** Letters that every computer accepts in a file name */
export const fileName = s => String(s ?? '').replace(/\.(pdf|svg|png|jpe?g|cif|json)$/i, '').replace(/[^\p{L}\p{N} _().-]+/gu, '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'figure';

/** The files of charts that a figure needs. waiting: also those of views that show the crystal just now */
export const filesOf = (doc, waiting = false) => Object.fromEntries(Object.entries(doc.files ?? {}).filter(([k]) => doc.views.some(v => v.chart.file === k && (waiting || v.kind === 'chart'))));

/** Text for saving, and back. Throws when the text is no figure of this program. */
export const save = doc => JSON.stringify({ ...doc, files: filesOf(doc) });
export function restore(text) {
  const d = typeof text === 'string' ? JSON.parse(text) : text;
  if (d?.app !== 'crystal-figure-lab' || !d.crystal?.atoms?.length || !d.crystal.cell) throw new Error('This file holds no figure of the Crystal figure lab.');
  const crystal = { ...d.crystal, atoms: d.crystal.atoms.filter(a => a.f?.length === 3 && a.f.every(Number.isFinite)).map(a => ELEMENTS[a.el] ? a : { ...a, el: 'X' }) };
  const views = (d.views?.length ? d.views : [{}]).map(v => view(v));
  const files = Object.fromEntries(Object.entries(d.files && typeof d.files === 'object' ? d.files : {}).filter(([, f]) => ['svg', 'pdf', 'png', 'jpg'].includes(f?.type)).map(([k, f]) => [k, { name: String(f.name ?? ''), type: f.type, data: typeof f.data === 'string' ? f.data : '' }]));
  return { app: d.app, v: 1, files, crystal, origin: d.origin ?? { crystal, notes: [] }, look: lookFor(crystal, d.look), views, page: merge(PAGE, d.page), out: merge(OUT, d.out) };
}

/** The current document, with undo. Quick changes with the same key count as one step. */
export class Store {
  constructor(doc) { this.doc = doc; this.past = []; this.future = []; this.subs = []; this.key = null; this.time = 0; }
  on(f) { this.subs.push(f); }
  tell(why) { for (const f of this.subs) f(this.doc, why); }
  set(doc, key = null, now = Date.now()) {
    if (doc === this.doc) return;
    doc = follow(this.doc, doc);
    if (!(key && key === this.key && now - this.time < 1200)) { this.past.push(this.doc); if (this.past.length > 200) this.past.shift(); }
    this.key = key; this.time = now; this.future = []; this.doc = doc;
    this.tell('edit');
  }
  put(path, value, key = path.join('.')) { if (get(this.doc, path) !== value) this.set(put(this.doc, path, value), key); }
  undo() { if (!this.past.length) return; this.future.push(this.doc); this.doc = this.past.pop(); this.key = null; this.tell('undo'); }
  redo() { if (!this.future.length) return; this.past.push(this.doc); this.doc = this.future.pop(); this.key = null; this.tell('undo'); }
}
